import * as THREE from 'three';
import {
  alignLimbCylinder,
  buildRabbitModel,
  type SkinId,
  type WeaponType,
} from './rabbitModel';
import { WEAPON_CONFIGS, type WeaponId } from './weapons';
import { soundManager } from './sound';

export type { SkinId, WeaponType, WeaponId };

export interface MoveInput {
  /** 水平輸入 (-1 = 左, +1 = 右) */
  x: number;
  /** 垂直輸入 (-1 = 搖桿向上/前進, +1 = 搖桿向下/後退) */
  y: number;
}

export interface SwordHitbox {
  /** 目前是否處於有效判定幀 */
  active: boolean;
  /** 當前連擊段數或戰技階段 */
  comboStep: number;
  /** 每次攻擊或飛行道具的唯一遞增識別碼（防止同一擊重複扣血） */
  attackId: number;
  /** 當前攻擊對應的傷害值 */
  damage: number;
  /** 攻擊判定中心世界座標 */
  origin: THREE.Vector3;
  /** 攻擊方向單位向量（XZ 平面） */
  forward: THREE.Vector3;
  /** 碰撞線段起點（近戰劍根 / 投射物上一幀座標 / 寬幅劍氣左端） */
  bladeBase: THREE.Vector3;
  /** 碰撞線段終點（近戰劍尖 / 投射物當前座標 / 寬幅劍氣右端） */
  bladeTip: THREE.Vector3;
  /** 圓弧／圓形覆蓋半徑（0 代表僅使用 bladeBase-bladeTip 線段判定） */
  reach: number;
  /** 線段碰撞半徑 */
  radius: number;
  /** 是否為 360 度全向範圍判定（跳過前方扇形夾角篩選） */
  isRadial?: boolean;
  /** 擊退力道倍率（預設 1.0） */
  knockbackScale?: number;
  /** 命中敵人或 Boss 時觸發的回調（用於單體飛行道具消耗或吸血回復） */
  onHit?: (hitX: number, hitZ: number) => void;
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
  /** 觸發普通攻擊或緩存下一段連擊 */
  triggerAttack: () => boolean;
  /** 觸發目前武器專屬的主動戰技 */
  triggerSkill: () => boolean;
  /** 觸發向移動方向（或面向方向）快速閃避衝刺 */
  triggerDodge: () => boolean;
  /** 觸發跳躍 */
  triggerJump: () => boolean;
  /** 出征前設定裝備武器（並重置動作狀態） */
  setWeapon: (weapon: WeaponId) => void;
  /** 取得目前裝備的武器 ID */
  getCurrentWeapon: () => WeaponId;
  /** 即時切換角色外觀造型（月光騎士／暗影黑兔） */
  setSkin: (skinId: SkinId) => void;
  /** 受到傷害並觸發無敵保護與擊退 */
  takeDamage: (amount: number, attackerPos?: THREE.Vector3) => boolean;
  /** 使用月光治療藥水恢復生命值 */
  usePotion: () => boolean;
  /** 取得當前生命值、藥水數量與死亡狀態 */
  getHealthState: () => PlayerHealthState;
  /** 每幀更新移動、物理、五把武器動作、飛行道具與範圍戰技 */
  update: (
    delta: number,
    moveInput: MoveInput,
    cameraYaw: number,
    targets?: readonly THREE.Vector3[]
  ) => void;
  /** 取得目前近戰主判定框（向下相容） */
  getSwordHitbox: () => SwordHitbox;
  /** 取得統一整合的判定陣列（含近戰、光彈、光箭、劍氣波、光柱與箭雨） */
  getActiveHitboxes: () => SwordHitbox[];
  /** 目前是否處於閃避、戰技或受傷後無敵時間 */
  isInvulnerable: () => boolean;
  /** 取得閃避冷卻進度 (0 = 就緒, 1 = 剛進入冷卻) */
  getDodgeCooldownRatio: () => number;
  /** 取得主動戰技冷卻進度 (0 = 就緒, 1 = 剛進入冷卻) */
  getSkillCooldownRatio: () => number;
  /** 釋放幾何體與材質資源 */
  dispose: () => void;
}

type ActiveSkillType =
  | 'crescent_wave'
  | 'phantom_flurry'
  | 'starfall_pillar'
  | 'crimson_harvest'
  | 'arrow_rain';

interface ActiveProjectile {
  kind: 'magic_orb' | 'starlight_arrow' | 'crescent_wave' | 'signal_arrow';
  mesh: THREE.Group;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vx: number;
  vy: number;
  vz: number;
  speed: number;
  life: number;
  maxLife: number;
  damage: number;
  radius: number;
  piercing: boolean;
  homing: boolean;
  consumed: boolean;
  attackId: number;
  trailTimer: number;
  hitbox: SwordHitbox;
}

interface StarfallZone {
  mesh: THREE.Group;
  pillarMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  elapsed: number;
  duration: number;
  pulseIndex: number;
}

interface FallingArrow {
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  vy: number;
}

interface ArrowRainZone {
  ringGroup: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  fillMat: THREE.MeshBasicMaterial;
  centerX: number;
  centerZ: number;
  radius: number;
  elapsed: number;
  delay: number;
  duration: number;
  spawnedCount: number;
  totalArrows: number;
  arrows: FallingArrow[];
}

interface SkillParticle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ImpactRing {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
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

function createCrescentWaveGeometry(innerR: number, outerR: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const segs = 22;
  const halfAngle = Math.PI * 0.44;
  for (let i = 0; i <= segs; i++) {
    const a = THREE.MathUtils.lerp(-halfAngle, halfAngle, i / segs);
    const x = Math.sin(a) * outerR;
    const y = Math.cos(a) * outerR - innerR * 0.35;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = THREE.MathUtils.lerp(-halfAngle, halfAngle, i / segs);
    const edgeT = Math.abs(i / segs - 0.5) * 2;
    const r = THREE.MathUtils.lerp(innerR, outerR * 0.96, edgeT * edgeT);
    const x = Math.sin(a) * r;
    const y = Math.cos(a) * r - innerR * 0.35;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: false,
  });
  geo.translate(0, 0, -0.07);
  return geo;
}

