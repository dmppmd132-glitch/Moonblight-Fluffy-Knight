import * as THREE from 'three';
import {
  alignLimbCylinder,
  buildRabbitModel,
  type SkinId,
  type WeaponType,
} from './rabbitModel';
import { soundManager } from './sound';

export type { SkinId, WeaponType };

export interface MoveInput {
  /** 水平輸入 (-1 = 左, +1 = 右) */
  x: number;
  /** 垂直輸入 (-1 = 搖桿向上/前進, +1 = 搖桿向下/後退) */
  y: number;
}

export interface SwordHitbox {
  /** 目前是否處於有效揮砍判定幀 */
  active: boolean;
  /** 當前連擊段數 (大劍 1~3 / 雙刀 1~4) */
  comboStep: number;
  /** 每次揮擊的唯一遞增識別碼（主程式可用於避免同一刀重複扣血） */
  attackId: number;
  /** 當前這刀對應的建議傷害值 */
  damage: number;
  /** 主角中心世界座標 */
  origin: THREE.Vector3;
  /** 主角面向單位向量（XZ 平面） */
  forward: THREE.Vector3;
  /** 劍刃根部世界座標 */
  bladeBase: THREE.Vector3;
  /** 劍刃尖端世界座標 */
  bladeTip: THREE.Vector3;
  /** 揮砍扇形覆蓋半徑 */
  reach: number;
  /** 劍刃碰撞半徑 */
  radius: number;
}

