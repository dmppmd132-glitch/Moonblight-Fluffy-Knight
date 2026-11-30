import * as THREE from 'three';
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
const _vec3C = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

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

function alignLimbCylinder(
  mesh: THREE.Mesh,
  startPos: THREE.Vector3,
  endPos: THREE.Vector3
): void {
  _vec3C.subVectors(endPos, startPos);
  const len = Math.max(0.02, _vec3C.length());
  mesh.position.copy(startPos).addScaledVector(_vec3C, 0.5);
  mesh.scale.y = len;
  mesh.quaternion.setFromUnitVectors(_upAxis, _vec3C.normalize());
}

function createCrescentGeometry(
  innerR: number,
  outerR: number,
  arcAngle: number,
  segments: number
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = -arcAngle * 0.5 + u * arcAngle;
    const taper = Math.sin(u * Math.PI);
    const rIn = THREE.MathUtils.lerp(outerR - 0.06, innerR, taper);
    const rOut = outerR;
    const c = Math.cos(ang);
    const s = Math.sin(ang);

    positions.push(c * rIn, 0, s * rIn);
    positions.push(c * rOut, 0, s * rOut);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 建立《月蝕之刃：絨毛騎士》主角控制器，包含：
 * - 雙手共握大劍結構（右肩前方 weaponPivot + rightHand 中心嵌劍柄 + leftHand 扶握）
 * - 三階段非線性揮劍（蓄力前搖 -> EaseOutExpo 極速揮砍 + 半月劍氣 -> 重量感收劍）
 * - 三段連擊、踏步前衝（Lunge）、扭腰與長耳二階彈簧慣性
 */
export function createPlayer(scene: THREE.Scene): PlayerController {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  // PBR 材質群
  const furMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f5f9,
      roughness: 0.82,
      metalness: 0.02,
    })
  );
  const innerEarMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0a8bc,
      roughness: 0.72,
      metalness: 0.02,
    })
  );
  const cloakMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2d1832,
      roughness: 0.86,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
  );
  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.9,
      roughness: 0.15,
      metalness: 0.1,
    })
  );
  const noseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      roughness: 0.5,
      metalness: 0.05,
    })
  );

  // 1. 圓滾滾軀幹與暗黑披風
  const torso = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.4, 20, 16)), furMat);
  torso.scale.set(0.96, 1.12, 0.9);
  torso.position.y = 0.52;
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);

  const collar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.3, 0.42, 0.2, 16, 1, true)),
    cloakMat
  );
  collar.position.y = 0.74;
  collar.castShadow = true;
  bodyPivot.add(collar);

  const cape = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.48, 0.05)), cloakMat);
  cape.position.set(0, 0.52, -0.34);
  cape.rotation.x = 0.26;
  cape.castShadow = true;
  bodyPivot.add(cape);

  // 2. 圓球尾巴
  const tail = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.15, 14, 12)), furMat);
  tail.position.set(0, 0.34, -0.38);
  tail.castShadow = true;
  bodyPivot.add(tail);

  // 3. 雙腳（面向 +Z 時，左腳為 +X、右腳為 -X）
  const footGeo = trackGeo(new THREE.SphereGeometry(0.12, 12, 10));
  const footL = new THREE.Mesh(footGeo, furMat);
  footL.scale.set(0.85, 0.58, 1.38);
  footL.position.set(0.2, 0.07, 0.1);
  footL.castShadow = true;
  bodyPivot.add(footL);

  const footR = new THREE.Mesh(footGeo, furMat);
  footR.scale.set(0.85, 0.58, 1.38);
  footR.position.set(-0.2, 0.07, 0.1);
  footR.castShadow = true;
  bodyPivot.add(footR);

  // 4. 頭部與發光雙眼
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.98, 0.05);
  bodyPivot.add(headPivot);

  const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 20, 16)), furMat);
  head.scale.set(1.06, 0.96, 0.98);
  head.castShadow = true;
  headPivot.add(head);

  const muzzle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 10)), furMat);
  muzzle.scale.set(1.25, 0.85, 0.85);
  muzzle.position.set(0, -0.05, 0.28);
  headPivot.add(muzzle);

  const nose = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.04, 10, 8)), noseMat);
  nose.position.set(0, -0.02, 0.36);
  headPivot.add(nose);

  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.052, 12, 10));
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(0.14, 0.05, 0.27);
  headPivot.add(eyeL);

  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(-0.14, 0.05, 0.27);
  headPivot.add(eyeR);

  // 5. 兩隻長耳朵（含物理慣性樞紐）
  const earOuterGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.088, 0.54, 12));
  const earTipGeo = trackGeo(new THREE.SphereGeometry(0.055, 10, 8));
  const earInnerGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.05, 0.42, 10));

  function makeEar(side: number): THREE.Group {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.15, 0.24, -0.02);

    const outer = new THREE.Mesh(earOuterGeo, furMat);
    outer.position.y = 0.27;
    outer.scale.set(1, 1, 0.68);
    outer.castShadow = true;
    earPivot.add(outer);

    const tip = new THREE.Mesh(earTipGeo, furMat);
    tip.position.y = 0.54;
    tip.scale.set(1, 1, 0.68);
    earPivot.add(tip);

    const inner = new THREE.Mesh(earInnerGeo, innerEarMat);
    inner.position.set(0, 0.26, 0.026);
    inner.scale.set(1, 1, 0.45);
    earPivot.add(inner);

    earPivot.rotation.z = -side * 0.14;
    earPivot.rotation.x = -0.08;
    headPivot.add(earPivot);
    return earPivot;
  }

  const earL = makeEar(1);
  const earR = makeEar(-1);

  // =========================================================================
  // 6. 真實握劍結構：右肩前方 weaponPivot + rightHand 中心嵌劍柄 + 黑暗符文大劍
  // =========================================================================
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(-0.24, 0.68, 0.18);
  bodyPivot.add(weaponPivot);

  // 右手白色圓球（置於 weaponPivot 內，作為大劍劍柄的實體握持中心）
  const rightHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.088, 14, 12)), furMat);
  rightHand.position.set(-0.04, -0.05, 0.24);
  rightHand.castShadow = true;
  weaponPivot.add(rightHand);

  // 右手臂（連接右肩至 rightHand）
  const armUnitGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.072, 1, 10));
  const rightArmMesh = new THREE.Mesh(armUnitGeo, furMat);
  rightArmMesh.castShadow = true;
  const rShoulderLocal = new THREE.Vector3(-0.11, -0.02, -0.1);
  alignLimbCylinder(rightArmMesh, rShoulderLocal, rightHand.position);
  weaponPivot.add(rightArmMesh);

  // 大劍直接綁定於 rightHand 原點，確保手與劍 100% 同步不分離
  const swordPivot = new THREE.Group();
  rightHand.add(swordPivot);

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b202b,
      metalness: 0.9,
      roughness: 0.26,
    })
  );
  const hiltLeatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1c1714,
      roughness: 0.85,
      metalness: 0.08,
    })
  );
  const bladeSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x252d3d,
      metalness: 0.94,
      roughness: 0.2,
    })
  );
  const bladeRuneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.35,
      roughness: 0.2,
      metalness: 0.1,
    })
  );

  // 劍首配重
  const pommel = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.068, 0)), darkMetalMat);
  pommel.position.y = -0.27;
  swordPivot.add(pommel);

  // 劍柄精準穿過 rightHand (0, 0, 0) 中心
  const hilt = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.38, 10)),
    hiltLeatherMat
  );
  hilt.position.y = -0.04;
  swordPivot.add(hilt);

  // 供左手共握的劍柄下方錨點
  const lowerGripAnchor = new THREE.Object3D();
  lowerGripAnchor.position.set(0, -0.15, 0);
  swordPivot.add(lowerGripAnchor);

  // 哥德護手
  const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.065, 0.085)), darkMetalMat);
  guard.position.y = 0.16;
  guard.castShadow = true;
  swordPivot.add(guard);

  // 倒角巨劍劍刃（總長約 1.94m，比兔子身體更長）
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.088, 0);
  bladeShape.lineTo(0.088, 0);
  bladeShape.lineTo(0.062, 1.24);
  bladeShape.lineTo(0, 1.48);
  bladeShape.lineTo(-0.062, 1.24);
  bladeShape.closePath();

  const bladeGeo = trackGeo(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.024,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 2,
    })
  );
  bladeGeo.translate(0, 0, -0.012);
  const blade = new THREE.Mesh(bladeGeo, bladeSteelMat);
  blade.position.y = 0.19;
  blade.castShadow = true;
  swordPivot.add(blade);

  // 劍脊青藍發光符文槽
  const runeStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 1.1, 0.054)), bladeRuneMat);
  runeStrip.position.y = 0.8;
  swordPivot.add(runeStrip);

  // 劍刃世界判定點（根部與劍尖）
  const bladeBaseAnchor = new THREE.Object3D();
  bladeBaseAnchor.position.set(0, 0.22, 0);
  swordPivot.add(bladeBaseAnchor);

  const bladeTipAnchor = new THREE.Object3D();
  bladeTipAnchor.position.set(0, 1.66, 0);
  swordPivot.add(bladeTipAnchor);

  // =========================================================================
  // 7. 左手白色圓球與雙節手臂（待機／奔跑／重劈時伸向劍柄下方扶握）
  // =========================================================================
  const leftHand = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.086, 14, 12)), furMat);
  leftHand.position.set(0.24, 0.52, 0.34);
  leftHand.castShadow = true;
  bodyPivot.add(leftHand);

  const leftUpperArm = new THREE.Mesh(armUnitGeo, furMat);
  leftUpperArm.castShadow = true;
  bodyPivot.add(leftUpperArm);

  const leftForearm = new THREE.Mesh(armUnitGeo, furMat);
  leftForearm.castShadow = true;
  bodyPivot.add(leftForearm);

  const leftShoulderLocal = new THREE.Vector3(0.32, 0.66, 0.08);
  const leftElbowHint = new THREE.Vector3(0.38, 0.51, 0.24);

  // =========================================================================
  // 8. 跟隨點光源、接觸陰影與半月形青藍劍氣特效
  // =========================================================================
  const heroLight = new THREE.PointLight(0x5eead4, 2.5, 10.5, 1.7);
  heroLight.position.set(0, 1.4, 0.35);
  root.add(heroLight);

  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x020409,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
  );
  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.48, 24)),
    contactShadowMat
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const slashPivot = new THREE.Group();
  slashPivot.position.set(0, 0.72, 0.24);
  root.add(slashPivot);

  const slashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slashVfx = new THREE.Mesh(
    trackGeo(createCrescentGeometry(0.95, 2.25, Math.PI * 0.95, 28)),
    slashMat
  );
  slashVfx.visible = false;
  slashPivot.add(slashVfx);

  const slashCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slashCoreVfx = new THREE.Mesh(
    trackGeo(createCrescentGeometry(1.65, 2.22, Math.PI * 0.85, 24)),
    slashCoreMat
  );
  slashVfx.add(slashCoreVfx);

  const slamRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const slamRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.45, 0.78, 32)),
    slamRingMat
  );
  slamRing.rotation.x = -Math.PI / 2;
  slamRing.position.y = 0.04;
  slamRing.visible = false;
  scene.add(slamRing);

  root.position.set(0, 0, 4.5);
  root.rotation.y = Math.PI;
  scene.add(root);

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
    // 雙手共握姿態 & 三階段非線性揮劍動畫
    // =========================================================================
    let useLeftGrip = true;
    let leftHandBlendRate = 18;
    let freeLeftTargetX = 0.36;
    let freeLeftTargetY = 0.56;
    let freeLeftTargetZ = -0.14;
    state.inHitWindow = false;

    if (state.attacking) {
      const prevT = state.attackTimer / state.attackDuration;
      state.attackTimer += dt;
      const t = Math.min(1, state.attackTimer / state.attackDuration);
      const step = state.comboStep;

      let wpX = -0.15;
      let wpY = 0;
      let wpZ = 0;
      let swordX = 1.48;
      const swordY = 0;
      let swordZ = -1.35;
      let slashProgress = 0;

      if (step === 1) {
        // 第 1 擊：右至左橫掃（20% 蓄力前搖 -> 25% EaseOutExpo 極速揮砍 -> 55% 收劍）
        if (t < 0.2) {
          const e = easeInOutQuad(t / 0.2);
          wpY = THREE.MathUtils.lerp(0.2, -1.65, e);
          wpX = THREE.MathUtils.lerp(-0.08, -0.36, e);
          wpZ = THREE.MathUtils.lerp(0.06, -0.32, e);
          swordX = THREE.MathUtils.lerp(-0.46, 1.48, e);
          swordZ = THREE.MathUtils.lerp(-0.28, -1.32, e);
          targetWaistYaw = THREE.MathUtils.lerp(0, -0.48, e);
          targetWaistLean = THREE.MathUtils.lerp(0, -0.14, e);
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
          wpY = THREE.MathUtils.lerp(-1.65, 1.72, e);
          wpX = -0.32;
          wpZ = THREE.MathUtils.lerp(-0.32, 0.42, e);
          swordX = 1.48;
          swordZ = THREE.MathUtils.lerp(-1.32, -1.05, e);
          targetWaistYaw = THREE.MathUtils.lerp(-0.48, 0.58, e);
          targetWaistLean = THREE.MathUtils.lerp(-0.14, 0.34, e);
          useLeftGrip = false;
          freeLeftTargetX = THREE.MathUtils.lerp(0.18, 0.44, e);
          freeLeftTargetY = 0.56;
          freeLeftTargetZ = THREE.MathUtils.lerp(0.22, -0.22, e);
          state.inHitWindow = true;
          slashProgress = e;
        } else {
          const k = (t - 0.45) / 0.55;
          const e = easeInOutQuad(k);
          wpY = THREE.MathUtils.lerp(1.72, 0.26, e);
          wpX = THREE.MathUtils.lerp(-0.32, -0.08, e);
          wpZ = THREE.MathUtils.lerp(0.42, 0.06, e);
          swordX = THREE.MathUtils.lerp(1.48, -0.46, e);
          swordZ = THREE.MathUtils.lerp(-1.05, -0.28, e);
          targetWaistYaw = THREE.MathUtils.lerp(0.58, 0, e);
          targetWaistLean = THREE.MathUtils.lerp(0.34, 0, e);
          useLeftGrip = k > 0.32;
          leftHandBlendRate = 14;
          if (t < 0.54) {
            state.inHitWindow = true;
            slashProgress = 1;
          }
        }
      } else if (step === 2) {
        // 第 2 擊：左至右反手斜撩（無前搖瞬發 -> 70% 重量感收劍）
        if (t < 0.3) {
          const e = easeOutExpo(t / 0.3);
          wpY = THREE.MathUtils.lerp(1.68, -1.58, e);
          wpX = THREE.MathUtils.lerp(-0.04, -0.72, e);
          wpZ = THREE.MathUtils.lerp(0.48, -0.38, e);
          swordX = 1.46;
          swordZ = THREE.MathUtils.lerp(1.22, 0.92, e);
          targetWaistYaw = THREE.MathUtils.lerp(0.55, -0.52, e);
          targetWaistLean = THREE.MathUtils.lerp(0.28, -0.08, e);
          useLeftGrip = false;
          freeLeftTargetX = 0.42;
          freeLeftTargetY = THREE.MathUtils.lerp(0.54, 0.66, e);
          freeLeftTargetZ = THREE.MathUtils.lerp(-0.18, 0.14, e);
          state.inHitWindow = true;
          slashProgress = e;
        } else {
          const k = (t - 0.3) / 0.7;
          const e = easeInOutQuad(k);
          wpY = THREE.MathUtils.lerp(-1.58, 0.26, e);
          wpX = THREE.MathUtils.lerp(-0.72, -0.08, e);
          wpZ = THREE.MathUtils.lerp(-0.38, 0.06, e);
          swordX = THREE.MathUtils.lerp(1.46, -0.46, e);
          swordZ = THREE.MathUtils.lerp(0.92, -0.28, e);
          targetWaistYaw = THREE.MathUtils.lerp(-0.52, 0, e);
          targetWaistLean = THREE.MathUtils.lerp(-0.08, 0, e);
          useLeftGrip = k > 0.28;
          leftHandBlendRate = 14;
          if (t < 0.38) {
            state.inHitWindow = true;
            slashProgress = 1;
          }
        }
      } else {
        // 第 3 擊：小跳躍雙手重劈
        useLeftGrip = true;
        leftHandBlendRate = 32;
        if (t < 0.22) {
          const e = easeInOutQuad(t / 0.22);
          wpX = THREE.MathUtils.lerp(-0.1, -2.35, e);
          wpY = THREE.MathUtils.lerp(0.24, 0.12, e);
          wpZ = THREE.MathUtils.lerp(0.06, 0.16, e);
          swordX = THREE.MathUtils.lerp(-0.46, 0.58, e);
          swordZ = THREE.MathUtils.lerp(-0.28, 0.12, e);
          targetWaistLean = THREE.MathUtils.lerp(0, -0.26, e);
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
          wpX = THREE.MathUtils.lerp(-2.35, 1.05, e);
          wpY = 0.12;
          wpZ = 0.16;
          swordX = THREE.MathUtils.lerp(0.58, 1.48, e);
          swordZ = 0.08;
          targetWaistLean = THREE.MathUtils.lerp(-0.26, 0.46, e);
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
          wpX = THREE.MathUtils.lerp(1.05, -0.08, e);
          wpY = THREE.MathUtils.lerp(0.12, 0.26, e);
          wpZ = THREE.MathUtils.lerp(0.16, 0.06, e);
          swordX = THREE.MathUtils.lerp(1.48, -0.46, e);
          swordZ = THREE.MathUtils.lerp(0.08, -0.28, e);
          targetWaistLean = THREE.MathUtils.lerp(0.46, 0, e);
          if (t < 0.56) {
            state.inHitWindow = true;
            slashProgress = 1;
          }
        }
      }

      weaponPivot.rotation.set(wpX, wpY, wpZ);
      swordPivot.rotation.set(swordX, swordY, swordZ);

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
      // 待機／奔跑：雙手共握大劍斜扛右肩上，隨呼吸與步伐微微起伏
      const guardBob = breath * 0.045 + Math.sin(state.walkPhase) * speedRatio * 0.035;
      weaponPivot.rotation.x = THREE.MathUtils.damp(weaponPivot.rotation.x, -0.08 + guardBob, 12, dt);
      weaponPivot.rotation.y = THREE.MathUtils.damp(weaponPivot.rotation.y, 0.26, 12, dt);
      weaponPivot.rotation.z = THREE.MathUtils.damp(weaponPivot.rotation.z, 0.06, 12, dt);

      swordPivot.rotation.x = THREE.MathUtils.damp(
        swordPivot.rotation.x,
        -0.46 + breath * 0.025,
        12,
        dt
      );
      swordPivot.rotation.y = THREE.MathUtils.damp(swordPivot.rotation.y, 0, 12, dt);
      swordPivot.rotation.z = THREE.MathUtils.damp(swordPivot.rotation.z, -0.28, 12, dt);

      useLeftGrip = true;
      leftHandBlendRate = 24;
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

    // 同步左手至劍柄下方扶握點（或單手橫掃時展開平衡），並更新雙節左手臂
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
      .lerp(leftHand.position, 0.48)
      .lerp(leftElbowHint, 0.45);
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

  function dispose(): void {
    scene.remove(root);
    scene.remove(slamRing);
    for (const geo of disposableGeometries) {
      geo.dispose();
    }
    for (const mat of disposableMaterials) {
      mat.dispose();
    }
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
