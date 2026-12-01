import * as THREE from 'three';
import { alignLimbCylinder, buildRabbitModel } from './rabbitModel';
import { soundManager } from './sound';

export interface MoveInput {
  /** 水平輸入 (-1 = 左, +1 = 右) */
  x: number;
  /** 垂直輸入 (-1 = 搖桿向上/前進, +1 = 搖桿向下/後退) */
  y: number;
}

export interface SwordHitbox {
  /** 目前是否處於有效揮砍判定幀 */
  active: boolean;
  /** 當前連擊段數 (1: 橫掃, 2: 反手斜撩, 3: 跳躍重劈) */
  comboStep: number;
  /** 每次揮擊的唯一遞增識別碼（主程式可用於避免同一刀重複扣血） */
  attackId: number;
  /** 當前這刀對應的建議傷害值 */
  damage: number;
  /** 主角中心世界座標 */
  origin: THREE.Vector3;
  /** 主角面向單位向量（XZ 平面） */
  forward: THREE.Vector3;
  /** 大劍劍格根部世界座標 */
  bladeBase: THREE.Vector3;
  /** 大劍劍尖世界座標 */
  bladeTip: THREE.Vector3;
  /** 揮砍扇形覆蓋半徑 */
  reach: number;
  /** 劍刃碰撞半徑 */
  radius: number;
}

export interface PlayerController {
  /** 主角根節點 THREE.Group（已自動加入 scene） */
  readonly mesh: THREE.Group;
  /** 觸發攻擊或緩存下一段連擊 */
  triggerAttack: () => boolean;
  /** 觸發向移動方向（或面向方向）快速閃避衝刺 */
  triggerDodge: () => boolean;
  /** 觸發跳躍 */
  triggerJump: () => boolean;
  /** 每幀更新移動、物理、雙手共握與三段連擊動畫 */
  update: (delta: number, moveInput: MoveInput, cameraYaw: number) => void;
  /** 取得當前揮劍的判定範圍與劍刃世界座標 */
  getSwordHitbox: () => SwordHitbox;
  /** 目前是否處於閃避無敵時間 */
  isInvulnerable: () => boolean;
  /** 取得閃避冷卻進度 (0 = 就緒, 1 = 剛進入冷卻) */
  getDodgeCooldownRatio: () => number;
  /** 釋放幾何體與材質資源 */
  dispose: () => void;
}

// 模組層級重用向量（確保遊戲迴圈零 GC）
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * 建立《月蝕之刃：絨毛騎士》主角控制器，包含：
 * - 雙手共握大劍結構（右肩前方 weaponPivot + rightHand 中心嵌劍柄 + leftHand 扶握）
 * - 三階段非線性揮劍（蓄力前搖 -> EaseOutExpo 極速揮砍 + 半月劍氣 -> 重量感收劍）
 * - 三段連擊、踏步前衝（Lunge）、扭腰與長耳二階彈簧慣性
 */