export interface PlayerHealthState {
  hp: number;
  maxHp: number;
  potions: number;
  isDead: boolean;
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
  /** 即時切換大劍／月光雙刀，中斷當前攻擊並回傳切換後的武器名稱 */
  switchWeapon: () => WeaponType;
  /** 取得目前裝備的武器類型 */
  getCurrentWeapon: () => WeaponType;
  /** 即時切換角色外觀造型（月光騎士／暗影黑兔） */
  setSkin: (skinId: SkinId) => void;
  /** 受到傷害並觸發無敵保護與擊退 */
  takeDamage: (amount: number, attackerPos?: THREE.Vector3) => boolean;
  /** 使用月光治療藥水恢復生命值 */
  usePotion: () => boolean;
  /** 取得當前生命值、藥水數量與死亡狀態 */
  getHealthState: () => PlayerHealthState;
  /** 每幀更新移動、物理、雙手共握／雙刀姿態與連擊動畫 */
  update: (delta: number, moveInput: MoveInput, cameraYaw: number) => void;
  /** 取得當前揮劍的判定範圍與劍刃世界座標 */
  getSwordHitbox: () => SwordHitbox;
  /** 目前是否處於閃避或受傷後無敵時間 */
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
    twinBladeR,
    twinBladeL,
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
    setWeaponVisual,
    applySkin,
    updateVisuals,
    dispose,
  } = buildRabbitModel(scene);

  // 雙刀第 3 擊交叉雙重斬擊用的第二道交錯劍氣（共享幾何與材質，隨 root 一併釋放）
  const slashPivot2 = new THREE.Group();
  slashPivot2.position.copy(slashPivot.position);
  root.add(slashPivot2);

  const slashVfx2 = new THREE.Mesh(slashVfx.geometry, slashMat);
  slashVfx2.visible = false;
  slashPivot2.add(slashVfx2);

  if (slashVfx.children.length > 0 && slashVfx.children[0] instanceof THREE.Mesh) {
    const coreClone = new THREE.Mesh(slashVfx.children[0].geometry, slashCoreMat);
    slashVfx2.add(coreClone);
  }

  // 雙刀劍刃判定錨點
  const twinBaseR = new THREE.Object3D();
  twinBaseR.position.set(0, 0.13, 0);
  twinBladeR.add(twinBaseR);
  const twinTipR = new THREE.Object3D();
  twinTipR.position.set(0, 0.85, 0);
  twinBladeR.add(twinTipR);

  const twinBaseL = new THREE.Object3D();
  twinBaseL.position.set(0, 0.13, 0);
  twinBladeL.add(twinBaseL);
  const twinTipL = new THREE.Object3D();
  twinTipL.position.set(0, 0.85, 0);
  twinBladeL.add(twinTipL);

  const twinLeftElbowHint = new THREE.Vector3(0.48, 0.56, 0.12);
  leftHand.rotation.order = 'YXZ';

  let currentWeapon: WeaponType = 'greatsword';

  // =========================================================================
  // 角色移動、跳躍、閃避與雙武器連擊狀態機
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

    // 生命值、受傷無敵與治療藥水狀態
    maxHp: 100,
    hp: 100,
    hurtInvulnTimer: 0,
    potions: 3,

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
    slashVfx2.visible = false;

    if (state.lastInputLenSq > 0.02) {
      state.facingYaw = Math.atan2(state.lastInputX, state.lastInputZ);
    }

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    if (currentWeapon === 'twinblades') {
      // 月光雙刀四段極速連斬（前搖極短、攻速快）
      if (step === 1) {
        // 第 1 擊：右手快速斜劈
        state.attackDuration = 0.28;
        slashPivot.rotation.set(0.16, 0, 0.48);
        state.lungeVx = fwdX * 4.8;
        state.lungeVz = fwdZ * 4.8;
      } else if (step === 2) {
        // 第 2 擊：左手緊接交叉橫斬
        state.attackDuration = 0.26;
        slashPivot.rotation.set(0.14, 0, -0.46);
        state.lungeVx = fwdX * 5.2;
        state.lungeVz = fwdZ * 5.2;
        state.slashActive = true;
        state.slashFadeTimer = 0;
        slashVfx.visible = true;
      } else if (step === 3) {
        // 第 3 擊：雙手同時十字交叉雙重斬擊（同時發射兩道交錯劍氣）
        state.attackDuration = 0.31;
        slashPivot.rotation.set(0.14, 0, 0.52);
        slashPivot2.rotation.set(0.14, 0, -0.52);
      } else {
        // 第 4 擊：向前突進旋轉 360 度雙刀旋風斬
        state.attackDuration = 0.34;
        slashPivot.rotation.set(0, 0, 0);
        state.lungeVx = fwdX * 9.4;
        state.lungeVz = fwdZ * 9.4;
        state.slashActive = true;
        state.slashFadeTimer = 0;
        slashVfx.visible = true;
        state.earRollVel += 7.5;
      }
      soundManager.playTwinSlash(step);
      return;
    }

    // 黑暗符文大劍三段重擊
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
    if (state.dodging || state.hp <= 0) return false;

    const maxSteps = currentWeapon === 'twinblades' ? 4 : 3;

    if (!state.attacking) {
      const nextStep =
        state.comboResetTimer > 0 && state.comboStep < maxSteps ? state.comboStep + 1 : 1;
      startComboStep(nextStep);
      return true;
    }

    const progress = state.attackTimer / state.attackDuration;
    const queueThreshold = currentWeapon === 'twinblades' ? 0.14 : 0.22;
    if (progress > queueThreshold && state.comboStep < maxSteps) {
      state.comboQueued = true;
      return true;
    }
    return false;
  }

  function triggerJump(): boolean {
    soundManager.unlock();
    if (!state.grounded || state.hp <= 0) return false;
    state.grounded = false;
    state.vy = 7.4;
    state.squash = 1.24;
    state.earPitchVel += 6.5;
    soundManager.playJump();
    return true;
  }

  function triggerDodge(): boolean {
    soundManager.unlock();
    if (state.dodging || state.dodgeCooldown > 0 || state.hp <= 0) return false;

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
    slashVfx2.visible = false;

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

  function switchWeapon(): WeaponType {
    soundManager.unlock();
    currentWeapon = currentWeapon === 'greatsword' ? 'twinblades' : 'greatsword';
    setWeaponVisual(currentWeapon);

    // 中斷當前攻擊與劍氣，確保切換瞬間手部姿態乾淨俐落
    state.attacking = false;
    state.inHitWindow = false;
    state.comboQueued = false;
    state.comboStep = 0;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.slashActive = false;
    state.waistYaw = 0;
    state.waistLean = 0;
    slashVfx.visible = false;
    slashVfx2.visible = false;
    swordGroup.rotation.set(0, 0, 0);

    soundManager.playSwitchWeapon();
    return currentWeapon;
  }

  function getCurrentWeapon(): WeaponType {
    return currentWeapon;
  }

  function takeDamage(amount: number, attackerPos?: THREE.Vector3): boolean {
    if (state.invulnTimer > 0 || state.hurtInvulnTimer > 0 || state.hp <= 0) {
      return false;
    }

    const dmg = Math.max(0, amount);
    if (dmg <= 0) return false;

    state.hp = Math.max(0, state.hp - dmg);
    state.hurtInvulnTimer = 1.1;
    soundManager.playPlayerHurt();

    if (attackerPos) {
      const dx = state.x - attackerPos.x;
      const dz = state.z - attackerPos.z;
      const dist = Math.hypot(dx, dz);
      const nx = dist > 0.001 ? dx / dist : -Math.sin(state.facingYaw);
      const nz = dist > 0.001 ? dz / dist : -Math.cos(state.facingYaw);
      state.lungeVx = nx * 9.5;
      state.lungeVz = nz * 9.5;
      state.earPitchVel -= 14.0;
      state.earRollVel += 8.0;
    }

    return true;
  }

  function usePotion(): boolean {
    soundManager.unlock();
    if (state.potions <= 0 || state.hp <= 0 || state.hp >= state.maxHp) {
      return false;
    }
    state.potions -= 1;
    state.hp = Math.min(state.maxHp, state.hp + 45);
    soundManager.playHeal();
    return true;
  }

  function getHealthState(): PlayerHealthState {
    return {
      hp: state.hp,
      maxHp: state.maxHp,
      potions: state.potions,
      isDead: state.hp <= 0,
    };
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
    if (state.hurtInvulnTimer > 0) {
      state.hurtInvulnTimer = Math.max(0, state.hurtInvulnTimer - dt);
      bodyPivot.visible = Math.sin(elapsed * 38) > 0;
    } else if (!bodyPivot.visible) {
      bodyPivot.visible = true;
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
      const baseSpeed = currentWeapon === 'twinblades' ? 6.1 * 1.15 : 6.1;
      const atkSpeed = currentWeapon === 'twinblades' ? 2.6 : 1.8;
      const moveSpeed = state.attacking ? atkSpeed : baseSpeed;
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
    // 雙武器姿態 & 連擊動畫（大劍雙手共握 3 段 vs 雙刀分持四段極速連斬）
    // =========================================================================
    const isTwin = currentWeapon === 'twinblades';
    let useLeftGrip = !isTwin;
    let leftHandBlendRate = 26;
    let freeLeftTargetX = isTwin ? 0.42 : 0.36;
    let freeLeftTargetY = isTwin ? 0.64 + breath * 0.018 : 0.58;
    let freeLeftTargetZ = isTwin ? 0.28 : 0.08;
    let targetLeftRotX = isTwin ? 0.48 + breath * 0.04 : 0;
    let targetLeftRotY = isTwin ? 0.25 : 0;
    let targetLeftRotZ = isTwin ? -0.42 : 0;

    let targetPivotPosX = weaponPivotBasePos.x;
    let targetPivotPosY = weaponPivotBasePos.y;
    let targetPivotPosZ = weaponPivotBasePos.z;
    state.inHitWindow = false;
    let forceImmediateWaistSpin = false;

    const idleWpX = isTwin ? 0.48 + breath * 0.04 : 0.38 + breath * 0.035;
    const idleWpY = isTwin ? -0.25 : -0.22;
    const idleWpZ = isTwin ? 0.42 : 0.52;
    const idleTwinRPosX = -0.42;
    const idleTwinRPosY = 0.64;
    const idleTwinRPosZ = 0.28;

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

      if (isTwin) {
        useLeftGrip = false;
        leftHandBlendRate = 32;

        if (step === 1) {
          // 雙刀第 1 擊：右手快速斜劈
          if (t < 0.14) {
            const e = easeInOutQuad(t / 0.14);
            wpX = THREE.MathUtils.lerp(idleWpX, -0.35, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.5, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.05, e);
            targetPivotPosX = THREE.MathUtils.lerp(idleTwinRPosX, -0.48, e);
            targetPivotPosY = THREE.MathUtils.lerp(idleTwinRPosY, 0.84, e);
            targetPivotPosZ = THREE.MathUtils.lerp(idleTwinRPosZ, 0.18, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.36, e);
          } else if (t < 0.52) {
            const e = easeOutExpo((t - 0.14) / 0.38);
            if (prevT < 0.14) {
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
              state.earPitchVel -= 3.8;
            }
            wpX = THREE.MathUtils.lerp(-0.35, 1.15, e);
            wpY = THREE.MathUtils.lerp(-0.5, 1.95, e);
            wpZ = THREE.MathUtils.lerp(1.05, 0.68, e);
            targetPivotPosX = THREE.MathUtils.lerp(-0.48, 0.15, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.84, 0.56, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.18, 0.48, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.36, 0.48, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.24, e);
            freeLeftTargetX = 0.44;
            freeLeftTargetY = 0.62;
            freeLeftTargetZ = 0.06;
            targetLeftRotX = 0.35;
            targetLeftRotZ = -0.58;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const e = easeInOutQuad((t - 0.52) / 0.48);
            wpX = THREE.MathUtils.lerp(1.15, idleWpX, e);
            wpY = THREE.MathUtils.lerp(1.95, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.68, idleWpZ, e);
            targetPivotPosX = THREE.MathUtils.lerp(0.15, idleTwinRPosX, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.56, idleTwinRPosY, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.48, idleTwinRPosZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.48, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.24, 0, e);
            if (t < 0.6) {
              state.inHitWindow = true;
              slashProgress = 1;
            }
          }
        } else if (step === 2) {
          // 雙刀第 2 擊：左手緊接交叉橫斬
          if (t < 0.44) {
            const e = easeOutExpo(t / 0.44);
            freeLeftTargetX = THREE.MathUtils.lerp(0.46, -0.18, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.82, 0.56, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.26, 0.48, e);
            targetLeftRotX = THREE.MathUtils.lerp(-0.22, 1.25, e);
            targetLeftRotY = THREE.MathUtils.lerp(0.45, -1.85, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.92, -0.52, e);
            // 右手收至側後方蓄勢
            wpX = 0.32;
            wpY = -0.35;
            wpZ = 0.62;
            targetPivotPosX = -0.44;
            targetPivotPosY = 0.64;
            targetPivotPosZ = 0.06;
            targetWaistYaw = THREE.MathUtils.lerp(0.45, -0.52, e);
            targetWaistLean = 0.22;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const e = easeInOutQuad((t - 0.44) / 0.56);
            freeLeftTargetX = THREE.MathUtils.lerp(-0.18, 0.42, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.56, 0.64, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.48, 0.28, e);
            targetLeftRotX = THREE.MathUtils.lerp(1.25, 0.48, e);
            targetLeftRotY = THREE.MathUtils.lerp(-1.85, 0.25, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.52, -0.42, e);
            wpX = THREE.MathUtils.lerp(0.32, idleWpX, e);
            wpY = THREE.MathUtils.lerp(-0.35, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.62, idleWpZ, e);
            targetPivotPosX = THREE.MathUtils.lerp(-0.44, idleTwinRPosX, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.64, idleTwinRPosY, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.06, idleTwinRPosZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.52, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.22, 0, e);
            if (t < 0.54) {
              state.inHitWindow = true;
              slashProgress = 1;
            }
          }
        } else if (step === 3) {
          // 雙刀第 3 擊：雙手十字交叉雙重斬擊 + 雙道交錯劍氣
          if (t < 0.16) {
            const e = easeInOutQuad(t / 0.16);
            targetPivotPosX = THREE.MathUtils.lerp(idleTwinRPosX, -0.56, e);
            targetPivotPosY = THREE.MathUtils.lerp(idleTwinRPosY, 0.84, e);
            targetPivotPosZ = THREE.MathUtils.lerp(idleTwinRPosZ, 0.2, e);
            wpX = THREE.MathUtils.lerp(idleWpX, -0.15, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.6, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.12, e);

            freeLeftTargetX = THREE.MathUtils.lerp(0.42, 0.56, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.64, 0.84, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.28, 0.2, e);
            targetLeftRotX = THREE.MathUtils.lerp(0.48, -0.15, e);
            targetLeftRotY = THREE.MathUtils.lerp(0.25, 0.6, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.42, -1.12, e);
            targetWaistLean = THREE.MathUtils.lerp(0, -0.14, e);
          } else if (t < 0.55) {
            const e = easeOutExpo((t - 0.16) / 0.39);
            if (prevT < 0.16) {
              state.lungeVx = fwdX * 7.0;
              state.lungeVz = fwdZ * 7.0;
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
              slashVfx2.visible = true;
              state.earPitchVel -= 6.0;
            }
            targetPivotPosX = THREE.MathUtils.lerp(-0.56, 0.12, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.84, 0.58, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.2, 0.5, e);
            wpX = THREE.MathUtils.lerp(-0.15, 1.28, e);
            wpY = THREE.MathUtils.lerp(-0.6, 1.85, e);
            wpZ = THREE.MathUtils.lerp(1.12, 0.52, e);

            freeLeftTargetX = THREE.MathUtils.lerp(0.56, -0.12, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.84, 0.62, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.2, 0.5, e);
            targetLeftRotX = THREE.MathUtils.lerp(-0.15, 1.28, e);
            targetLeftRotY = THREE.MathUtils.lerp(0.6, -1.85, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-1.12, -0.52, e);

            targetWaistLean = THREE.MathUtils.lerp(-0.14, 0.34, e);
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const e = easeInOutQuad((t - 0.55) / 0.45);
            targetPivotPosX = THREE.MathUtils.lerp(0.12, idleTwinRPosX, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.58, idleTwinRPosY, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.5, idleTwinRPosZ, e);
            wpX = THREE.MathUtils.lerp(1.28, idleWpX, e);
            wpY = THREE.MathUtils.lerp(1.85, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.52, idleWpZ, e);

            freeLeftTargetX = THREE.MathUtils.lerp(-0.12, 0.42, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.62, 0.64, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.5, 0.28, e);
            targetLeftRotX = THREE.MathUtils.lerp(1.28, 0.48, e);
            targetLeftRotY = THREE.MathUtils.lerp(-1.85, 0.25, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.52, -0.42, e);
            targetWaistLean = THREE.MathUtils.lerp(0.34, 0, e);
            if (t < 0.64) {
              state.inHitWindow = true;
              slashProgress = 1;
            }
          }
        } else {
          // 雙刀第 4 擊：向前突進 360 度雙刀旋風斬
          const spinProgress = easeOutExpo(Math.min(1, t / 0.78));
          forceImmediateWaistSpin = true;
          targetWaistYaw = spinProgress * Math.PI * 2;
          targetWaistLean = t < 0.78 ? 0.28 : THREE.MathUtils.lerp(0.28, 0, (t - 0.78) / 0.22);

          if (t < 0.78) {
            targetPivotPosX = -0.48;
            targetPivotPosY = 0.68;
            targetPivotPosZ = 0.14;
            wpX = 0.22;
            wpY = -0.15;
            wpZ = 1.48;

            freeLeftTargetX = 0.48;
            freeLeftTargetY = 0.68;
            freeLeftTargetZ = 0.14;
            targetLeftRotX = 0.22;
            targetLeftRotY = 0.15;
            targetLeftRotZ = -1.48;
            state.inHitWindow = true;
            slashProgress = spinProgress;
          } else {
            const e = easeInOutQuad((t - 0.78) / 0.22);
            targetPivotPosX = THREE.MathUtils.lerp(-0.48, idleTwinRPosX, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.68, idleTwinRPosY, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.14, idleTwinRPosZ, e);
            wpX = THREE.MathUtils.lerp(0.22, idleWpX, e);
            wpY = THREE.MathUtils.lerp(-0.15, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.48, idleWpZ, e);

            freeLeftTargetX = THREE.MathUtils.lerp(0.48, 0.42, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.68, 0.64, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.14, 0.28, e);
            targetLeftRotX = THREE.MathUtils.lerp(0.22, 0.48, e);
            targetLeftRotY = THREE.MathUtils.lerp(0.15, 0.25, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-1.48, -0.42, e);
          }
        }
      } else if (step === 1) {
        // 大劍第 1 擊：右至左橫掃（20% 蓄力前搖 -> 25% EaseOutExpo 極速揮砍 -> 55% 收劍）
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
        // 大劍第 2 擊：左至右反手斜撩（無前搖瞬發 -> 70% 重量感收劍）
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
        // 大劍第 3 擊：小跳躍雙手重劈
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
        if (isTwin) {
          if (step === 1) {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.55, -0.45, slashProgress);
          } else if (step === 2) {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-0.45, -2.55, slashProgress);
          } else if (step === 3) {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.55, -0.45, slashProgress);
            slashVfx2.rotation.y = THREE.MathUtils.lerp(-0.45, -2.55, slashProgress);
            const crossScale = 0.62 + slashProgress * 0.24;
            slashVfx2.scale.set(crossScale, 1, crossScale);
          } else {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-Math.PI * 2, 0.25, slashProgress);
          }
          const twinArcScale = step === 4 ? 0.88 + slashProgress * 0.16 : 0.62 + slashProgress * 0.24;
          slashVfx.scale.set(twinArcScale, 1, twinArcScale);
        } else {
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
      }

      const maxSteps = isTwin ? 4 : 3;
      const cancelPoint = isTwin
        ? step === 1
          ? 0.42
          : step === 2
            ? 0.4
            : step === 3
              ? 0.48
              : 1.0
        : step === 1
          ? 0.56
          : step === 2
            ? 0.52
            : 1.0;

      if (state.comboQueued && t >= cancelPoint && step < maxSteps) {
        startComboStep(step + 1);
      } else if (t >= 1) {
        state.attacking = false;
        state.inHitWindow = false;
        state.comboResetTimer = isTwin ? 0.5 : 0.45;
        if (isTwin && step === 4) {
          state.waistYaw = 0;
        }
      }
    } else {
      // 待機／奔跑姿態：大劍雙手共握 vs 雙刀左右分開持刀備戰
      const walkBob = Math.sin(state.walkPhase) * speedRatio * 0.03;
      const targetBaseX = isTwin ? idleTwinRPosX : weaponPivotBasePos.x;
      const targetBaseY = isTwin ? idleTwinRPosY : weaponPivotBasePos.y;
      const targetBaseZ = isTwin ? idleTwinRPosZ : weaponPivotBasePos.z;

      weaponPivot.position.x = THREE.MathUtils.damp(weaponPivot.position.x, targetBaseX, 14, dt);
      weaponPivot.position.y = THREE.MathUtils.damp(
        weaponPivot.position.y,
        targetBaseY + breath * 0.018 + walkBob,
        14,
        dt
      );
      weaponPivot.position.z = THREE.MathUtils.damp(weaponPivot.position.z, targetBaseZ, 14, dt);

      weaponPivot.rotation.x = THREE.MathUtils.damp(weaponPivot.rotation.x, idleWpX + walkBob * 0.8, 12, dt);
      weaponPivot.rotation.y = THREE.MathUtils.damp(weaponPivot.rotation.y, idleWpY, 12, dt);
      weaponPivot.rotation.z = THREE.MathUtils.damp(weaponPivot.rotation.z, idleWpZ, 12, dt);
      swordGroup.rotation.x = THREE.MathUtils.damp(swordGroup.rotation.x, 0, 14, dt);
      swordGroup.rotation.y = THREE.MathUtils.damp(swordGroup.rotation.y, 0, 14, dt);
      swordGroup.rotation.z = THREE.MathUtils.damp(swordGroup.rotation.z, 0, 14, dt);

      if (isTwin) {
        useLeftGrip = false;
        leftHandBlendRate = 18;
        freeLeftTargetX = 0.42;
        freeLeftTargetY = 0.64 + breath * 0.018 - walkBob;
        freeLeftTargetZ = 0.28;
        targetLeftRotX = 0.48 + breath * 0.04 - walkBob * 0.8;
        targetLeftRotY = 0.25;
        targetLeftRotZ = -0.42;
      } else {
        useLeftGrip = true;
        leftHandBlendRate = 28;
      }
    }

    // 劍氣弧線快速淡出 (0.15s)
    if (state.slashActive) {
      state.slashFadeTimer += dt;
      const ft = state.slashFadeTimer / state.slashFadeDuration;
      if (ft >= 1) {
        state.slashActive = false;
        slashVfx.visible = false;
        slashVfx2.visible = false;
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
    if (forceImmediateWaistSpin) {
      state.waistYaw = targetWaistYaw;
    } else {
      state.waistYaw = THREE.MathUtils.damp(state.waistYaw, targetWaistYaw, 20, dt);
    }
    state.waistLean = THREE.MathUtils.damp(state.waistLean, targetWaistLean, 18, dt);
    bodyPivot.rotation.y = state.waistYaw;
    bodyPivot.rotation.x = state.waistLean;
    headPivot.rotation.y = forceImmediateWaistSpin ? -state.waistYaw * 0.15 : -state.waistYaw * 0.55;

    // 同步右手臂至 weaponPivot 內的 rightHand(0,0,0)
    alignLimbCylinder(rightArmMesh, rightShoulderLocal, weaponPivot.position);

    // 更新左手位置與旋轉（大劍共握 lowerGripAnchor vs 雙刀獨立分持）
    bodyPivot.updateMatrixWorld(true);
    if (useLeftGrip) {
      lowerGripAnchor.getWorldPosition(_vec3A);
      bodyPivot.worldToLocal(_vec3A);
      leftHand.position.lerp(_vec3A, 1 - Math.exp(-leftHandBlendRate * dt));
      leftHand.rotation.x = THREE.MathUtils.damp(leftHand.rotation.x, 0, 18, dt);
      leftHand.rotation.y = THREE.MathUtils.damp(leftHand.rotation.y, 0, 18, dt);
      leftHand.rotation.z = THREE.MathUtils.damp(leftHand.rotation.z, 0, 18, dt);
    } else {
      _vec3A.set(freeLeftTargetX, freeLeftTargetY, freeLeftTargetZ);
      leftHand.position.lerp(_vec3A, 1 - Math.exp(-leftHandBlendRate * dt));
      leftHand.rotation.x = THREE.MathUtils.damp(leftHand.rotation.x, targetLeftRotX, 22, dt);
      leftHand.rotation.y = THREE.MathUtils.damp(leftHand.rotation.y, targetLeftRotY, 22, dt);
      leftHand.rotation.z = THREE.MathUtils.damp(leftHand.rotation.z, targetLeftRotZ, 22, dt);
    }

    const activeElbowHint = isTwin ? twinLeftElbowHint : leftElbowHint;
    _vec3B
      .copy(leftShoulderLocal)
      .lerp(leftHand.position, 0.45)
      .lerp(activeElbowHint, 0.72);
    if (!isTwin && _vec3B.z < 0.36 && leftHand.position.z > 0.2) {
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

    updateVisuals(elapsed);
  }

  function getSwordHitbox(): SwordHitbox {
    root.updateMatrixWorld(true);

    if (currentWeapon === 'twinblades') {
      const useLeftAnchor = state.comboStep === 2;
      (useLeftAnchor ? twinBaseL : twinBaseR).getWorldPosition(hitboxCache.bladeBase);
      (useLeftAnchor ? twinTipL : twinTipR).getWorldPosition(hitboxCache.bladeTip);

      hitboxCache.active = state.attacking && state.inHitWindow;
      hitboxCache.comboStep = state.comboStep;
      hitboxCache.attackId = state.attackId;
      hitboxCache.damage =
        state.comboStep === 4
          ? 26
          : state.comboStep === 3
            ? 24
            : state.comboStep === 2
              ? 20
              : 18;
      hitboxCache.reach = state.comboStep === 4 ? 2.0 : 1.85;
      hitboxCache.radius = 0.42;
      hitboxCache.origin.set(state.x, state.y, state.z);
      const hitboxYaw =
        state.comboStep === 4 ? state.facingYaw + state.waistYaw : state.facingYaw;
      hitboxCache.forward.set(Math.sin(hitboxYaw), 0, Math.cos(hitboxYaw));
      return hitboxCache;
    }

    bladeBaseAnchor.getWorldPosition(hitboxCache.bladeBase);
    bladeTipAnchor.getWorldPosition(hitboxCache.bladeTip);

    hitboxCache.active = state.attacking && state.inHitWindow;
    hitboxCache.comboStep = state.comboStep;
    hitboxCache.attackId = state.attackId;
    hitboxCache.damage = state.comboStep === 3 ? 55 : state.comboStep === 2 ? 38 : 34;
    hitboxCache.reach = state.comboStep === 3 ? 2.85 : 2.6;
    hitboxCache.radius = 0.55;
    hitboxCache.origin.set(state.x, state.y, state.z);
    hitboxCache.forward.set(Math.sin(state.facingYaw), 0, Math.cos(state.facingYaw));
    return hitboxCache;
  }

  return {
    mesh: root,
    triggerAttack,
    triggerDodge,
    triggerJump,
    switchWeapon,
    getCurrentWeapon,
    setSkin: (skinId: SkinId) => applySkin(skinId),
    takeDamage,
    usePotion,
    getHealthState,
    update,
    getSwordHitbox,
    isInvulnerable: () => state.invulnTimer > 0 || state.hurtInvulnTimer > 0,
    getDodgeCooldownRatio: () => state.dodgeCooldown / state.dodgeMaxCooldown,
    dispose,
  };
}