/**
 * 建立《月蝕之刃：絨毛騎士》主角控制器：
 * 支援五把差異化武器普攻、各自專屬主動戰技 `triggerSkill()` 與統一碰撞判定陣列。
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
    staffGroup,
    scytheGroup,
    bowGroup,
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
    dispose: disposeRabbitModel,
  } = buildRabbitModel(scene);

  // 雙刀第 3 擊／幻影亂舞用的第二道交錯劍氣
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

  // 法杖施法水晶錨點、血月巨鐮鐮刃錨點、獵月弓箭尖錨點
  const staffCastAnchor = new THREE.Object3D();
  staffCastAnchor.position.set(0, 1.4, 0);
  staffGroup.add(staffCastAnchor);

  const scytheBaseAnchor = new THREE.Object3D();
  scytheBaseAnchor.position.set(0, 0.85, 0);
  scytheGroup.add(scytheBaseAnchor);
  const scytheTipAnchor = new THREE.Object3D();
  scytheTipAnchor.position.set(0, 1.45, 0.72);
  scytheGroup.add(scytheTipAnchor);

  const bowMuzzleAnchor = new THREE.Object3D();
  bowMuzzleAnchor.position.set(0, 0, 0.55);
  bowGroup.add(bowMuzzleAnchor);

  const twinLeftElbowHint = new THREE.Vector3(0.48, 0.56, 0.12);
  leftHand.rotation.order = 'YXZ';

  // =========================================================================
  // 飛行道具與戰技共用幾何資源（於 dispose 一併釋放）
  // =========================================================================
  const sharedGeos = {
    orbCore: new THREE.SphereGeometry(0.18, 12, 10),
    orbRing: new THREE.TorusGeometry(0.28, 0.032, 6, 20),
    arrowShaft: new THREE.CylinderGeometry(0.022, 0.022, 0.92, 8),
    arrowTip: new THREE.ConeGeometry(0.072, 0.24, 6),
    arrowFin: new THREE.BoxGeometry(0.14, 0.014, 0.18),
    crescentWave: createCrescentWaveGeometry(0.95, 1.85),
    crescentCore: createCrescentWaveGeometry(1.18, 1.72),
    pillarOuter: new THREE.CylinderGeometry(2.35, 2.75, 13.5, 24, 1, true),
    pillarCore: new THREE.CylinderGeometry(0.95, 1.2, 13.5, 16),
    pillarRing: new THREE.RingGeometry(2.85, 3.38, 36),
    rainRing: new THREE.RingGeometry(3.56, 3.82, 42),
    rainFill: new THREE.CircleGeometry(3.76, 42),
    spark: new THREE.OctahedronGeometry(0.085, 0),
    impactRing: new THREE.RingGeometry(0.42, 0.75, 28),
  };

  const sharedMats = {
    orbCore: new THREE.MeshBasicMaterial({
      color: 0xf3e8ff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    orbRing: new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    arrowShaft: new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    arrowTip: new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    crescentOuter: new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    crescentCore: new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  };

  let currentWeapon: WeaponId = 'greatsword';
  let nextAttackId = 1;

  const projectiles: ActiveProjectile[] = [];
  const starfallZones: StarfallZone[] = [];
  const arrowRainZones: ArrowRainZone[] = [];
  const skillParticles: SkillParticle[] = [];
  const impactRings: ImpactRing[] = [];
  const frameAoEPulses: SwordHitbox[] = [];
  const activeHitboxes: SwordHitbox[] = [];

  // =========================================================================
  // 角色移動、跳躍、閃避、五武器普攻與主動戰技狀態機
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

    // 連擊與攻擊狀態
    attacking: false,
    comboStep: 0,
    attackId: 0,
    comboQueued: false,
    comboResetTimer: 0,
    attackTimer: 0,
    attackDuration: 0.48,
    inHitWindow: false,
    slamImpactDone: false,
    rangedFiredThisStep: false,

    // 主動戰技狀態
    skillActive: null as ActiveSkillType | null,
    skillTimer: 0,
    skillDuration: 0.5,
    skillCooldown: 0,
    skillMaxCooldown: WEAPON_CONFIGS.greatsword.skillCooldown,
    skillPulseIndex: 0,
    skillAttackId: 0,
    crimsonHealTriggered: false,
    skillReleased: false,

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

    // 最新輸入方向（供連擊微調、閃避與戰技鎖向使用）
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
    isRadial: false,
    knockbackScale: 1,
  };

  function allocAttackId(): number {
    nextAttackId += 1;
    return nextAttackId;
  }

  function syncSlashColorForWeapon(weapon: WeaponId, overrideHex?: number): void {
    if (overrideHex !== undefined) {
      slashMat.color.setHex(overrideHex);
      slashCoreMat.color.setHex(overrideHex === 0xf43f5e ? 0xfda4af : 0xe0f2fe);
      return;
    }
    if (weapon === 'blood_scythe') {
      slashMat.color.setHex(0xf43f5e);
      slashCoreMat.color.setHex(0xfda4af);
    } else if (weapon === 'twinblades') {
      slashMat.color.setHex(0x2dd4bf);
      slashCoreMat.color.setHex(0xccfbf1);
    } else {
      slashMat.color.setHex(0x38bdf8);
      slashCoreMat.color.setHex(0xe0f2fe);
    }
  }

  function spawnSkillBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    life: number
  ): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(sharedGeos.spark, mat);
      mesh.position.set(x, y, z);
      const a = Math.random() * Math.PI * 2;
      const horiz = speed * (0.45 + Math.random() * 0.75);
      const vy = speed * (0.35 + Math.random() * 0.85);
      scene.add(mesh);
      skillParticles.push({
        mesh,
        vx: Math.cos(a) * horiz,
        vy,
        vz: Math.sin(a) * horiz,
        life,
        maxLife: life,
      });
    }
  }

  function spawnImpactRing(
    x: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    life: number
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sharedGeos.impactRing, mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.position.set(x, 0.05, z);
    mesh.scale.setScalar(startScale);
    scene.add(mesh);
    impactRings.push({ mesh, life, maxLife: life, startScale, endScale });
  }

  function spawnMagicOrb(startPos: THREE.Vector3, dirX: number, dirZ: number, damage: number): void {
    const group = new THREE.Group();
    const core = new THREE.Mesh(sharedGeos.orbCore, sharedMats.orbCore);
    const ring = new THREE.Mesh(sharedGeos.orbRing, sharedMats.orbRing);
    group.add(core);
    group.add(ring);
    group.position.copy(startPos);
    scene.add(group);

    const speed = 13.0;
    const attackId = allocAttackId();
    const proj: ActiveProjectile = {
      kind: 'magic_orb',
      mesh: group,
      pos: startPos.clone(),
      prevPos: startPos.clone(),
      vx: dirX * speed,
      vy: 0,
      vz: dirZ * speed,
      speed,
      life: 1.75,
      maxLife: 1.75,
      damage,
      radius: 0.45,
      piercing: false,
      homing: true,
      consumed: false,
      attackId,
      trailTimer: 0,
      hitbox: {
        active: true,
        comboStep: 1,
        attackId,
        damage,
        origin: new THREE.Vector3().copy(startPos),
        forward: new THREE.Vector3(dirX, 0, dirZ),
        bladeBase: new THREE.Vector3().copy(startPos),
        bladeTip: new THREE.Vector3().copy(startPos),
        reach: 0,
        radius: 0.45,
        isRadial: true,
        knockbackScale: 0.5,
      },
    };
    proj.hitbox.onHit = (hitX, hitZ) => {
      if (proj.consumed) return;
      proj.consumed = true;
      proj.hitbox.active = false;
      spawnSkillBurst(hitX, 0.95, hitZ, 0xa855f7, 12, 5.2, 0.32);
      spawnImpactRing(hitX, hitZ, 0xc084fc, 0.35, 1.45, 0.22);
    };
    projectiles.push(proj);
  }

  function buildArrowMesh(): THREE.Group {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(sharedGeos.arrowShaft, sharedMats.arrowShaft);
    shaft.rotation.x = Math.PI * 0.5;
    g.add(shaft);

    const tip = new THREE.Mesh(sharedGeos.arrowTip, sharedMats.arrowTip);
    tip.rotation.x = Math.PI * 0.5;
    tip.position.z = 0.52;
    g.add(tip);

    const finH = new THREE.Mesh(sharedGeos.arrowFin, sharedMats.arrowTip);
    finH.position.z = -0.36;
    g.add(finH);

    const finV = new THREE.Mesh(sharedGeos.arrowFin, sharedMats.arrowTip);
    finV.rotation.z = Math.PI * 0.5;
    finV.position.z = -0.36;
    g.add(finV);
    return g;
  }

  function spawnStarlightArrow(startPos: THREE.Vector3, dirX: number, dirZ: number): void {
    const group = buildArrowMesh();
    group.position.copy(startPos);
    group.rotation.y = Math.atan2(dirX, dirZ);
    scene.add(group);

    // 極高速直線飛行，射程 14 單位 (speed = 32 -> maxLife = 14 / 32 = 0.4375s)
    const speed = 32.0;
    const maxLife = 14.0 / speed;
    const attackId = allocAttackId();
    const damage = 26;

    const proj: ActiveProjectile = {
      kind: 'starlight_arrow',
      mesh: group,
      pos: startPos.clone(),
      prevPos: startPos.clone(),
      vx: dirX * speed,
      vy: 0,
      vz: dirZ * speed,
      speed,
      life: maxLife,
      maxLife,
      damage,
      radius: 0.38,
      piercing: false,
      homing: false,
      consumed: false,
      attackId,
      trailTimer: 0,
      hitbox: {
        active: true,
        comboStep: 1,
        attackId,
        damage,
        origin: new THREE.Vector3().copy(startPos),
        forward: new THREE.Vector3(dirX, 0, dirZ),
        bladeBase: new THREE.Vector3().copy(startPos),
        bladeTip: new THREE.Vector3().copy(startPos),
        reach: 0,
        radius: 0.38,
        isRadial: true,
        knockbackScale: 0.4,
      },
    };
    proj.hitbox.onHit = (hitX, hitZ) => {
      if (proj.consumed) return;
      proj.consumed = true;
      proj.hitbox.active = false;
      spawnSkillBurst(hitX, 0.95, hitZ, 0xfacc15, 10, 5.5, 0.28);
    };
    projectiles.push(proj);
  }

  function spawnSignalArrow(startPos: THREE.Vector3): void {
    const group = buildArrowMesh();
    group.position.copy(startPos);
    group.rotation.x = -Math.PI * 0.5; // 垂直朝天空射出
    group.scale.setScalar(1.2);
    scene.add(group);

    const attackId = allocAttackId();
    projectiles.push({
      kind: 'signal_arrow',
      mesh: group,
      pos: startPos.clone(),
      prevPos: startPos.clone(),
      vx: 0,
      vy: 30.0,
      vz: 0,
      speed: 30.0,
      life: 0.28,
      maxLife: 0.28,
      damage: 0,
      radius: 0,
      piercing: false,
      homing: false,
      consumed: false,
      attackId,
      trailTimer: 0,
      hitbox: {
        active: false,
        comboStep: 0,
        attackId,
        damage: 0,
        origin: new THREE.Vector3(),
        forward: new THREE.Vector3(0, 1, 0),
        bladeBase: new THREE.Vector3(),
        bladeTip: new THREE.Vector3(),
        reach: 0,
        radius: 0,
      },
    });
  }

  function spawnCrescentWave(startPos: THREE.Vector3, dirX: number, dirZ: number): void {
    const group = new THREE.Group();
    const outerMesh = new THREE.Mesh(sharedGeos.crescentWave, sharedMats.crescentOuter);
    outerMesh.rotation.x = Math.PI * 0.5;
    group.add(outerMesh);

    const coreMesh = new THREE.Mesh(sharedGeos.crescentCore, sharedMats.crescentCore);
    coreMesh.rotation.x = Math.PI * 0.5;
    coreMesh.scale.setScalar(1.02);
    group.add(coreMesh);

    group.position.set(startPos.x, 0.88, startPos.z);
    group.rotation.y = Math.atan2(dirX, dirZ);
    scene.add(group);

    const speed = 17.5;
    const attackId = allocAttackId();
    const damage = 85;
    const rightX = dirZ;
    const rightZ = -dirX;

    const proj: ActiveProjectile = {
      kind: 'crescent_wave',
      mesh: group,
      pos: new THREE.Vector3(startPos.x, 0.88, startPos.z),
      prevPos: new THREE.Vector3(startPos.x, 0.88, startPos.z),
      vx: dirX * speed,
      vy: 0,
      vz: dirZ * speed,
      speed,
      life: 0.9,
      maxLife: 0.9,
      damage,
      radius: 0.72,
      piercing: true,
      homing: false,
      consumed: false,
      attackId,
      trailTimer: 0,
      hitbox: {
        active: true,
        comboStep: 3,
        attackId,
        damage,
        origin: new THREE.Vector3(startPos.x, 0.88, startPos.z),
        forward: new THREE.Vector3(dirX, 0, dirZ),
        bladeBase: new THREE.Vector3(startPos.x - rightX * 1.4, 0.88, startPos.z - rightZ * 1.4),
        bladeTip: new THREE.Vector3(startPos.x + rightX * 1.4, 0.88, startPos.z + rightZ * 1.4),
        reach: 0,
        radius: 0.72,
        isRadial: true,
        knockbackScale: 1.5,
        onHit: (hitX, hitZ) => {
          spawnSkillBurst(hitX, 0.95, hitZ, 0x38bdf8, 12, 6.2, 0.34);
        },
      },
    };
    projectiles.push(proj);
  }

  function spawnStarfallZone(x: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pillar = new THREE.Mesh(sharedGeos.pillarOuter, pillarMat);
    pillar.position.y = 6.75;
    group.add(pillar);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xf3e8ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(sharedGeos.pillarCore, coreMat);
    core.position.y = 6.75;
    group.add(core);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xd8b4fe,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(sharedGeos.pillarRing, ringMat);
    ring.rotation.x = -Math.PI * 0.5;
    ring.position.y = 0.05;
    group.add(ring);

    scene.add(group);
    spawnImpactRing(x, z, 0xa855f7, 0.7, 3.8, 0.42);
    spawnSkillBurst(x, 1.0, z, 0xc084fc, 20, 7.5, 0.5);

    starfallZones.push({
      mesh: group,
      pillarMat,
      coreMat,
      ringMat,
      x,
      z,
      elapsed: 0,
      duration: 1.05,
      pulseIndex: 0,
    });
  }

  function spawnArrowRainZone(centerX: number, centerZ: number): void {
    const ringGroup = new THREE.Group();
    ringGroup.position.set(centerX, 0.04, centerZ);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(sharedGeos.rainRing, outerMat);
    outer.rotation.x = -Math.PI * 0.5;
    ringGroup.add(outer);

    const fillMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fill = new THREE.Mesh(sharedGeos.rainFill, fillMat);
    fill.rotation.x = -Math.PI * 0.5;
    ringGroup.add(fill);

    scene.add(ringGroup);

    arrowRainZones.push({
      ringGroup,
      outerMat,
      fillMat,
      centerX,
      centerZ,
      radius: 3.8,
      elapsed: 0,
      delay: 0.2,
      duration: 1.2,
      spawnedCount: 0,
      totalArrows: 12,
      arrows: [],
    });
  }

  function emitRadialPulse(
    x: number,
    z: number,
    reach: number,
    damage: number,
    knockbackScale: number,
    onHit?: (hitX: number, hitZ: number) => void,
    comboStep = 3
  ): void {
    const attackId = allocAttackId();
    frameAoEPulses.push({
      active: true,
      comboStep,
      attackId,
      damage,
      origin: new THREE.Vector3(x, 0, z),
      forward: new THREE.Vector3(0, 0, 1),
      bladeBase: new THREE.Vector3(x, 0, z),
      bladeTip: new THREE.Vector3(x, 0, z),
      reach,
      radius: 0,
      isRadial: true,
      knockbackScale,
      onHit,
    });
  }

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
    state.attackId = allocAttackId();
    state.comboQueued = false;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.inHitWindow = false;
    state.slamImpactDone = false;
    state.rangedFiredThisStep = false;
    slashVfx2.visible = false;
    syncSlashColorForWeapon(currentWeapon);

    if (state.lastInputLenSq > 0.02) {
      state.facingYaw = Math.atan2(state.lastInputX, state.lastInputZ);
    }

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    if (currentWeapon === 'twinblades') {
      if (step === 1) {
        state.attackDuration = 0.28;
        slashPivot.rotation.set(0.16, 0, 0.48);
        state.lungeVx = fwdX * 4.8;
        state.lungeVz = fwdZ * 4.8;
      } else if (step === 2) {
        state.attackDuration = 0.26;
        slashPivot.rotation.set(0.14, 0, -0.46);
        state.lungeVx = fwdX * 5.2;
        state.lungeVz = fwdZ * 5.2;
        state.slashActive = true;
        state.slashFadeTimer = 0;
        slashVfx.visible = true;
      } else if (step === 3) {
        state.attackDuration = 0.31;
        slashPivot.rotation.set(0.14, 0, 0.52);
        slashPivot2.rotation.set(0.14, 0, -0.52);
      } else {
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

    if (currentWeapon === 'moon_staff') {
      state.attackDuration = step === 3 ? 0.38 : 0.32;
      state.lungeVx = fwdX * 1.4;
      state.lungeVz = fwdZ * 1.4;
      soundManager.playMagicCast();
      return;
    }

    if (currentWeapon === 'starlight_bow') {
      // 風箏拉打流：極短前搖高速射擊，可邊移動邊連射
      state.attackDuration = 0.24;
      soundManager.playBowShoot();
      return;
    }

    if (currentWeapon === 'blood_scythe') {
      // 血月巨鐮：超大範圍橫掃連擊
      if (step === 1) {
        state.attackDuration = 0.44;
        slashPivot.rotation.set(0, 0, 0.08);
      } else if (step === 2) {
        state.attackDuration = 0.38;
        slashPivot.rotation.set(0.12, 0, -0.28);
        state.lungeVx = fwdX * 5.8;
        state.lungeVz = fwdZ * 5.8;
        state.slashActive = true;
        state.slashFadeTimer = 0;
        slashVfx.visible = true;
      } else {
        // 第 3 擊：360 度血月旋風大橫掃
        state.attackDuration = 0.5;
        slashPivot.rotation.set(0, 0, 0);
        state.lungeVx = fwdX * 7.2;
        state.lungeVz = fwdZ * 7.2;
        state.slashActive = true;
        state.slashFadeTimer = 0;
        slashVfx.visible = true;
        state.earRollVel += 8.0;
      }
      soundManager.playSlash(step);
      return;
    }

    // 黑暗符文大劍三段重擊
    if (step === 1) {
      state.attackDuration = 0.48;
      slashPivot.rotation.set(0, 0, 0);
    } else if (step === 2) {
      state.attackDuration = 0.38;
      slashPivot.rotation.set(0.14, 0, -0.44);
      state.lungeVx = fwdX * 6.5;
      state.lungeVz = fwdZ * 6.5;
      state.slashActive = true;
      state.slashFadeTimer = 0;
      slashVfx.visible = true;
    } else {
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

  function getMaxComboSteps(weapon: WeaponId): number {
    if (weapon === 'twinblades') return 4;
    if (weapon === 'starlight_bow') return 1;
    return 3;
  }

  function triggerAttack(): boolean {
    soundManager.unlock();
    if (state.dodging || state.skillActive || state.hp <= 0) return false;

    const maxSteps = getMaxComboSteps(currentWeapon);

    if (!state.attacking) {
      const nextStep =
        maxSteps > 1 && state.comboResetTimer > 0 && state.comboStep < maxSteps
          ? state.comboStep + 1
          : 1;
      startComboStep(nextStep);
      return true;
    }

    const progress = state.attackTimer / state.attackDuration;
    if (currentWeapon === 'starlight_bow') {
      if (progress >= 0.72) {
        startComboStep(1);
        return true;
      }
      state.comboQueued = true;
      return true;
    }

    const queueThreshold = currentWeapon === 'twinblades' ? 0.14 : 0.22;
    if (progress > queueThreshold && state.comboStep < maxSteps) {
      state.comboQueued = true;
      return true;
    }
    return false;
  }

  function triggerSkill(): boolean {
    soundManager.unlock();
    if (state.hp <= 0 || state.dodging || state.skillActive || state.skillCooldown > 0) {
      return false;
    }

    if (state.lastInputLenSq > 0.02) {
      state.facingYaw = Math.atan2(state.lastInputX, state.lastInputZ);
    }

    const cfg = WEAPON_CONFIGS[currentWeapon];
    state.skillCooldown = cfg.skillCooldown;
    state.skillMaxCooldown = cfg.skillCooldown;

    // 取消目前普攻進入戰技施放
    state.attacking = false;
    state.inHitWindow = false;
    state.comboQueued = false;
    state.comboStep = 0;
    state.slashActive = false;
    slashVfx.visible = false;
    slashVfx2.visible = false;

    state.skillTimer = 0;
    state.skillPulseIndex = 0;
    state.skillAttackId = allocAttackId();
    state.crimsonHealTriggered = false;
    state.skillReleased = false;

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    if (currentWeapon === 'greatsword') {
      // 【月牙天衝】
      state.skillActive = 'crescent_wave';
      state.skillDuration = 0.34;
      syncSlashColorForWeapon('greatsword', 0x38bdf8);
      slashPivot.rotation.set(0, 0, 0.12);
      state.lungeVx = fwdX * 6.0;
      state.lungeVz = fwdZ * 6.0;
      soundManager.playSlash(3);
      soundManager.playSkillBurst();
    } else if (currentWeapon === 'twinblades') {
      // 【幻影亂舞】無敵向前高速突進旋風多段連斬
      state.skillActive = 'phantom_flurry';
      state.skillDuration = 0.65;
      state.invulnTimer = Math.max(state.invulnTimer, 0.72);
      syncSlashColorForWeapon('twinblades', 0x2dd4bf);
      slashPivot.rotation.set(0.1, 0, 0.25);
      slashPivot2.rotation.set(-0.1, 0, -0.25);
      state.slashActive = true;
      state.slashFadeTimer = 0;
      slashVfx.visible = true;
      slashVfx2.visible = true;
      soundManager.playTwinSlash(3);
      soundManager.playSkillBurst();
    } else if (currentWeapon === 'moon_staff') {
      // 【星隕審判】前方召喚巨型垂直星光光柱範圍轟炸
      state.skillActive = 'starfall_pillar';
      state.skillDuration = 0.38;
      soundManager.playMagicCast();
      soundManager.playSkillBurst();
    } else if (currentWeapon === 'blood_scythe') {
      // 【猩紅收割】360 度血色大旋風橫掃 + 每命中回血 12
      state.skillActive = 'crimson_harvest';
      state.skillDuration = 0.48;
      syncSlashColorForWeapon('blood_scythe', 0xf43f5e);
      slashPivot.rotation.set(0, 0, 0);
      slashPivot2.rotation.set(0, 0, 0.24);
      state.lungeVx = fwdX * 4.5;
      state.lungeVz = fwdZ * 4.5;
      soundManager.playSlash(3);
      soundManager.playSkillBurst();
    } else {
      // 【流星箭雨】朝天空射出信號光箭，隨後前方 5 單位處半徑 3.8 降下 12 支金色箭雨
      state.skillActive = 'arrow_rain';
      state.skillDuration = 0.26;
      soundManager.playBowShoot(1);
      soundManager.playSkillBurst();
    }

    return true;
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
    state.invulnTimer = Math.max(state.invulnTimer, 0.34);
    state.attacking = false;
    state.skillActive = null;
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

  function setWeapon(weapon: WeaponId): void {
    currentWeapon = weapon;
    setWeaponVisual(weapon);
    syncSlashColorForWeapon(weapon);

    // 切換時重置動作與技能冷卻上限
    state.attacking = false;
    state.skillActive = null;
    state.inHitWindow = false;
    state.comboQueued = false;
    state.comboStep = 0;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.slashActive = false;
    state.skillCooldown = 0;
    state.skillMaxCooldown = WEAPON_CONFIGS[weapon].skillCooldown;
    state.waistYaw = 0;
    state.waistLean = 0;
    slashVfx.visible = false;
    slashVfx2.visible = false;
    swordGroup.rotation.set(0, 0, 0);
  }

  function getCurrentWeapon(): WeaponId {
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

  function updateProjectilesAndZones(dt: number, targets?: readonly THREE.Vector3[]): void {
    // 1. 更新飛行道具（追蹤光彈、星辰光箭、月牙劍氣波、信號光箭）
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      if (p.consumed || p.life <= 0) {
        scene.remove(p.mesh);
        projectiles.splice(i, 1);
        continue;
      }

      p.life -= dt;
      if (p.life <= 0) {
        if (p.kind === 'signal_arrow') {
          spawnSkillBurst(p.pos.x, p.pos.y, p.pos.z, 0xfacc15, 16, 6.2, 0.36);
        }
        scene.remove(p.mesh);
        projectiles.splice(i, 1);
        continue;
      }

      p.prevPos.copy(p.pos);

      // 法杖光彈平滑追蹤最近目標
      if (p.homing && targets && targets.length > 0) {
        let nearest: THREE.Vector3 | null = null;
        let nearestDistSq = 16 * 16;
        for (let k = 0; k < targets.length; k++) {
          const tgt = targets[k];
          const dx = tgt.x - p.pos.x;
          const dz = tgt.z - p.pos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < nearestDistSq) {
            nearestDistSq = dSq;
            nearest = tgt;
          }
        }
        if (nearest) {
          const curYaw = Math.atan2(p.vx, p.vz);
          const desiredYaw = Math.atan2(nearest.x - p.pos.x, nearest.z - p.pos.z);
          const nextYaw = lerpAngle(curYaw, desiredYaw, Math.min(1, 5.4 * dt));
          p.vx = Math.sin(nextYaw) * p.speed;
          p.vz = Math.cos(nextYaw) * p.speed;
        }
      }

      p.pos.x += p.vx * dt;
      p.pos.y += p.vy * dt;
      p.pos.z += p.vz * dt;
      p.mesh.position.copy(p.pos);

      if (p.kind === 'magic_orb') {
        p.mesh.rotation.y += dt * 7.5;
        p.mesh.rotation.x += dt * 4.2;
      } else if (p.kind === 'crescent_wave') {
        const lifeRatio = p.life / p.maxLife;
        const scale = 1.0 + (1 - lifeRatio) * 0.35;
        p.mesh.scale.set(scale, 1, scale);
      }

      // 飛行尾跡粒子
      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = p.kind === 'starlight_arrow' ? 0.032 : 0.045;
        const trailCol =
          p.kind === 'magic_orb'
            ? 0xa855f7
            : p.kind === 'crescent_wave'
              ? 0x38bdf8
              : 0xfacc15;
        spawnSkillBurst(p.pos.x, p.pos.y, p.pos.z, trailCol, 1, 1.4, 0.16);
      }

      // 更新投射物碰撞框
      if (p.kind === 'crescent_wave') {
        const len = Math.hypot(p.vx, p.vz) || 1;
        const dirX = p.vx / len;
        const dirZ = p.vz / len;
        const rightX = dirZ;
        const rightZ = -dirX;
        const halfW = 1.4;
        p.hitbox.origin.copy(p.pos);
        p.hitbox.forward.set(dirX, 0, dirZ);
        p.hitbox.bladeBase.set(p.pos.x - rightX * halfW, p.pos.y, p.pos.z - rightZ * halfW);
        p.hitbox.bladeTip.set(p.pos.x + rightX * halfW, p.pos.y, p.pos.z + rightZ * halfW);
      } else if (p.kind !== 'signal_arrow') {
        p.hitbox.origin.copy(p.pos);
        p.hitbox.bladeBase.copy(p.prevPos);
        p.hitbox.bladeTip.copy(p.pos);
      }
    }

    // 2. 更新【星隕審判】垂直星光光柱
    for (let i = starfallZones.length - 1; i >= 0; i--) {
      const z = starfallZones[i];
      z.elapsed += dt;
      const t = Math.min(1, z.elapsed / z.duration);

      const pulseTimes = [0.05, 0.3, 0.56, 0.82];
      while (z.pulseIndex < pulseTimes.length && t >= pulseTimes[z.pulseIndex]) {
        z.pulseIndex += 1;
        emitRadialPulse(z.x, z.z, 3.45, 32, 0.7);
        spawnImpactRing(z.x, z.z, 0xc084fc, 0.55, 3.5, 0.28);
        spawnSkillBurst(z.x, 1.1, z.z, 0xe9d5ff, 10, 6.2, 0.34);
      }

      const fade = t < 0.12 ? t / 0.12 : Math.max(0, 1 - (t - 0.12) / 0.88);
      const pulse = 0.88 + Math.sin(z.elapsed * 22) * 0.12;
      z.mesh.rotation.y += dt * 2.6;
      z.mesh.scale.set(pulse, 1, pulse);
      z.pillarMat.opacity = 0.58 * fade;
      z.coreMat.opacity = 0.88 * fade;
      z.ringMat.opacity = 0.9 * fade;

      if (z.elapsed >= z.duration) {
        scene.remove(z.mesh);
        z.pillarMat.dispose();
        z.coreMat.dispose();
        z.ringMat.dispose();
        starfallZones.splice(i, 1);
      }
    }

    // 3. 更新【流星箭雨】圓形目標區域與 12 支從天而降的金色光箭
    for (let i = arrowRainZones.length - 1; i >= 0; i--) {
      const zone = arrowRainZones[i];
      zone.elapsed += dt;

      if (zone.elapsed >= zone.delay) {
        const rainElapsed = zone.elapsed - zone.delay;
        const interval = zone.duration / zone.totalArrows;
        while (
          zone.spawnedCount < zone.totalArrows &&
          rainElapsed >= zone.spawnedCount * interval
        ) {
          zone.spawnedCount += 1;
          const angle = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * (zone.radius * 0.88);
          const ax = zone.centerX + Math.cos(angle) * rad;
          const az = zone.centerZ + Math.sin(angle) * rad;

          const arrowMesh = buildArrowMesh();
          arrowMesh.position.set(ax, 10.5, az);
          arrowMesh.rotation.x = Math.PI * 0.5; // 箭尖垂直朝下
          arrowMesh.scale.setScalar(1.12);
          scene.add(arrowMesh);

          zone.arrows.push({
            mesh: arrowMesh,
            x: ax,
            y: 10.5,
            z: az,
            vy: -38.0,
          });
        }
      }

      for (let j = zone.arrows.length - 1; j >= 0; j--) {
        const a = zone.arrows[j];
        a.y += a.vy * dt;
        a.mesh.position.y = a.y;
        if (a.y <= 0.18) {
          scene.remove(a.mesh);
          zone.arrows.splice(j, 1);
          spawnSkillBurst(a.x, 0.28, a.z, 0xfacc15, 8, 5.2, 0.25);
          spawnImpactRing(a.x, a.z, 0xfef08a, 0.28, 1.85, 0.22);
          emitRadialPulse(a.x, a.z, 2.55, 15, 0.24);
          soundManager.playBowShoot(0.42);
        }
      }

      const totalLife = zone.delay + zone.duration + 0.35;
      const ringAlpha =
        zone.elapsed < zone.delay + zone.duration
          ? 0.85
          : Math.max(0, 1 - (zone.elapsed - (zone.delay + zone.duration)) / 0.35);
      zone.outerMat.opacity = ringAlpha * 0.86;
      zone.fillMat.opacity = ringAlpha * (0.14 + Math.sin(zone.elapsed * 14) * 0.04);

      if (zone.elapsed >= totalLife && zone.arrows.length === 0) {
        scene.remove(zone.ringGroup);
        zone.outerMat.dispose();
        zone.fillMat.dispose();
        arrowRainZones.splice(i, 1);
      }
    }

    // 4. 更新戰技粒子與地面衝擊環
    for (let i = skillParticles.length - 1; i >= 0; i--) {
      const sp = skillParticles[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        scene.remove(sp.mesh);
        sp.mesh.material.dispose();
        skillParticles.splice(i, 1);
        continue;
      }
      sp.vy -= 12 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(0.04, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      const r = sp.life / sp.maxLife;
      sp.mesh.scale.setScalar(r);
      sp.mesh.material.opacity = r;
    }

    for (let i = impactRings.length - 1; i >= 0; i--) {
      const ir = impactRings[i];
      ir.life -= dt;
      if (ir.life <= 0) {
        scene.remove(ir.mesh);
        ir.mesh.material.dispose();
        impactRings.splice(i, 1);
        continue;
      }
      const p = 1 - ir.life / ir.maxLife;
      ir.mesh.scale.setScalar(THREE.MathUtils.lerp(ir.startScale, ir.endScale, p));
      ir.mesh.material.opacity = (1 - p) * 0.86;
    }
  }

  function update(
    delta: number,
    moveInput: MoveInput,
    cameraYaw: number,
    targets?: readonly THREE.Vector3[]
  ): void {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    if (dt <= 0) return;
    state.elapsed += dt;
    const elapsed = state.elapsed;

    // 每幀清空上一幀的一次性戰技脈衝
    frameAoEPulses.length = 0;

    // 同步外部地形推擠後的座標
    state.x = root.position.x;
    state.z = root.position.z;

    if (state.dodgeCooldown > 0) {
      state.dodgeCooldown = Math.max(0, state.dodgeCooldown - dt);
    }
    if (state.skillCooldown > 0) {
      state.skillCooldown = Math.max(0, state.skillCooldown - dt);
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
    } else if (state.skillActive === 'phantom_flurry') {
      // 幻影亂舞：高速向前旋風突進，並可用搖桿微調方向
      if (input.lenSq > 0.02) {
        const targetYaw = Math.atan2(input.x, input.z);
        state.facingYaw = lerpAngle(state.facingYaw, targetYaw, 1 - Math.exp(-6 * dt));
      }
      const dashFwdX = Math.sin(state.facingYaw);
      const dashFwdZ = Math.cos(state.facingYaw);
      state.x += dashFwdX * 12.2 * dt;
      state.z += dashFwdZ * 12.2 * dt;
      speedRatio = 1.25;
    } else if (input.lenSq > 0.001) {
      const baseSpeed = currentWeapon === 'twinblades' ? 6.1 * 1.15 : 6.1;
      const atkSpeed =
        currentWeapon === 'starlight_bow'
          ? 5.1
          : currentWeapon === 'moon_staff'
            ? 3.8
            : currentWeapon === 'twinblades'
              ? 2.6
              : 1.8;
      const moveSpeed = state.attacking ? atkSpeed : state.skillActive ? 1.5 : baseSpeed;
      const norm = Math.sqrt(input.lenSq);
      const nx = input.x / norm;
      const nz = input.z / norm;
      state.x += nx * moveSpeed * input.mag * dt;
      state.z += nz * moveSpeed * input.mag * dt;

      const turnRate = state.attacking && currentWeapon !== 'starlight_bow' ? 5 : 15;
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

    if (speedRatio > 0.05 && state.grounded && !state.attacking && !state.skillActive) {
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
    // 五把武器姿態、普攻連擊與專屬戰技動畫
    // =========================================================================
    const isTwin = currentWeapon === 'twinblades';
    const isStaff = currentWeapon === 'moon_staff';
    const isScythe = currentWeapon === 'blood_scythe';
    const isBow = currentWeapon === 'starlight_bow';

    let useLeftGrip = currentWeapon === 'greatsword' || isScythe;
    let leftHandBlendRate = 26;
    let freeLeftTargetX = isTwin ? 0.42 : isBow ? 0.14 : 0.36;
    let freeLeftTargetY = isTwin ? 0.64 + breath * 0.018 : isBow ? 0.7 : 0.58;
    let freeLeftTargetZ = isTwin ? 0.28 : isBow ? 0.5 : 0.16;
    let targetLeftRotX = isTwin ? 0.48 + breath * 0.04 : isBow ? 0.02 : 0.15;
    let targetLeftRotY = isTwin ? 0.25 : isBow ? 0.58 : 0.12;
    let targetLeftRotZ = isTwin ? -0.42 : isBow ? 0.04 : -0.2;

    let targetPivotPosX = weaponPivotBasePos.x;
    let targetPivotPosY = weaponPivotBasePos.y;
    let targetPivotPosZ = weaponPivotBasePos.z;
    state.inHitWindow = false;
    let forceImmediateWaistSpin = false;
    let headYawCompensationRatio = 0.55;

    const idleWpX = isTwin
      ? 0.48 + breath * 0.04
      : isStaff
        ? 0.16 + breath * 0.03
        : isScythe
          ? 0.34 + breath * 0.03
          : isBow
            ? 0.25
            : 0.38 + breath * 0.035;
    const idleWpY = isTwin ? -0.25 : isStaff ? -0.1 : isScythe ? -0.35 : -0.22;
    const idleWpZ = isTwin ? 0.42 : isStaff ? 0.22 : isScythe ? 0.66 : 0.52;
    const idleTwinRPosX = -0.42;
    const idleTwinRPosY = 0.64;
    const idleTwinRPosZ = 0.28;

    let wpX = idleWpX;
    let wpY = idleWpY;
    let wpZ = idleWpZ;
    let swordTwistY = 0;

    if (state.skillActive) {
      const prevT = state.skillTimer / state.skillDuration;
      state.skillTimer += dt;
      const t = Math.min(1, state.skillTimer / state.skillDuration);

      if (state.skillActive === 'crescent_wave') {
        // 大劍【月牙天衝】
        useLeftGrip = t < 0.35 || t > 0.65;
        if (t < 0.28) {
          const e = easeInOutQuad(t / 0.28);
          wpX = THREE.MathUtils.lerp(idleWpX, -0.5, e);
          wpY = THREE.MathUtils.lerp(idleWpY, -0.4, e);
          wpZ = THREE.MathUtils.lerp(idleWpZ, 1.35, e);
          targetWaistYaw = THREE.MathUtils.lerp(0, -0.55, e);
          targetWaistLean = THREE.MathUtils.lerp(0, -0.18, e);
        } else {
          const e = easeOutExpo((t - 0.28) / 0.72);
          if (!state.skillReleased) {
            state.skillReleased = true;
            state.slashActive = true;
            state.slashFadeTimer = 0;
            slashVfx.visible = true;
            slashVfx.scale.set(1.25, 1, 1.25);
            slashVfx.rotation.y = -1.2;
            const spawnOrigin = _vec3A.set(
              state.x + fwdX * 1.1,
              0.88,
              state.z + fwdZ * 1.1
            );
            spawnCrescentWave(spawnOrigin, fwdX, fwdZ);
            state.earPitchVel -= 7.0;
          }
          wpX = THREE.MathUtils.lerp(-0.5, 0.35, e);
          wpY = THREE.MathUtils.lerp(-0.4, 2.55, e);
          wpZ = THREE.MathUtils.lerp(1.35, 1.0, e);
          targetWaistYaw = THREE.MathUtils.lerp(-0.55, 0.62, e);
          targetWaistLean = THREE.MathUtils.lerp(-0.18, 0.34, e);
        }
      } else if (state.skillActive === 'phantom_flurry') {
        // 雙刀【幻影亂舞】
        useLeftGrip = false;
        forceImmediateWaistSpin = true;
        headYawCompensationRatio = 0.15;
        targetWaistYaw = t * Math.PI * 7.0;
        targetWaistLean = 0.28;

        targetPivotPosX = -0.5;
        targetPivotPosY = 0.66;
        targetPivotPosZ = 0.16;
        wpX = 0.22;
        wpY = -0.15;
        wpZ = 1.48;

        freeLeftTargetX = 0.5;
        freeLeftTargetY = 0.66;
        freeLeftTargetZ = 0.16;
        targetLeftRotX = 0.22;
        targetLeftRotY = 0.15;
        targetLeftRotZ = -1.48;

        state.slashActive = true;
        state.slashFadeTimer = 0;
        slashVfx.visible = true;
        slashVfx2.visible = true;
        slashVfx.rotation.y = -t * Math.PI * 10;
        slashVfx2.rotation.y = t * Math.PI * 10;
        slashVfx.scale.set(0.96, 1, 0.96);
        slashVfx2.scale.set(0.96, 1, 0.96);

        const pulseStepTimes = [0.04, 0.2, 0.38, 0.56, 0.74];
        while (
          state.skillPulseIndex < pulseStepTimes.length &&
          t >= pulseStepTimes[state.skillPulseIndex]
        ) {
          state.skillPulseIndex += 1;
          emitRadialPulse(state.x, state.z, 2.6, 22, 0.55);
          spawnSkillBurst(state.x, 0.85, state.z, 0x2dd4bf, 8, 5.4, 0.25);
          soundManager.playTwinSlash((state.skillPulseIndex % 3) + 1);
        }
      } else if (state.skillActive === 'starfall_pillar') {
        // 法杖【星隕審判】
        useLeftGrip = false;
        targetPivotPosX = -0.3;
        targetPivotPosY = THREE.MathUtils.lerp(0.7, 1.05, Math.sin(t * Math.PI));
        targetPivotPosZ = 0.34;
        wpX = THREE.MathUtils.lerp(idleWpX, -0.38, Math.sin(t * Math.PI));
        wpY = 0.05;
        wpZ = 0.18;
        freeLeftTargetX = 0.36;
        freeLeftTargetY = 0.76;
        freeLeftTargetZ = 0.26;
        targetLeftRotX = -0.35;

        if (!state.skillReleased && t >= 0.32) {
          state.skillReleased = true;
          // 優先鎖定前方 8.5 單位內最近敵人，否則在前方 4.8 單位處落下星光光柱
          let pillarX = state.x + fwdX * 4.8;
          let pillarZ = state.z + fwdZ * 4.8;
          if (targets && targets.length > 0) {
            let bestDist = 9.0;
            for (let k = 0; k < targets.length; k++) {
              const tgt = targets[k];
              const dx = tgt.x - state.x;
              const dz = tgt.z - state.z;
              const d = Math.hypot(dx, dz);
              if (d < bestDist) {
                const dot = d > 0.01 ? (dx * fwdX + dz * fwdZ) / d : 1;
                if (dot > 0.2) {
                  bestDist = d;
                  pillarX = tgt.x;
                  pillarZ = tgt.z;
                }
              }
            }
          }
          const r = Math.hypot(pillarX, pillarZ);
          if (r > 18.5) {
            pillarX *= 18.5 / r;
            pillarZ *= 18.5 / r;
          }
          spawnStarfallZone(pillarX, pillarZ);
        }
      } else if (state.skillActive === 'crimson_harvest') {
        // 巨鐮【猩紅收割】360 度血色大旋風 + 每命中回血 12
        useLeftGrip = true;
        forceImmediateWaistSpin = true;
        headYawCompensationRatio = 0.18;
        const spin = easeOutExpo(Math.min(1, t / 0.84));
        targetWaistYaw = spin * Math.PI * 2;
        targetWaistLean = 0.24;

        targetPivotPosX = -0.4;
        targetPivotPosY = 0.7;
        targetPivotPosZ = 0.32;
        wpX = 1.48;
        wpY = -0.35;
        wpZ = 1.38;

        if (prevT < 0.14 && t >= 0.14) {
          state.slashActive = true;
          state.slashFadeTimer = 0;
          slashVfx.visible = true;
          slashVfx2.visible = true;
          spawnImpactRing(state.x, state.z, 0xf43f5e, 0.85, 4.5, 0.38);
          spawnSkillBurst(state.x, 0.85, state.z, 0xf43f5e, 22, 8.2, 0.42);
        }
        if (state.slashActive) {
          slashVfx.rotation.y = -spin * Math.PI * 2.2;
          slashVfx2.rotation.y = -spin * Math.PI * 2.2 + Math.PI;
          slashVfx.scale.set(1.75, 1, 1.75);
          slashVfx2.scale.set(1.55, 1, 1.55);
        }

        if (!state.skillReleased && t >= 0.14) {
          state.skillReleased = true;
          emitRadialPulse(
            state.x,
            state.z,
            4.35,
            78,
            1.35,
            (hitX, hitZ) => {
              if (state.hp > 0) {
                state.hp = Math.min(state.maxHp, state.hp + 12);
                spawnSkillBurst(state.x, 1.0, state.z, 0x34d399, 7, 3.6, 0.34);
                spawnSkillBurst(hitX, 0.9, hitZ, 0xf43f5e, 10, 4.8, 0.35);
                if (!state.crimsonHealTriggered) {
                  state.crimsonHealTriggered = true;
                  soundManager.playHeal();
                }
              }
            },
            3
          );
        }
      } else if (state.skillActive === 'arrow_rain') {
        // 弓箭【流星箭雨】朝天空射出信號箭，前方 5 單位半徑 3.8 降下 12 支金色箭雨
        useLeftGrip = false;
        targetWaistYaw = -0.45;
        headYawCompensationRatio = 0.85;
        freeLeftTargetX = 0.16;
        freeLeftTargetY = 0.88;
        freeLeftTargetZ = 0.38;
        targetLeftRotX = -1.12; // 舉弓朝天射出信號箭
        targetLeftRotY = 0.45;
        targetLeftRotZ = 0;

        targetPivotPosX = -0.12;
        targetPivotPosY = 0.68;
        targetPivotPosZ = 0.18;

        if (!state.skillReleased && t >= 0.24) {
          state.skillReleased = true;
          bodyPivot.updateMatrixWorld(true);
          bowMuzzleAnchor.getWorldPosition(_vec3A);
          spawnSignalArrow(_vec3A);

          let centerX = state.x + fwdX * 5.0;
          let centerZ = state.z + fwdZ * 5.0;
          const distCenter = Math.hypot(centerX, centerZ);
          if (distCenter > 18.2) {
            centerX *= 18.2 / distCenter;
            centerZ *= 18.2 / distCenter;
          }
          spawnArrowRainZone(centerX, centerZ);
        }
      }

      weaponPivot.position.set(targetPivotPosX, targetPivotPosY, targetPivotPosZ);
      weaponPivot.rotation.set(wpX, wpY, wpZ);
      swordGroup.rotation.set(0, swordTwistY, 0);

      if (t >= 1) {
        if (
          state.skillActive === 'phantom_flurry' ||
          state.skillActive === 'crimson_harvest'
        ) {
          state.waistYaw = 0;
        }
        state.skillActive = null;
      }
    } else if (state.attacking) {
      const prevT = state.attackTimer / state.attackDuration;
      state.attackTimer += dt;
      const t = Math.min(1, state.attackTimer / state.attackDuration);
      const step = state.comboStep;
      let slashProgress = 0;

      if (isTwin) {
        useLeftGrip = false;
        leftHandBlendRate = 32;

        if (step === 1) {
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
          if (t < 0.44) {
            const e = easeOutExpo(t / 0.44);
            freeLeftTargetX = THREE.MathUtils.lerp(0.46, -0.18, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.82, 0.56, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.26, 0.48, e);
            targetLeftRotX = THREE.MathUtils.lerp(-0.22, 1.25, e);
            targetLeftRotY = THREE.MathUtils.lerp(0.45, -1.85, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.92, -0.52, e);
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
      } else if (isStaff) {
        // 聖光月輪法杖：揮杖施放紫藍色追蹤魔法光彈
        useLeftGrip = false;
        const castSwing = Math.sin(Math.min(1, t / 0.65) * Math.PI);
        const dirSign = step === 2 ? -1 : 1;
        targetPivotPosX = -0.34 + castSwing * 0.08 * dirSign;
        targetPivotPosY = 0.72 + castSwing * 0.18;
        targetPivotPosZ = 0.34 + castSwing * 0.22;
        wpX = THREE.MathUtils.lerp(idleWpX, 0.95, castSwing);
        wpY = dirSign * castSwing * 0.42;
        wpZ = THREE.MathUtils.lerp(idleWpZ, 0.08, castSwing);
        targetWaistYaw = dirSign * castSwing * 0.28;
        targetWaistLean = castSwing * 0.14;

        if (!state.rangedFiredThisStep && t >= 0.26) {
          state.rangedFiredThisStep = true;
          bodyPivot.updateMatrixWorld(true);
          staffCastAnchor.getWorldPosition(_vec3A);
          _vec3A.y = 0.96;
          spawnMagicOrb(_vec3A, fwdX, fwdZ, step === 3 ? 38 : 28);
          spawnSkillBurst(_vec3A.x, _vec3A.y, _vec3A.z, 0xa855f7, 8, 4.2, 0.25);
        }
      } else if (isBow) {
        // 星辰獵月弓：側身左手舉弓、右手拉弦射出高速金色光箭
        useLeftGrip = false;
        targetWaistYaw = -0.58;
        headYawCompensationRatio = 0.92;
        freeLeftTargetX = 0.14;
        freeLeftTargetY = 0.72;
        freeLeftTargetZ = 0.52;
        targetLeftRotX = 0.02;
        targetLeftRotY = 0.58;
        targetLeftRotZ = 0.04;

        const pullBack = t < 0.24 ? easeInOutQuad(t / 0.24) : Math.max(0, 1 - (t - 0.24) / 0.3);
        targetPivotPosX = -0.14;
        targetPivotPosY = 0.72;
        targetPivotPosZ = THREE.MathUtils.lerp(0.32, 0.06, pullBack);
        wpX = 0.15;
        wpY = -0.3;
        wpZ = 0.45;

        if (!state.rangedFiredThisStep && t >= 0.24) {
          state.rangedFiredThisStep = true;
          bodyPivot.updateMatrixWorld(true);
          bowMuzzleAnchor.getWorldPosition(_vec3A);
          _vec3A.y = 0.92;
          spawnStarlightArrow(_vec3A, fwdX, fwdZ);
          spawnSkillBurst(_vec3A.x, _vec3A.y, _vec3A.z, 0xfacc15, 5, 3.6, 0.18);
        }
      } else if (isScythe) {
        // 血月巨鐮：超大範圍橫掃連擊
        if (step === 1) {
          if (t < 0.2) {
            const e = easeInOutQuad(t / 0.2);
            wpX = THREE.MathUtils.lerp(idleWpX, 0.18, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.52, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.48, e);
            targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, -0.46, e);
            targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.26, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.52, e);
            useLeftGrip = true;
          } else if (t < 0.48) {
            const e = easeOutExpo((t - 0.2) / 0.28);
            if (prevT < 0.2) {
              state.lungeVx = fwdX * 6.8;
              state.lungeVz = fwdZ * 6.8;
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
              state.earPitchVel -= 5.2;
            }
            wpX = 0.25;
            wpY = THREE.MathUtils.lerp(-0.52, 2.85, e);
            wpZ = THREE.MathUtils.lerp(1.48, 1.38, e);
            targetPivotPosX = THREE.MathUtils.lerp(-0.46, -0.2, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.26, 0.48, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.52, 0.64, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.3, e);
            useLeftGrip = false;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const k = (t - 0.48) / 0.52;
            const e = easeInOutQuad(k);
            wpX = THREE.MathUtils.lerp(0.25, idleWpX, e);
            wpY = THREE.MathUtils.lerp(2.85, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.38, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.64, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.3, 0, e);
            useLeftGrip = k > 0.35;
            if (t < 0.56) {
              state.inHitWindow = true;
              slashProgress = 1;
            }
          }
        } else if (step === 2) {
          if (t < 0.36) {
            const e = easeOutExpo(t / 0.36);
            wpX = THREE.MathUtils.lerp(0.32, -0.18, e);
            wpY = THREE.MathUtils.lerp(2.75, -0.45, e);
            wpZ = THREE.MathUtils.lerp(1.32, 1.24, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.58, -0.58, e);
            targetWaistLean = THREE.MathUtils.lerp(0.26, -0.05, e);
            useLeftGrip = false;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const k = (t - 0.36) / 0.64;
            const e = easeInOutQuad(k);
            wpX = THREE.MathUtils.lerp(-0.18, idleWpX, e);
            wpY = THREE.MathUtils.lerp(-0.45, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.24, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.58, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.05, 0, e);
            useLeftGrip = k > 0.32;
            if (t < 0.44) {
              state.inHitWindow = true;
              slashProgress = 1;
            }
          }
        } else {
          // 血月巨鐮第 3 擊：360 度大範圍迴旋橫掃
          const spinProgress = easeOutExpo(Math.min(1, t / 0.78));
          forceImmediateWaistSpin = true;
          headYawCompensationRatio = 0.18;
          targetWaistYaw = spinProgress * Math.PI * 2;
          targetWaistLean = t < 0.78 ? 0.25 : THREE.MathUtils.lerp(0.25, 0, (t - 0.78) / 0.22);
          wpX = 1.42;
          wpY = -0.35;
          wpZ = 1.38;
          useLeftGrip = true;
          if (t < 0.72) {
            state.inHitWindow = true;
            slashProgress = spinProgress;
          }
        }
      } else if (step === 1) {
        // 大劍第 1 擊：右至左橫掃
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
        // 大劍第 2 擊：左至右反手斜撩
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
        } else if (isScythe) {
          if (step === 1) {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.75, -0.25, slashProgress);
          } else if (step === 2) {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-0.25, -2.75, slashProgress);
          } else {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-Math.PI * 2, 0.2, slashProgress);
          }
          const scytheScale = step === 3 ? 1.55 + slashProgress * 0.2 : 1.25 + slashProgress * 0.28;
          slashVfx.scale.set(scytheScale, 1, scytheScale);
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

      const maxSteps = getMaxComboSteps(currentWeapon);
      const cancelPoint = isTwin
        ? step === 1
          ? 0.42
          : step === 2
            ? 0.4
            : step === 3
              ? 0.48
              : 1.0
        : isBow
          ? 0.72
          : step === 1
            ? 0.56
            : step === 2
              ? 0.52
              : 1.0;

      if (state.comboQueued && t >= cancelPoint && (isBow || step < maxSteps)) {
        startComboStep(isBow ? 1 : step + 1);
      } else if (t >= 1) {
        state.attacking = false;
        state.inHitWindow = false;
        state.comboResetTimer = isTwin ? 0.5 : 0.45;
        if ((isTwin && step === 4) || (isScythe && step === 3)) {
          state.waistYaw = 0;
        }
      }
    } else {
      // 待機／奔跑姿態
      const walkBob = Math.sin(state.walkPhase) * speedRatio * 0.03;
      const targetBaseX = isTwin
        ? idleTwinRPosX
        : isBow
          ? -0.12
          : weaponPivotBasePos.x;
      const targetBaseY = isTwin ? idleTwinRPosY : isBow ? 0.68 : weaponPivotBasePos.y;
      const targetBaseZ = isTwin ? idleTwinRPosZ : isBow ? 0.3 : weaponPivotBasePos.z;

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
      } else if (isBow) {
        useLeftGrip = false;
        leftHandBlendRate = 24;
        targetWaistYaw = -0.52;
        headYawCompensationRatio = 0.92;
        freeLeftTargetX = 0.14;
        freeLeftTargetY = 0.7 + breath * 0.016 - walkBob;
        freeLeftTargetZ = 0.5;
        targetLeftRotX = 0.04 + breath * 0.02;
        targetLeftRotY = 0.52;
        targetLeftRotZ = 0.05;
      } else if (isStaff) {
        useLeftGrip = false;
        leftHandBlendRate = 20;
        freeLeftTargetX = 0.36;
        freeLeftTargetY = 0.58 + breath * 0.016 - walkBob;
        freeLeftTargetZ = 0.2;
        targetLeftRotX = 0.2;
        targetLeftRotY = 0.15;
        targetLeftRotZ = -0.22;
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
    headPivot.rotation.y = -state.waistYaw * headYawCompensationRatio;

    // 同步右手臂至 weaponPivot 內的 rightHand(0,0,0)
    alignLimbCylinder(rightArmMesh, rightShoulderLocal, weaponPivot.position);

    // 更新左手位置與旋轉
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
    if (!isTwin && !isBow && _vec3B.z < 0.36 && leftHand.position.z > 0.2) {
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
    updateProjectilesAndZones(dt, targets);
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
      hitboxCache.isRadial = state.comboStep === 4;
      hitboxCache.knockbackScale = 0.85;
      hitboxCache.onHit = undefined;
      hitboxCache.origin.set(state.x, state.y, state.z);
      const hitboxYaw =
        state.comboStep === 4 ? state.facingYaw + state.waistYaw : state.facingYaw;
      hitboxCache.forward.set(Math.sin(hitboxYaw), 0, Math.cos(hitboxYaw));
      return hitboxCache;
    }

    if (currentWeapon === 'blood_scythe') {
      scytheBaseAnchor.getWorldPosition(hitboxCache.bladeBase);
      scytheTipAnchor.getWorldPosition(hitboxCache.bladeTip);

      hitboxCache.active = state.attacking && state.inHitWindow;
      hitboxCache.comboStep = state.comboStep;
      hitboxCache.attackId = state.attackId;
      hitboxCache.damage = state.comboStep === 3 ? 48 : state.comboStep === 2 ? 38 : 34;
      hitboxCache.reach = state.comboStep === 3 ? 3.95 : 3.65;
      hitboxCache.radius = 0.78;
      hitboxCache.isRadial = state.comboStep === 3;
      hitboxCache.knockbackScale = 1.15;
      hitboxCache.onHit = undefined;
      hitboxCache.origin.set(state.x, state.y, state.z);
      hitboxCache.forward.set(Math.sin(state.facingYaw), 0, Math.cos(state.facingYaw));
      return hitboxCache;
    }

    if (currentWeapon === 'moon_staff' || currentWeapon === 'starlight_bow') {
      hitboxCache.active = false;
      hitboxCache.comboStep = state.comboStep;
      hitboxCache.attackId = state.attackId;
      hitboxCache.damage = 0;
      hitboxCache.reach = 0;
      hitboxCache.radius = 0;
      hitboxCache.isRadial = false;
      hitboxCache.onHit = undefined;
      hitboxCache.origin.set(state.x, state.y, state.z);
      hitboxCache.forward.set(Math.sin(state.facingYaw), 0, Math.cos(state.facingYaw));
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
    hitboxCache.isRadial = false;
    hitboxCache.knockbackScale = state.comboStep === 3 ? 1.3 : 1.0;
    hitboxCache.onHit = undefined;
    hitboxCache.origin.set(state.x, state.y, state.z);
    hitboxCache.forward.set(Math.sin(state.facingYaw), 0, Math.cos(state.facingYaw));
    return hitboxCache;
  }

  function getActiveHitboxes(): SwordHitbox[] {
    activeHitboxes.length = 0;
    const melee = getSwordHitbox();
    if (melee.active) {
      activeHitboxes.push(melee);
    }
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (!p.consumed && p.hitbox.active) {
        activeHitboxes.push(p.hitbox);
      }
    }
    for (let i = 0; i < frameAoEPulses.length; i++) {
      if (frameAoEPulses[i].active) {
        activeHitboxes.push(frameAoEPulses[i]);
      }
    }
    return activeHitboxes;
  }

  function dispose(): void {
    for (let i = 0; i < projectiles.length; i++) {
      scene.remove(projectiles[i].mesh);
    }
    projectiles.length = 0;

    for (let i = 0; i < starfallZones.length; i++) {
      const z = starfallZones[i];
      scene.remove(z.mesh);
      z.pillarMat.dispose();
      z.coreMat.dispose();
      z.ringMat.dispose();
    }
    starfallZones.length = 0;

    for (let i = 0; i < arrowRainZones.length; i++) {
      const z = arrowRainZones[i];
      for (let j = 0; j < z.arrows.length; j++) {
        scene.remove(z.arrows[j].mesh);
      }
      scene.remove(z.ringGroup);
      z.outerMat.dispose();
      z.fillMat.dispose();
    }
    arrowRainZones.length = 0;

    for (let i = 0; i < skillParticles.length; i++) {
      scene.remove(skillParticles[i].mesh);
      skillParticles[i].mesh.material.dispose();
    }
    skillParticles.length = 0;

    for (let i = 0; i < impactRings.length; i++) {
      scene.remove(impactRings[i].mesh);
      impactRings[i].mesh.material.dispose();
    }
    impactRings.length = 0;

    Object.values(sharedGeos).forEach((g) => g.dispose());
    Object.values(sharedMats).forEach((m) => m.dispose());
    disposeRabbitModel();
  }

  return {
    mesh: root,
    triggerAttack,
    triggerSkill,
    triggerDodge,
    triggerJump,
    setWeapon,
    getCurrentWeapon,
    setSkin: (skinId: SkinId) => applySkin(skinId),
    takeDamage,
    usePotion,
    getHealthState,
    update,
    getSwordHitbox,
    getActiveHitboxes,
    isInvulnerable: () => state.invulnTimer > 0 || state.hurtInvulnTimer > 0,
    getDodgeCooldownRatio: () => state.dodgeCooldown / state.dodgeMaxCooldown,
    getSkillCooldownRatio: () =>
      state.skillMaxCooldown > 0 ? state.skillCooldown / state.skillMaxCooldown : 0,
    dispose,
  };
}