export function createPlayer(scene: THREE.Scene): PlayerController {
  const {
    root,
    bodyPivot,
    headPivot,
    earL,
    earR,
    footL,
    footR,
    cape,
    weaponPivot,
    weaponPivotBasePos,
    swordGroup,
    rightShoulderLocal,
    rightArmMesh,
    leftHand,
    leftUpperArm,
    leftForearm,
    leftShoulderLocal,
    leftElbowHint,
    lowerGripAnchor,
    bladeBaseAnchor,
    bladeTipAnchor,
    contactShadow,
    slashPivot,
    slashVfx,
    slashMat,
    slashCoreMat,
    slamRing,
    slamRingMat,
    dispose,
  } = buildRabbitModel(scene);

  // =========================================================================
  // 9. 角色移動、跳躍、閃避與三段連擊狀態機
  // =========================================================================
  const state = {
    x: 0,
    y: 0,
    z: 4.5,
    vy: 0,
    grounded: true,
    facingYaw: Math.PI,
    walkPhase: 0,
    elapsed: 0,
    squash: 1,

    // 踏步衝刺動量與身體聯動
    lungeVx: 0,
    lungeVz: 0,
    waistYaw: 0,
    waistLean: 0,

    // 長耳二階彈簧慣性
    prevVelX: 0,
    prevVelZ: 0,
    earPitch: -0.08,
    earPitchVel: 0,
    earRoll: 0,
    earRollVel: 0,

    // 三段連擊狀態
    attacking: false,
    comboStep: 0,
    attackId: 0,
    comboQueued: false,
    comboResetTimer: 0,
    attackTimer: 0,
    attackDuration: 0.48,
    inHitWindow: false,
    slamImpactDone: false,

    // 劍氣殘影與重劈衝擊環
    slashActive: false,
    slashFadeTimer: 0,
    slashFadeDuration: 0.15,
    slamRingTimer: 0,

    // 閃避狀態
    dodging: false,
    dodgeTimer: 0,
    dodgeDuration: 0.22,
    dodgeCooldown: 0,
    dodgeMaxCooldown: 0.95,
    dodgeDirX: 0,
    dodgeDirZ: -1,
    invulnTimer: 0,

    // 最新輸入方向（供連擊微調與閃避使用）
    lastInputX: 0,
    lastInputZ: 0,
    lastInputLenSq: 0,
  };

  const hitboxCache: SwordHitbox = {
    active: false,
    comboStep: 0,
    attackId: 0,
    damage: 34,
    origin: new THREE.Vector3(),
    forward: new THREE.Vector3(0, 0, -1),
    bladeBase: new THREE.Vector3(),
    bladeTip: new THREE.Vector3(),
    reach: 2.6,
    radius: 0.55,
  };

  function computeCameraRelativeDir(
    moveInput: MoveInput,
    cameraYaw: number
  ): { x: number; z: number; lenSq: number; mag: number } {
    let ix = moveInput.x;
    let iy = moveInput.y;
    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }
    if (len < 0.02) {
      return { x: 0, z: 0, lenSq: 0, mag: 0 };
    }

    const sinY = Math.sin(cameraYaw);
    const cosY = Math.cos(cameraYaw);
    const forwardX = -sinY;
    const forwardZ = -cosY;
    const rightX = cosY;
    const rightZ = -sinY;

    const wx = rightX * ix + forwardX * -iy;
    const wz = rightZ * ix + forwardZ * -iy;
    return { x: wx, z: wz, lenSq: wx * wx + wz * wz, mag: Math.min(1, len) };
  }

  function startComboStep(step: number): void {
    state.attacking = true;
    state.comboStep = step;
    state.attackId += 1;
    state.comboQueued = false;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.inHitWindow = false;
    state.slamImpactDone = false;

    if (state.lastInputLenSq > 0.02) {
      state.facingYaw = Math.atan2(state.lastInputX, state.lastInputZ);
    }

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    if (step === 1) {
      // 第一擊：右至左橫掃（20% 前搖 -> 25% EaseOutExpo 揮砍 -> 55% 收劍）
      state.attackDuration = 0.48;
      slashPivot.rotation.set(0, 0, 0);
    } else if (step === 2) {
      // 第二擊：左至右反手斜撩（0% 前搖直接揮砍）
      state.attackDuration = 0.38;
      slashPivot.rotation.set(0.14, 0, -0.44);
      state.lungeVx = fwdX * 6.5;
      state.lungeVz = fwdZ * 6.5;
      state.slashActive = true;
      state.slashFadeTimer = 0;
      slashVfx.visible = true;
    } else {
      // 第三擊：小跳躍雙手重劈
      state.attackDuration = 0.58;
      slashPivot.rotation.set(0, 0, Math.PI * 0.5);
      if (state.grounded) {
        state.grounded = false;
        state.vy = 4.9;
        state.squash = 1.2;
      }
      state.lungeVx = fwdX * 7.2;
      state.lungeVz = fwdZ * 7.2;
    }

    soundManager.playSlash(step);
  }

  function triggerAttack(): boolean {
    soundManager.unlock();
    if (state.dodging) return false;

    if (!state.attacking) {
      const nextStep =
        state.comboResetTimer > 0 && state.comboStep < 3 ? state.comboStep + 1 : 1;
      startComboStep(nextStep);
      return true;
    }

    const progress = state.attackTimer / state.attackDuration;
    if (progress > 0.22 && state.comboStep < 3) {
      state.comboQueued = true;
      return true;
    }
    return false;
  }

  function triggerJump(): boolean {
    soundManager.unlock();
    if (!state.grounded) return false;
    state.grounded = false;
    state.vy = 7.4;
    state.squash = 1.24;
    state.earPitchVel += 6.5;
    soundManager.playJump();
    return true;
  }

  function triggerDodge(): boolean {
    soundManager.unlock();
    if (state.dodging || state.dodgeCooldown > 0) return false;

    state.dodging = true;
    state.dodgeTimer = 0;
    state.dodgeCooldown = state.dodgeMaxCooldown;
    state.invulnTimer = 0.34;
    state.attacking = false;
    state.inHitWindow = false;
    state.comboQueued = false;
    state.comboStep = 0;
    state.slashActive = false;
    slashVfx.visible = false;

    if (state.lastInputLenSq > 0.02) {
      const norm = Math.sqrt(state.lastInputLenSq);
      state.dodgeDirX = state.lastInputX / norm;
      state.dodgeDirZ = state.lastInputZ / norm;
      state.facingYaw = Math.atan2(state.dodgeDirX, state.dodgeDirZ);
    } else {
      state.dodgeDirX = Math.sin(state.facingYaw);
      state.dodgeDirZ = Math.cos(state.facingYaw);
    }

    soundManager.playDodge();
    return true;
  }

  function update(delta: number, moveInput: MoveInput, cameraYaw: number): void {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    if (dt <= 0) return;
    state.elapsed += dt;
    const elapsed = state.elapsed;

    // 允許主程式在外部執行柱子碰撞推擠後，同步回角色座標
    state.x = root.position.x;
    state.z = root.position.z;

    if (state.dodgeCooldown > 0) {
      state.dodgeCooldown = Math.max(0, state.dodgeCooldown - dt);
    }
    if (state.invulnTimer > 0) {
      state.invulnTimer = Math.max(0, state.invulnTimer - dt);
    }
    if (!state.attacking && state.comboResetTimer > 0) {
      state.comboResetTimer = Math.max(0, state.comboResetTimer - dt);
      if (state.comboResetTimer <= 0) {
        state.comboStep = 0;
      }
    }

    const input = computeCameraRelativeDir(moveInput, cameraYaw);
    state.lastInputX = input.x;
    state.lastInputZ = input.z;
    state.lastInputLenSq = input.lenSq;

    const prevX = state.x;
    const prevZ = state.z;
    let speedRatio = 0;

    if (state.dodging) {
      state.dodgeTimer += dt;
      const dashSpeed = 14.5;
      state.x += state.dodgeDirX * dashSpeed * dt;
      state.z += state.dodgeDirZ * dashSpeed * dt;
      speedRatio = 1.4;
      if (state.dodgeTimer >= state.dodgeDuration) {
        state.dodging = false;
      }
    } else if (input.lenSq > 0.001) {
      const moveSpeed = state.attacking ? 1.8 : 6.1;
      const norm = Math.sqrt(input.lenSq);
      const nx = input.x / norm;
      const nz = input.z / norm;
      state.x += nx * moveSpeed * input.mag * dt;
      state.z += nz * moveSpeed * input.mag * dt;

      const turnRate = state.attacking ? 5 : 15;
      const targetYaw = Math.atan2(nx, nz);
      state.facingYaw = lerpAngle(state.facingYaw, targetYaw, 1 - Math.exp(-turnRate * dt));
      speedRatio = input.mag;
    }

    // 揮砍前衝動量衰減
    if (Math.abs(state.lungeVx) > 0.02 || Math.abs(state.lungeVz) > 0.02) {
      state.x += state.lungeVx * dt;
      state.z += state.lungeVz * dt;
      const lungeDamp = Math.exp(-13 * dt);
      state.lungeVx *= lungeDamp;
      state.lungeVz *= lungeDamp;
    }

    // 重力與落地彈壓
    if (!state.grounded) {
      state.vy -= 21.5 * dt;
      state.y += state.vy * dt;
      if (state.y <= 0) {
        state.y = 0;
        state.vy = 0;
        state.grounded = true;
        state.squash = 0.76;
        state.earPitchVel -= 7.5;
      }
    }

    // 場地半徑邊界限制
    const maxArenaRadius = 21.5;
    const arenaR = Math.hypot(state.x, state.z);
    if (arenaR > maxArenaRadius) {
      const s = maxArenaRadius / arenaR;
      state.x *= s;
      state.z *= s;
    }

    state.squash = THREE.MathUtils.damp(state.squash, 1, 12, dt);

    // 計算世界加速度供長耳彈簧物理使用
    const curVelX = (state.x - prevX) / dt;
    const curVelZ = (state.z - prevZ) / dt;
    const accelX = (curVelX - state.prevVelX) / dt;
    const accelZ = (curVelZ - state.prevVelZ) / dt;
    state.prevVelX = curVelX;
    state.prevVelZ = curVelZ;

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);
    const rightX = Math.cos(state.facingYaw);
    const rightZ = -Math.sin(state.facingYaw);
    const forwardAccel = accelX * fwdX + accelZ * fwdZ;
    const sideAccel = accelX * rightX + accelZ * rightZ;

    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.facingYaw;

    const shadowScale = Math.max(0.45, 1 - state.y * 0.25);
    contactShadow.scale.setScalar(shadowScale);
    contactShadow.position.y = -state.y + 0.015;

    // 待機呼吸與奔跑彈跳動畫
    let targetWaistYaw = 0;
    let targetWaistLean = 0;
    const breath = Math.sin(elapsed * 2.8);

    if (speedRatio > 0.05 && state.grounded && !state.attacking) {
      state.walkPhase += dt * (8.5 + speedRatio * 4.5);
      const hop = Math.abs(Math.sin(state.walkPhase));
      const stride = Math.sin(state.walkPhase);

      bodyPivot.position.y = hop * 0.22;
      targetWaistLean = state.dodging ? 0.42 : 0.14 * speedRatio;
      bodyPivot.scale.set(
        1 + (1 - hop) * 0.06,
        (0.96 + hop * 0.08) * state.squash,
        1 + (1 - hop) * 0.06
      );

      footL.position.set(0.2, 0.07 + Math.max(0, stride) * 0.09, 0.1 + stride * 0.18);
      footR.position.set(-0.2, 0.07 + Math.max(0, -stride) * 0.09, 0.1 - stride * 0.18);
      cape.rotation.x = 0.35 + speedRatio * 0.35;
    } else {
      bodyPivot.position.y = 0;
      targetWaistLean = state.dodging ? 0.45 : 0;

      const sy = (1 + breath * 0.032) * state.squash;
      const sxz = 1 - breath * 0.018;
      bodyPivot.scale.set(sxz, sy, sxz);

      footL.position.set(0.2, 0.07, 0.1);
      footR.position.set(-0.2, 0.07, 0.1);
      cape.rotation.x = 0.24 + breath * 0.04;
    }

    // =========================================================================
    // 雙手共握姿態 & 三階段非線性揮劍動畫（YXZ 歐拉角確保劍身全程懸空不穿模）
    // =========================================================================
    let useLeftGrip = true;
    let leftHandBlendRate = 26;
    let freeLeftTargetX = 0.36;
    let freeLeftTargetY = 0.58;
    let freeLeftTargetZ = 0.08;
    let targetPivotPosX = weaponPivotBasePos.x;
    let targetPivotPosY = weaponPivotBasePos.y;
    let targetPivotPosZ = weaponPivotBasePos.z;
    state.inHitWindow = false;

    const idleWpX = 0.38 + breath * 0.035;
    const idleWpY = -0.22;
    const idleWpZ = 0.52;

    if (state.attacking) {
      const prevT = state.attackTimer / state.attackDuration;
      state.attackTimer += dt;
      const t = Math.min(1, state.attackTimer / state.attackDuration);
      const step = state.comboStep;

      let wpX = idleWpX;
      let wpY = idleWpY;
      let wpZ = idleWpZ;
      let swordTwistY = 0;
      let slashProgress = 0;

      if (step === 1) {
        // 第 1 擊：右至左橫掃（20% 蓄力前搖 -> 25% EaseOutExpo 極速揮砍 -> 55% 收劍）
        if (t < 0.2) {
          const e = easeInOutQuad(t / 0.2);
          wpX = THREE.MathUtils.lerp(idleWpX, 0.16, e);
          wpY = THREE.MathUtils.lerp(idleWpY, -0.35, e);
          wpZ = THREE.MathUtils.lerp(idleWpZ, 1.42, e);
          swordTwistY = THREE.MathUtils.lerp(0, 0.25, e);
          targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, -0.44, e);
          targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.72, e);
          targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.28, e);
          targetWaistYaw = THREE.MathUtils.lerp(0, -0.46, e);
          targetWaistLean = THREE.MathUtils.lerp(0, -0.12, e);
          bodyPivot.scale.y *= THREE.MathUtils.lerp(1, 0.9, e);
          useLeftGrip = true;
        } else if (t < 0.45) {
          const e = easeOutExpo((t - 0.2) / 0.25);
          if (prevT < 0.2) {
            state.lungeVx = fwdX * 7.4;
            state.lungeVz = fwdZ * 7.4;
            state.slashActive = true;
            state.slashFadeTimer = 0;
            slashVfx.visible = true;
            state.earPitchVel -= 5.2;
          }
          wpX = 0.18;
          wpY = THREE.MathUtils.lerp(-0.35, 2.72, e);
          wpZ = THREE.MathUtils.lerp(1.42, 1.32, e);
          swordTwistY = 0.25;
          targetPivotPosX = THREE.MathUtils.lerp(-0.44, -0.24, e);
          targetPivotPosY = 0.72;
          targetPivotPosZ = THREE.MathUtils.lerp(0.28, 0.48, e);
          targetWaistYaw = THREE.MathUtils.lerp(-0.46, 0.56, e);
          targetWaistLean = THREE.MathUtils.lerp(-0.12, 0.32, e);
          useLeftGrip = false;
          freeLeftTargetX = THREE.MathUtils.lerp(0.22, 0.44, e);
          freeLeftTargetY = 0.58;
          freeLeftTargetZ = THREE.MathUtils.lerp(0.28, -0.12, e);
          state.inHitWindow = true;
          slashProgress = e;
        } else {
          const k = (t - 0.45) / 0.55;
          const e = easeInOutQuad(k);
          wpX = THREE.MathUtils.lerp(0.18, idleWpX, e);
          wpY = THREE.MathUtils.lerp(2.72, idleWpY, e);
          wpZ = THREE.MathUtils.lerp(1.32, idleWpZ, e);
          swordTwistY = THREE.MathUtils.lerp(0.25, 0, e);
          targetPivotPosX = THREE.MathUtils.lerp(-0.24, weaponPivotBasePos.x, e);
          targetPivotPosY = THREE.MathUtils.lerp(0.72, weaponPivotBasePos.y, e);
          targetPivotPosZ = THREE.MathUtils.lerp(0.48, weaponPivotBasePos.z, e);
          targetWaistYaw = THREE.MathUtils.lerp(0.56, 0, e);
          targetWaistLean = THREE.MathUtils.lerp(0.32, 0, e);
          useLeftGrip = k > 0.35;
          leftHandBlendRate = 16;
          if (t < 0.54) {
            state.inHitWindow = true;
            slashProgress = 1;
          }
        }
      } else if (step === 2) {
        // 第 2 擊：左至右反手斜撩（無前搖瞬發 -> 70% 重量感收劍）
        if (t < 0.3) {
          const e = easeOutExpo(t / 0.3);
          wpX = THREE.MathUtils.lerp(0.32, -0.22, e);
          wpY = THREE.MathUtils.lerp(2.65, -0.32, e);
          wpZ = THREE.MathUtils.lerp(1.26, 1.18, e);
          swordTwistY = -0.22;
          targetPivotPosX = THREE.MathUtils.lerp(-0.24, -0.44, e);
          targetPivotPosY = THREE.MathUtils.lerp(0.68, 0.82, e);
          targetPivotPosZ = THREE.MathUtils.lerp(0.46, 0.32, e);
          targetWaistYaw = THREE.MathUtils.lerp(0.55, -0.5, e);
          targetWaistLean = THREE.MathUtils.lerp(0.28, -0.06, e);
          useLeftGrip = false;
          freeLeftTargetX = 0.42;
          freeLeftTargetY = THREE.MathUtils.lerp(0.56, 0.68, e);
          freeLeftTargetZ = THREE.MathUtils.lerp(-0.08, 0.2, e);
          state.inHitWindow = true;
          slashProgress = e;
        } else {
          const k = (t - 0.3) / 0.7;
          const e = easeInOutQuad(k);
          wpX = THREE.MathUtils.lerp(-0.22, idleWpX, e);
          wpY = THREE.MathUtils.lerp(-0.32, idleWpY, e);
          wpZ = THREE.MathUtils.lerp(1.18, idleWpZ, e);
          swordTwistY = THREE.MathUtils.lerp(-0.22, 0, e);
          targetPivotPosX = THREE.MathUtils.lerp(-0.44, weaponPivotBasePos.x, e);
          targetPivotPosY = THREE.MathUtils.lerp(0.82, weaponPivotBasePos.y, e);
          targetPivotPosZ = THREE.MathUtils.lerp(0.32, weaponPivotBasePos.z, e);
          targetWaistYaw = THREE.MathUtils.lerp(-0.5, 0, e);
          targetWaistLean = THREE.MathUtils.lerp(-0.06, 0, e);
          useLeftGrip = k > 0.32;
          leftHandBlendRate = 16;
          if (t < 0.38) {
            state.inHitWindow = true;
            slashProgress = 1;
          }
        }
      } else {
        // 第 3 擊：小跳躍雙手重劈
        useLeftGrip = true;
        leftHandBlendRate = 34;
        if (t < 0.22) {
          const e = easeInOutQuad(t / 0.22);
          wpX = THREE.MathUtils.lerp(idleWpX, -0.25, e);
          wpY = THREE.MathUtils.lerp(idleWpY, 0.35, e);
          wpZ = THREE.MathUtils.lerp(idleWpZ, 0.78, e);
          targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, -0.32, e);
          targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.94, e);
          targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.38, e);
          targetWaistLean = THREE.MathUtils.lerp(0, -0.24, e);
        } else if (t < 0.47) {
          const k = (t - 0.22) / 0.25;
          const e = easeOutExpo(k);
          if (prevT < 0.22) {
            state.vy = Math.min(state.vy, -8.5);
            state.slashActive = true;
            state.slashFadeTimer = 0;
            slashVfx.visible = true;
            state.earPitchVel -= 9.0;
          }
          wpX = THREE.MathUtils.lerp(-0.92, 1.85, e);
          wpY = THREE.MathUtils.lerp(0.68, 0.26, e);
          wpZ = THREE.MathUtils.lerp(0.22, 0.12, e);
          targetPivotPosX = THREE.MathUtils.lerp(-0.32, -0.24, e);
          targetPivotPosY = THREE.MathUtils.lerp(0.94, 0.72, e);
          targetPivotPosZ = THREE.MathUtils.lerp(0.38, 0.46, e);
          targetWaistLean = THREE.MathUtils.lerp(-0.24, 0.44, e);
          state.inHitWindow = true;
          slashProgress = e;

          if (k > 0.72 && !state.slamImpactDone) {
            state.slamImpactDone = true;
            state.squash = 0.72;
            state.slamRingTimer = 0.26;
            slamRing.position.set(state.x + fwdX * 1.15, 0.04, state.z + fwdZ * 1.15);
            slamRing.scale.setScalar(0.5);
            slamRing.visible = true;
          }
        } else {
          const e = easeInOutQuad((t - 0.47) / 0.53);
          wpX = THREE.MathUtils.lerp(1.85, idleWpX, e);
          wpY = THREE.MathUtils.lerp(0.26, idleWpY, e);
          wpZ = THREE.MathUtils.lerp(0.12, idleWpZ, e);
          targetPivotPosX = THREE.MathUtils.lerp(-0.24, weaponPivotBasePos.x, e);
          targetPivotPosY = THREE.MathUtils.lerp(0.72, weaponPivotBasePos.y, e);
          targetPivotPosZ = THREE.MathUtils.lerp(0.46, weaponPivotBasePos.z, e);
          targetWaistLean = THREE.MathUtils.lerp(0.44, 0, e);
          if (t < 0.56) {
            state.inHitWindow = true;
            slashProgress = 1;
          }
        }
      }

      weaponPivot.position.set(targetPivotPosX, targetPivotPosY, targetPivotPosZ);
      weaponPivot.rotation.set(wpX, wpY, wpZ);
      swordGroup.rotation.set(0, swordTwistY, 0);

      if (state.slashActive) {
        if (step === 1) {
          slashVfx.rotation.y = THREE.MathUtils.lerp(-2.65, -0.35, slashProgress);
        } else if (step === 2) {
          slashVfx.rotation.y = THREE.MathUtils.lerp(-0.35, -2.65, slashProgress);
        } else {
          slashVfx.rotation.y = THREE.MathUtils.lerp(-2.45, -0.75, slashProgress);
        }
        const arcScale = 0.72 + slashProgress * 0.36;
        slashVfx.scale.set(arcScale, 1, arcScale);
      }

      const cancelPoint = step === 1 ? 0.56 : step === 2 ? 0.52 : 1.0;
      if (state.comboQueued && t >= cancelPoint && step < 3) {
        startComboStep(step + 1);
      } else if (t >= 1) {
        state.attacking = false;
        state.inHitWindow = false;
        state.comboResetTimer = 0.45;
      }
    } else {
      // 待機／奔跑：大劍向身體右後方傾斜約 35 度、向外側張開約 20 度，完全懸空於右肩外側
      const walkBob = Math.sin(state.walkPhase) * speedRatio * 0.03;
      weaponPivot.position.x = THREE.MathUtils.damp(weaponPivot.position.x, weaponPivotBasePos.x, 14, dt);
      weaponPivot.position.y = THREE.MathUtils.damp(
        weaponPivot.position.y,
        weaponPivotBasePos.y + breath * 0.018 + walkBob,
        14,
        dt
      );
      weaponPivot.position.z = THREE.MathUtils.damp(weaponPivot.position.z, weaponPivotBasePos.z, 14, dt);

      weaponPivot.rotation.x = THREE.MathUtils.damp(weaponPivot.rotation.x, idleWpX + walkBob * 0.8, 12, dt);
      weaponPivot.rotation.y = THREE.MathUtils.damp(weaponPivot.rotation.y, idleWpY, 12, dt);
      weaponPivot.rotation.z = THREE.MathUtils.damp(weaponPivot.rotation.z, idleWpZ, 12, dt);
      swordGroup.rotation.x = THREE.MathUtils.damp(swordGroup.rotation.x, 0, 14, dt);
      swordGroup.rotation.y = THREE.MathUtils.damp(swordGroup.rotation.y, 0, 14, dt);
      swordGroup.rotation.z = THREE.MathUtils.damp(swordGroup.rotation.z, 0, 14, dt);

      useLeftGrip = true;
      leftHandBlendRate = 28;
    }

    // 劍氣弧線快速淡出 (0.15s)
    if (state.slashActive) {
      state.slashFadeTimer += dt;
      const ft = state.slashFadeTimer / state.slashFadeDuration;
      if (ft >= 1) {
        state.slashActive = false;
        slashVfx.visible = false;
        slashMat.opacity = 0;
        slashCoreMat.opacity = 0;
      } else {
        const fade = Math.pow(1 - ft, 2);
        slashMat.opacity = 0.92 * fade;
        slashCoreMat.opacity = 0.98 * fade;
      }
    }

    // 第 3 擊重劈地面衝擊波
    if (state.slamRingTimer > 0) {
      state.slamRingTimer = Math.max(0, state.slamRingTimer - dt);
      const rt = 1 - state.slamRingTimer / 0.26;
      slamRing.scale.setScalar(0.5 + rt * 3.4);
      slamRingMat.opacity = (1 - rt) * 0.85;
      if (state.slamRingTimer <= 0) {
        slamRing.visible = false;
      }
    }

    // 腰部扭轉與前傾 + 頭部逆向穩定
    const prevWaistYaw = state.waistYaw;
    state.waistYaw = THREE.MathUtils.damp(state.waistYaw, targetWaistYaw, 20, dt);
    state.waistLean = THREE.MathUtils.damp(state.waistLean, targetWaistLean, 18, dt);
    bodyPivot.rotation.y = state.waistYaw;
    bodyPivot.rotation.x = state.waistLean;
    headPivot.rotation.y = -state.waistYaw * 0.55;

    // 同步右手臂至 weaponPivot 內的 rightHand(0,0,0)
    alignLimbCylinder(rightArmMesh, rightShoulderLocal, weaponPivot.position);

    // 計算 swordGroup 劍柄下方 (y = -0.1) 的世界座標，讓左手精準貼合共握，並防止手臂穿過胸口
    bodyPivot.updateMatrixWorld(true);
    if (useLeftGrip) {
      lowerGripAnchor.getWorldPosition(_vec3A);
      bodyPivot.worldToLocal(_vec3A);
      leftHand.position.lerp(_vec3A, 1 - Math.exp(-leftHandBlendRate * dt));
    } else {
      _vec3A.set(freeLeftTargetX, freeLeftTargetY, freeLeftTargetZ);
      leftHand.position.lerp(_vec3A, 1 - Math.exp(-16 * dt));
    }

    _vec3B
      .copy(leftShoulderLocal)
      .lerp(leftHand.position, 0.45)
      .lerp(leftElbowHint, 0.72);
    if (_vec3B.z < 0.36 && leftHand.position.z > 0.2) {
      _vec3B.z = 0.36;
    }
    alignLimbCylinder(leftUpperArm, leftShoulderLocal, _vec3B);
    alignLimbCylinder(leftForearm, _vec3B, leftHand.position);

    // 長耳二階彈簧阻尼慣性物理
    const waistAngularVel = (state.waistYaw - prevWaistYaw) / dt;
    const targetEarPitch = state.grounded
      ? -0.08 + Math.sin(elapsed * 2.2) * 0.04 - speedRatio * 0.22
      : -0.48;
    const springK = 145;
    const springDamp = 10.5;

    const pitchForce =
      (targetEarPitch - state.earPitch) * springK -
      state.earPitchVel * springDamp -
      THREE.MathUtils.clamp(forwardAccel * 0.16, -12, 12);
    state.earPitchVel += pitchForce * dt;
    state.earPitch = THREE.MathUtils.clamp(state.earPitch + state.earPitchVel * dt, -1.15, 0.95);

    const rollForce =
      (0 - state.earRoll) * springK -
      state.earRollVel * springDamp -
      THREE.MathUtils.clamp(sideAccel * 0.12 + waistAngularVel * 0.65, -10, 10);
    state.earRollVel += rollForce * dt;
    state.earRoll = THREE.MathUtils.clamp(state.earRoll + state.earRollVel * dt, -0.65, 0.65);

    earR.rotation.x = state.earPitch;
    earL.rotation.x = state.earPitch * 0.94;
    earR.rotation.z = 0.14 + state.earRoll;
    earL.rotation.z = -0.14 + state.earRoll;
  }

  function getSwordHitbox(): SwordHitbox {
    root.updateMatrixWorld(true);
    bladeBaseAnchor.getWorldPosition(hitboxCache.bladeBase);
    bladeTipAnchor.getWorldPosition(hitboxCache.bladeTip);

    hitboxCache.active = state.attacking && state.inHitWindow;
    hitboxCache.comboStep = state.comboStep;
    hitboxCache.attackId = state.attackId;
    hitboxCache.damage = state.comboStep === 3 ? 55 : state.comboStep === 2 ? 38 : 34;
    hitboxCache.reach = state.comboStep === 3 ? 2.85 : 2.6;
    hitboxCache.origin.set(state.x, state.y, state.z);
    hitboxCache.forward.set(Math.sin(state.facingYaw), 0, Math.cos(state.facingYaw));
    return hitboxCache;
  }



  return {
    mesh: root,
    triggerAttack,
    triggerDodge,
    triggerJump,
    update,
    getSwordHitbox,
    isInvulnerable: () => state.invulnTimer > 0,
    getDodgeCooldownRatio: () => state.dodgeCooldown / state.dodgeMaxCooldown,
    dispose,
  };
}
