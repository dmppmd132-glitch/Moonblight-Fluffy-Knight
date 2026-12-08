import * as THREE from 'three';
import {
  alignLimbCylinder,
  buildRabbitModel,
  type SkinId,
  type WeaponType,
} from './rabbitModel';
import type { WeaponId } from './weapons';
import {
  getEffectiveWeaponBonuses,
  getSpiritSkillConfig,
  type SpiritCosmeticId,
  type SpiritSkillId,
  type SpiritSkillParams,
  type WeaponAwakeningEffect,
} from './forgeAndSpirits';
import { resolveTrailColors, type CloakId } from './skinConfigs';
import { soundManager } from './sound';
import { createSpiritCompanions } from './spirits';

export type { CloakId, SkinId, WeaponType, WeaponId };

export interface MoveInput {
  /** 水平輸入 (-1 = 左, +1 = 右) */
  x: number;
  /** 垂直輸入 (-1 = 搖桿向上/前進, +1 = 搖桿向下/後退) */
  y: number;
}

export interface SwordHitbox {
  /** 目前是否處於有效判定幀 */
  active: boolean;
  /** 當前連擊段數或派生階段 */
  comboStep: number;
  /** 每次攻擊或飛行道具的唯一遞增識別碼（防止同一擊重複扣血） */
  attackId: number;
  /** 當前攻擊對應的傷害值 */
  damage: number;
  /** 攻擊判定中心世界座標 */
  origin: THREE.Vector3;
  /** 攻擊方向單位向量（XZ 平面） */
  forward: THREE.Vector3;
  /** 碰撞線段起點（近戰劍根 / 投射物上一幀座標 / 寬幅劍氣或光束起點） */
  bladeBase: THREE.Vector3;
  /** 碰撞線段終點（近戰劍尖 / 投射物當前座標 / 寬幅劍氣或光束終點） */
  bladeTip: THREE.Vector3;
  /** 圓弧／圓形覆蓋半徑（0 代表僅使用 bladeBase-bladeTip 線段判定） */
  reach: number;
  /** 線段碰撞半徑 */
  radius: number;
  /** 是否為 360 度全向範圍判定（跳過前方扇形夾角篩選） */
  isRadial?: boolean;
  /** 擊退力道倍率（負值代表將敵人向 origin 拉近） */
  knockbackScale?: number;
  /** 命中敵人後附加的減速持續時間（秒） */
  slowDuration?: number;
  /** 攻擊削韌／破防值（用於擊破精英怪小隊長黃色霸體條） */
  poiseDamage?: number;
  /** 對持盾正面格擋與精英怪韌性條的額外破防倍率（太刀專屬高破防） */
  shieldBreakMult?: number;
  /** 是否為重擊終結技或無雙大招（命中時觸發微頓幀） */
  isHeavyOrUlt?: boolean;
  /** 本次攻擊是否為暴擊（強化跳字、頓幀與震動） */
  isCrit?: boolean;
  /** 是否屬於無雙大招傷害判定 */
  isUlt?: boolean;
  /** 是否為無雙大招終結一擊（觸發強震動與高頓幀） */
  isUltFinale?: boolean;
  /** 是否為月光共鳴波動（可用於點亮浮空遺蹟共鳴水晶塔） */
  isResonanceWave?: boolean;
  /** 命中敵人或 Boss 時觸發的回調（用於單體飛行道具消耗或吸血回復） */
  onHit?: (hitX: number, hitZ: number) => void;
  /** 額外整合的飛行道具與範圍特效判定框（供單一 getSwordHitbox 呼叫者同步取得） */
  extraHitboxes?: readonly SwordHitbox[];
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
  /** 觸發弱攻（支援 1 ~ 4 段與輸入緩衝） */
  triggerLightAttack: () => boolean;
  /** 觸發強攻派生 C1 ~ C5（支援大劍連鎖重擊、交替派生與輸入緩衝） */
  triggerHeavyAttack: () => boolean;
  /** 通知角色是否正在長按強攻鍵（用於法杖 C4 月光極光射線延長至 1.5 秒） */
  setHeavyHeld: (held: boolean) => void;
  /** 取得當前施放的無雙連段招式名稱 */
  getCurrentComboLabel: () => string;
  /** 向下相容別名：對應 triggerLightAttack */
  triggerAttack: () => boolean;
  /** 向下相容別名：對應 triggerHeavyAttack */
  triggerSkill: () => boolean;
  /** 觸發向移動方向（或面向方向）快速閃避衝刺 */
  triggerDodge: () => boolean;
  /** 觸發完美閃避（極限閃避反擊）：閃現月光殘影並朝目標揮出高削韌月光反擊劍氣 */
  triggerPerfectDodge: (threatPos?: THREE.Vector3 | null) => boolean;
  /** 觸發跳躍 */
  triggerJump: () => boolean;
  /** 出征前設定裝備武器（並重置動作狀態） */
  setWeapon: (weapon: WeaponId, weaponLevel?: number) => void;
  /** 取得目前裝備的武器 ID */
  getCurrentWeapon: () => WeaponId;
  /** 即時切換角色外觀造型（月光騎士／暗影黑兔等） */
  setSkin: (skinId: SkinId) => void;
  /** 即時切換短版肩披風款式與對應尾跡色系 */
  setCloak: (cloakId: CloakId) => void;
  /** 套用月光鍛造台強化後的最大生命值（並補滿當前生命）、武器傷害倍率與覺醒等級 */
  applyUpgrades: (upgradedMaxHp: number, damageMultiplier: number, weaponLevel?: number) => void;
  /** 設定《凱娜》隨行星靈的外觀頭飾／光暈與輔助技能（二選一） */
  setSpiritLoadout: (cosmeticId: SpiritCosmeticId, skillId: SpiritSkillId) => void;
  /** 查詢當前武器已覺醒詞條彙整數值（供主迴圈計算擊殺／命中無雙回能） */
  getWeaponAwakeningBonuses: () => Readonly<Required<WeaponAwakeningEffect>>;
  /** 查詢當前啟用星靈輔助技能的量化參數（碎片磁吸半徑／晶石倍率等） */
  getSpiritSkillParams: () => Readonly<SpiritSkillParams>;
  /** 受到傷害並觸發無敵保護與擊退 */
  takeDamage: (amount: number, attackerPos?: THREE.Vector3, knockbackSpeed?: number) => boolean;
  /** 使用月光治療藥水恢復 35% 最大生命並進入 5 秒冷卻 */
  usePotion: () => boolean;
  /** 直接補充指定數量藥水（上限 3 瓶，用於擊敗精英怪獎勵），回傳實際補充瓶數 */
  refillPotion: (amount?: number) => number;
  /** 賦予短暫霸體／無敵保護（供無雙大招等技能呼叫） */
  grantSuperArmor: (duration: number) => void;
  /** 施放當前裝備武器的專屬無雙大招奧義（含 1.2 秒無敵霸體與專屬 3D 爆發判定） */
  triggerUltimate: (targets?: readonly THREE.Vector3[]) => void;
  /** 同步角色是否站立於戰場「地面月光共鳴陣」內（賦予弱攻月光劍氣波加成） */
  setMoonlightResonance: (active: boolean) => void;
  /** 啟動／延長浮空遺蹟共鳴晶塔賦予的「祈月會心＋無雙充能」增益（秒） */
  setSkyResonanceBuff: (duration: number) => void;
  /** 取得浮空遺蹟共鳴增益剩餘秒數 */
  getSkyBuffRemaining: () => number;
  /** 判斷角色目前是否踩在地面上（供深淵裂隙空中滑翔碰撞切換使用） */
  isGrounded: () => boolean;
  /** 墜落星海裂隙時將角色安全拉回最近的安全石台座標並附加短暫無敵保護 */
  rescueToPosition: (x: number, y: number, z: number) => void;
  /** 精確重置角色座標與面朝角度（供《月蝕無盡試煉》直接於競技場開戰使用） */
  setPosition: (x: number, y: number, z: number, facingYaw?: number) => void;
  /** 通知隨行星靈玩家剛命中敵人或 Boss，觸發星靈輪流突進協戰 */
  notifyCombatHit: (targetPos?: THREE.Vector3 | null) => void;
  /** 直接恢復指定生命值（不消耗藥水，用於據點壓制獎勵） */
  heal: (amount: number) => number;
  /** 取得當前生命值、藥水數量與死亡狀態 */
  getHealthState: () => PlayerHealthState;
  /** 每幀更新移動、物理、五把武器連段狀態機、鎖定朝向、遠程瞄準與地面高度貼合 */
  update: (
    delta: number,
    moveInput: MoveInput,
    cameraYaw: number,
    lockedTargetPos?: THREE.Vector3 | readonly THREE.Vector3[] | null,
    groundY?: number | readonly THREE.Vector3[],
    targets?: readonly THREE.Vector3[]
  ) => void;
  /** 取得目前近戰主判定框（亦於 extraHitboxes 附帶遠程與範圍判定） */
  getSwordHitbox: () => SwordHitbox;
  /** 取得統一整合的判定陣列（含近戰、光彈、光箭、劍氣波、光柱、黑洞與箭雨） */
  getActiveHitboxes: () => SwordHitbox[];
  /** 目前是否處於閃避、連段無敵幀或受傷後無敵時間 */
  isInvulnerable: () => boolean;
  /** 取得閃避冷卻進度 (0 = 就緒, 1 = 剛進入冷卻) */
  getDodgeCooldownRatio: () => number;
  /** 取得藥水冷卻進度 (0 = 就緒, 1 = 剛進入冷卻) */
  getPotionCooldownRatio: () => number;
  /** 無雙連段系統無技能冷卻，固定回傳 0（保留舊 HUD 介面相容性） */
  getSkillCooldownRatio: () => number;
  /** 釋放幾何體與材質資源 */
  dispose: () => void;
}

type HeavyKind =
  | 'gs_c1'
  | 'gs_c2'
  | 'gs_c3'
  | 'gs_c4'
  | 'gs_c5'
  | 'tb_c1'
  | 'tb_c2'
  | 'tb_c3'
  | 'tb_c4'
  | 'tb_c5'
  | 'ms_c1'
  | 'ms_c2'
  | 'ms_c3'
  | 'ms_c4'
  | 'ms_c5'
  | 'bs_c1'
  | 'bs_c2'
  | 'bs_c3'
  | 'bs_c4'
  | 'bs_alt_cross'
  | 'bs_c5'
  | 'sb_c1'
  | 'sb_c2'
  | 'sb_c3'
  | 'sb_c4'
  | 'sb_c5'
  | 'kt_c1'
  | 'kt_c2'
  | 'kt_c3'
  | 'kt_c4'
  | 'kt_c5';

interface ActiveProjectile {
  kind:
    | 'magic_orb'
    | 'starlight_arrow'
    | 'piercing_arrow'
    | 'crescent_wave'
    | 'twin_wave'
    | 'signal_arrow';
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
  trailColor: number;
  hitbox: SwordHitbox;
}

interface StarfallZone {
  mesh: THREE.Group;
  pillarMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  x: number;
  groundY: number;
  z: number;
  elapsed: number;
  duration: number;
  pulseIndex: number;
  bonusDamage: number;
}

interface BlackHoleZone {
  mesh: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  diskMat: THREE.MeshBasicMaterial;
  outerRingMat: THREE.MeshBasicMaterial;
  x: number;
  groundY: number;
  z: number;
  elapsed: number;
  pullDuration: number;
  pullTickTimer: number;
  detonated: boolean;
  bonusDamage: number;
}

interface BeamZone {
  kind: 'aurora_beam' | 'orbital_cannon';
  mesh: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  origin: THREE.Vector3;
  dirX: number;
  dirZ: number;
  length: number;
  radius: number;
  elapsed: number;
  duration: number;
  tickTimer: number;
  damagePerTick: number;
  hitbox: SwordHitbox;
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
  groundY: number;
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
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface ImpactRing {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface UltMeteorZone {
  group: THREE.Group;
  swordGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  pillarMesh: THREE.Mesh;
  pillarMat: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  tx: number;
  groundY: number;
  tz: number;
  elapsed: number;
  slamTime: number;
  duration: number;
  impactDone: boolean;
}

interface UltSlashArc {
  active: boolean;
  mesh: THREE.Mesh<THREE.ExtrudeGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
}

interface UltAfterimage {
  active: boolean;
  mesh: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface UltCoronaZone {
  group: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  ringMat1: THREE.MeshBasicMaterial;
  ringMat2: THREE.MeshBasicMaterial;
  ringMesh1: THREE.Mesh;
  ringMesh2: THREE.Mesh;
  orbNodes: THREE.Group[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  x: number;
  groundY: number;
  z: number;
  elapsed: number;
  duration: number;
  secondBurstDone: boolean;
}

interface UltScytheZone {
  group: THREE.Group;
  ring1: THREE.Mesh;
  ring2: THREE.Mesh;
  groundRing: THREE.Mesh;
  mat1: THREE.MeshBasicMaterial;
  mat2: THREE.MeshBasicMaterial;
  groundMat: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  elapsed: number;
  duration: number;
}

interface UltStarlightArrowRainZone {
  ringGroup: THREE.Group;
  outerMat: THREE.MeshBasicMaterial;
  fillMat: THREE.MeshBasicMaterial;
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  centerX: number;
  groundY: number;
  centerZ: number;
  radius: number;
  elapsed: number;
  duration: number;
  spawnedCount: number;
  totalArrows: number;
  pulseIndex: number;
  arrows: Array<{
    mesh: THREE.Group;
    x: number;
    y: number;
    z: number;
    vy: number;
  }>;
}

interface UltKatanaSlash {
  active: boolean;
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  coreMesh: THREE.Mesh;
  outerMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScaleX: number;
  endScaleX: number;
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

function wrapAngleDiff(from: number, to: number): number {
  const twoPi = Math.PI * 2;
  let diff = (to - from + Math.PI) % twoPi;
  if (diff < 0) diff += twoPi;
  return diff - Math.PI;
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
 * - 《真·三國無雙》弱攻 (L1~L4) × 強攻派生 (C1~C5) 與 45% 輸入緩衝連段狀態機
 * - 五把武器獨立戰鬥節奏：大劍連鎖追擊、雙刀極速多段、法杖積球蓄力射線黑洞、
 *   血月巨鐮輕重交替死神舞步吸血、星辰獵月弓全速走射與騰空後空翻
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
    katanaLowerGripAnchor,
    katanaBaseAnchor,
    katanaTipAnchor,
    contactShadow,
    slashPivot,
    slashVfx,
    slashCoreVfx,
    defaultSlashGeo,
    defaultSlashCoreGeo,
    katanaSlashGeo,
    katanaSlashCoreGeo,
    slashMat,
    slashCoreMat,
    slamRing,
    slamRingMat,
    setWeaponVisual,
    applySkin,
    applyCloak,
    updateVisuals,
    dispose: disposeRabbitModel,
  } = buildRabbitModel(scene);

  // 第二道交錯劍氣（雙刀十字斬、血月圓舞旋風、幽影十字血刃與太刀燕返共用）
  const slashPivot2 = new THREE.Group();
  slashPivot2.position.copy(slashPivot.position);
  root.add(slashPivot2);

  const slashVfx2 = new THREE.Mesh(slashVfx.geometry, slashMat);
  slashVfx2.visible = false;
  slashPivot2.add(slashVfx2);

  let slashCoreVfx2: THREE.Mesh | null = null;
  if (slashVfx.children.length > 0 && slashVfx.children[0] instanceof THREE.Mesh) {
    slashCoreVfx2 = new THREE.Mesh(slashVfx.children[0].geometry, slashCoreMat);
    slashVfx2.add(slashCoreVfx2);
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

  // 法杖、血月巨鐮、獵月弓發射與判定錨點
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
  // 飛行道具、法杖漂浮月光法球、光束與黑洞共用幾何資源
  // =========================================================================
  const sharedGeos = {
    orbCore: new THREE.SphereGeometry(0.18, 12, 10),
    orbRing: new THREE.TorusGeometry(0.28, 0.032, 6, 20),
    floatOrbCore: new THREE.SphereGeometry(0.11, 10, 8),
    floatOrbHalo: new THREE.TorusGeometry(0.17, 0.022, 6, 16),
    arrowShaft: new THREE.CylinderGeometry(0.022, 0.022, 0.92, 8),
    arrowTip: new THREE.ConeGeometry(0.072, 0.24, 6),
    arrowFin: new THREE.BoxGeometry(0.14, 0.014, 0.18),
    crescentWave: createCrescentWaveGeometry(0.95, 1.85),
    crescentCore: createCrescentWaveGeometry(1.18, 1.72),
    pillarOuter: new THREE.CylinderGeometry(2.35, 2.75, 13.5, 24, 1, true),
    pillarCore: new THREE.CylinderGeometry(0.95, 1.2, 13.5, 16),
    pillarRing: new THREE.RingGeometry(2.85, 3.38, 36),
    beamOuter: new THREE.CylinderGeometry(0.55, 0.55, 1, 16, 1, true),
    beamCore: new THREE.CylinderGeometry(0.22, 0.22, 1, 12),
    blackHoleCore: new THREE.SphereGeometry(0.72, 18, 14),
    blackHoleDisk: new THREE.RingGeometry(0.9, 3.35, 36),
    blackHoleOuter: new THREE.RingGeometry(3.4, 3.75, 42),
    rainRing: new THREE.RingGeometry(3.75, 4.02, 42),
    rainFill: new THREE.CircleGeometry(3.96, 42),
    spark: new THREE.OctahedronGeometry(0.085, 0),
    impactRing: new THREE.RingGeometry(0.42, 0.75, 28),
    phantomHead: new THREE.SphereGeometry(0.24, 10, 8),
    phantomBody: new THREE.CylinderGeometry(0.18, 0.24, 0.52, 10),
    ultArrowBeamShaft: new THREE.CylinderGeometry(0.045, 0.045, 2.2, 8),
    katanaFlashOuter: new THREE.BoxGeometry(0.11, 0.045, 1),
    katanaFlashCore: new THREE.BoxGeometry(0.04, 0.068, 1),
    glideRibbon: new THREE.PlaneGeometry(0.11, 0.72),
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
    twinWaveOuter: new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    twinWaveCore: new THREE.MeshBasicMaterial({
      color: 0xccfbf1,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    crimsonWaveOuter: new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    crimsonWaveCore: new THREE.MeshBasicMaterial({
      color: 0xffe4e6,
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    glideRibbonOuter: new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    glideRibbonAccent: new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  };

  // 滑翔肩披風雙側氣流光帶（僅於空中滑翔顯示，固定於肩高上方不觸地穿模）
  const glideRibbonGroup = new THREE.Group();
  glideRibbonGroup.visible = false;
  bodyPivot.add(glideRibbonGroup);
  const glideRibbons: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const ribbon = new THREE.Mesh(
      sharedGeos.glideRibbon,
      side < 0 ? sharedMats.glideRibbonOuter : sharedMats.glideRibbonAccent
    );
    ribbon.position.set(side * 0.21, 0.54, -0.56);
    ribbon.rotation.set(Math.PI * 0.44, side * 0.14, 0);
    glideRibbonGroup.add(ribbon);
    glideRibbons.push(ribbon);
  }

  // 法杖周身 4 顆漂浮「月光法球」展示群組
  const floatingOrbGroup = new THREE.Group();
  floatingOrbGroup.position.set(0, 1.02, 0);
  root.add(floatingOrbGroup);
  const floatingOrbNodes: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const node = new THREE.Group();
    const core = new THREE.Mesh(sharedGeos.floatOrbCore, sharedMats.orbCore);
    const halo = new THREE.Mesh(sharedGeos.floatOrbHalo, sharedMats.orbRing);
    halo.rotation.x = Math.PI * 0.35;
    node.add(core);
    node.add(halo);
    node.visible = false;
    floatingOrbGroup.add(node);
    floatingOrbNodes.push(node);
  }

  let currentWeapon: WeaponId = 'greatsword';
  let nextAttackId = 1;

  const SKILL_PARTICLE_POOL_SIZE = 64;
  const IMPACT_RING_POOL_SIZE = 16;

  const projectiles: ActiveProjectile[] = [];
  const starfallZones: StarfallZone[] = [];
  const blackHoleZones: BlackHoleZone[] = [];
  const beamZones: BeamZone[] = [];
  const arrowRainZones: ArrowRainZone[] = [];
  const skillParticles: SkillParticle[] = [];
  for (let i = 0; i < SKILL_PARTICLE_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sharedGeos.spark, mat);
    mesh.visible = false;
    scene.add(mesh);
    skillParticles.push({
      mesh,
      active: false,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.3,
    });
  }
  let skillParticlePoolCursor = 0;

  const impactRings: ImpactRing[] = [];
  for (let i = 0; i < IMPACT_RING_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(sharedGeos.impactRing, mat);
    mesh.rotation.x = -Math.PI * 0.5;
    mesh.visible = false;
    scene.add(mesh);
    impactRings.push({
      mesh,
      active: false,
      life: 0,
      maxLife: 0.3,
      startScale: 1,
      endScale: 2,
    });
  }
  let impactRingPoolCursor = 0;
  const ultMeteorZones: UltMeteorZone[] = [];
  const ULT_SLASH_ARC_POOL_SIZE = 14;
  const ultSlashArcs: UltSlashArc[] = [];
  for (let i = 0; i < ULT_SLASH_ARC_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(sharedGeos.crescentWave, mat);
    mesh.visible = false;
    scene.add(mesh);
    ultSlashArcs.push({
      active: false,
      mesh,
      life: 0,
      maxLife: 0.24,
      startScale: 1.35,
      endScale: 2.65,
    });
  }
  let ultSlashArcPoolCursor = 0;

  const ULT_AFTERIMAGE_POOL_SIZE = 12;
  const ultAfterimages: UltAfterimage[] = [];
  for (let i = 0; i < ULT_AFTERIMAGE_POOL_SIZE; i++) {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const body = new THREE.Mesh(sharedGeos.phantomBody, mat);
    body.position.y = 0.48;
    const head = new THREE.Mesh(sharedGeos.phantomHead, mat);
    head.position.y = 0.94;
    group.add(body);
    group.add(head);
    group.visible = false;
    scene.add(group);
    ultAfterimages.push({
      active: false,
      mesh: group,
      mat,
      life: 0,
      maxLife: 0.34,
    });
  }
  let ultAfterimagePoolCursor = 0;

  const ultCoronaZones: UltCoronaZone[] = [];
  const ultScytheZones: UltScytheZone[] = [];
  const ultStarlightRainZones: UltStarlightArrowRainZone[] = [];
  const arrowMeshPool: THREE.Group[] = [];
  const KATANA_FLASH_POOL_SIZE = 24;
  const ultKatanaSlashes: UltKatanaSlash[] = [];
  for (let i = 0; i < KATANA_FLASH_POOL_SIZE; i++) {
    const group = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffe4e6,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerMesh = new THREE.Mesh(sharedGeos.katanaFlashOuter, outerMat);
    const coreMesh = new THREE.Mesh(sharedGeos.katanaFlashCore, coreMat);
    group.add(outerMesh);
    group.add(coreMesh);
    group.visible = false;
    scene.add(group);
    ultKatanaSlashes.push({
      active: false,
      group,
      outerMesh,
      coreMesh,
      outerMat,
      coreMat,
      life: 0,
      maxLife: 0.34,
      startScaleX: 1.6,
      endScaleX: 0.14,
    });
  }
  let ultKatanaSlashPoolCursor = 0;
  const ultKatanaTargets: THREE.Vector3[] = [];
  const frameAoEPulses: SwordHitbox[] = [];
  const extraHitboxesCache: SwordHitbox[] = [];
  const activeHitboxes: SwordHitbox[] = [];

  // =========================================================================
  // 角色移動、物理與《真·三國無雙》弱攻／強攻輸入緩衝連段狀態機
  // =========================================================================
  const state = {
    x: 0,
    y: 0,
    z: 70,
    currentGroundY: 0,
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
    bodyBackflipAngle: 0,

    // 長耳二階彈簧慣性
    prevVelX: 0,
    prevVelZ: 0,
    earPitch: -0.08,
    earPitchVel: 0,
    earRoll: 0,
    earRollVel: 0,

    // 無雙連段狀態機 & 輸入緩衝
    actionMode: 'idle' as 'idle' | 'light' | 'heavy',
    lightStep: 0,
    heavyKind: 'gs_c1' as HeavyKind,
    heavyChainStep: 1,
    queuedInput: null as 'light' | 'heavy' | null,
    heavyHeld: false,
    comboResetTimer: 0,
    comboLabel: '',
    comboLabelTimer: 0,

    attackTimer: 0,
    attackDuration: 0.44,
    attackId: 0,
    inHitWindow: false,
    currentDamage: 34,
    currentReach: 2.6,
    currentRadius: 0.55,
    currentIsRadial: false,
    currentKnockbackScale: 1.0,
    currentPoiseDamage: 24,
    currentIsCrit: false,
    currentOnHit: undefined as ((hitX: number, hitZ: number) => void) | undefined,

    stepBurstIndex: 0,
    stepEventFired: false,
    slamImpactDone: false,
    crimsonHealNotified: false,

    // 武器專屬資源
    moonOrbs: 0,
    scytheAltCount: 0,
    lastActionWasHeavy: false,
    beamZoneRef: null as BeamZone | null,

    // 魂系目標鎖定 & 軟鎖定輔助狀態（零 GC 重用向量）
    hasLockedTarget: false,
    lockedTarget: new THREE.Vector3(),
    hasSoftLockTarget: false,
    softLockTarget: new THREE.Vector3(),
    lastCameraYaw: 0,

    // 劍氣殘影與重劈衝擊環
    slashActive: false,
    slashFadeTimer: 0,
    slashFadeDuration: 0.16,
    slamRingTimer: 0,

    // 閃避與無敵幀狀態
    dodging: false,
    dodgeTimer: 0,
    dodgeDuration: 0.22,
    dodgeCooldown: 0,
    dodgeMaxCooldown: 0.95,
    dodgeBufferTimer: 0,
    dodgeDirX: 0,
    dodgeDirZ: -1,
    invulnTimer: 0,

    // 生命值、受傷無敵、治療藥水與鍛造強化＋進階覺醒倍率狀態
    maxHp: 100,
    hp: 100,
    damageMultiplier: 1.0,
    weaponLevel: 0,
    awakeningBonuses: getEffectiveWeaponBonuses('greatsword', 0),
    spiritCosmeticId: 'crescent_sprout' as SpiritCosmeticId,
    spiritSkillId: 'heal_aura' as SpiritSkillId,
    spiritSkillParams: getSpiritSkillConfig('heal_aura').params,
    perfectDodgeCritCharges: 0,
    perfectDodgeCritTimer: 0,
    hurtInvulnTimer: 0,
    potions: 3,
    potionCooldown: 0,
    potionMaxCooldown: 5.0,

    // 無雙大招持續型動作狀態（雙刀連影斬 / 血月圓舞 / 太刀居合連續閃斬）
    ultTwinTimer: 0,
    ultTwinSlashCount: 0,
    ultScytheTimer: 0,
    ultScytheSecondDone: false,
    ultScytheHealTotal: 0,
    ultKatanaTimer: 0,
    ultKatanaFlashCount: 0,
    ultKatanaOriginX: 0,
    ultKatanaOriginZ: 0,
    ultKatanaBaseYaw: 0,
    ultKatanaFinaleDone: false,
    currentShieldBreakMult: 1.0,

    // 地面月光共鳴陣強化狀態（弱攻附帶額外月光劍氣波）
    moonlightResonance: false,
    resonanceWaveFired: false,
    // 浮空遺蹟晶塔共鳴增益剩餘時間（提升全武器暴擊率與無雙充能速度）
    skyBuffTimer: 0,

    // 披風滑翔狀態與造型／披風尾跡追蹤
    gliding: false,
    glideTrailTimer: 0,
    skinId: 'moonlight_knight' as SkinId,
    cloakId: 'moonlight_short_cape' as CloakId,

    // 最新移動方向（供連段鎖向、閃避與後空翻使用）
    lastInputX: 0,
    lastInputZ: 0,
    lastInputLenSq: 0,
  };

  root.position.set(state.x, state.y, state.z);
  root.rotation.y = state.facingYaw;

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

  function scaleDamage(baseDamage: number): number {
    if (baseDamage <= 0) return 0;
    return Math.ceil(baseDamage * state.damageMultiplier);
  }

  const spirits = createSpiritCompanions(scene, {
    scaleDamage,
    onHeal: (amount: number) => heal(amount),
  });

  function syncAwakeningBonuses(): void {
    state.awakeningBonuses = getEffectiveWeaponBonuses(currentWeapon, state.weaponLevel);
  }

  function applyUpgrades(
    upgradedMaxHp: number,
    damageMultiplier: number,
    weaponLevel = state.weaponLevel
  ): void {
    const safeMaxHp = Number.isFinite(upgradedMaxHp) ? Math.max(1, Math.round(upgradedMaxHp)) : 100;
    const safeMultiplier = Number.isFinite(damageMultiplier) ? Math.max(0.1, damageMultiplier) : 1.0;
    const safeLevel = Number.isFinite(weaponLevel) ? Math.max(0, Math.floor(weaponLevel)) : 0;
    state.maxHp = safeMaxHp;
    state.hp = safeMaxHp;
    state.potions = 3;
    state.potionCooldown = 0;
    state.damageMultiplier = safeMultiplier;
    state.weaponLevel = safeLevel;
    syncAwakeningBonuses();
  }

  function healRabbit(amount: number, hitX?: number, hitZ?: number): void {
    if (state.hp <= 0) return;
    state.hp = Math.min(state.maxHp, state.hp + amount);
    spawnSkillBurst(state.x, state.y + 1.0, state.z, 0x34d399, 7, 3.6, 0.34);
    if (hitX !== undefined && hitZ !== undefined) {
      spawnSkillBurst(hitX, state.y + 0.9, hitZ, 0xf43f5e, 10, 4.6, 0.34);
    }
    if (!state.crimsonHealNotified) {
      state.crimsonHealNotified = true;
      soundManager.playHeal();
    }
  }

  function syncSlashColorForWeapon(weapon: WeaponId, overrideHex?: number): void {
    const useKatanaArc = weapon === 'katana' && overrideHex === undefined;
    const targetOuterGeo = useKatanaArc ? katanaSlashGeo : defaultSlashGeo;
    const targetCoreGeo = useKatanaArc ? katanaSlashCoreGeo : defaultSlashCoreGeo;
    if (slashVfx.geometry !== targetOuterGeo) {
      slashVfx.geometry = targetOuterGeo;
      slashCoreVfx.geometry = targetCoreGeo;
      slashVfx2.geometry = targetOuterGeo;
      if (slashCoreVfx2) {
        slashCoreVfx2.geometry = targetCoreGeo;
      }
    }

    if (overrideHex !== undefined) {
      slashMat.color.setHex(overrideHex);
      slashCoreMat.color.setHex(
        overrideHex === 0xf43f5e || overrideHex === 0xe11d48 ? 0xffe4e6 : 0xe0f2fe
      );
      return;
    }
    if (weapon === 'blood_scythe') {
      slashMat.color.setHex(0xf43f5e);
      slashCoreMat.color.setHex(0xfda4af);
    } else if (weapon === 'katana') {
      slashMat.color.setHex(0xe11d48);
      slashCoreMat.color.setHex(0xffe4e6);
    } else if (weapon === 'twinblades') {
      slashMat.color.setHex(0x2dd4bf);
      slashCoreMat.color.setHex(0xccfbf1);
    } else {
      slashMat.color.setHex(0x38bdf8);
      slashCoreMat.color.setHex(0xe0f2fe);
    }
  }

  function rollKatanaCritDamage(
    baseDmg: number,
    critChance: number,
    critMult: number
  ): { damage: number; isCrit: boolean } {
    const bonusChance =
      (state.skyBuffTimer > 0 ? 0.25 : 0) + state.awakeningBonuses.critChanceBonus;
    const guaranteed = state.perfectDodgeCritCharges > 0;
    const isCrit = guaranteed || Math.random() < Math.min(0.98, critChance + bonusChance);
    const effectiveCritMult = critMult + state.awakeningBonuses.critDamageBonus;
    return {
      damage: isCrit ? Math.round(baseDmg * effectiveCritMult) : baseDmg,
      isCrit,
    };
  }

  function rollExtraHitCrit(alreadyCrit = false): { isCrit: boolean; damageMult: number } {
    if (alreadyCrit) {
      return { isCrit: true, damageMult: 1.0 };
    }
    const totalChance =
      (state.skyBuffTimer > 0 ? 0.28 : 0) + state.awakeningBonuses.critChanceBonus;
    if (totalChance > 0 && Math.random() < Math.min(0.95, totalChance)) {
      return { isCrit: true, damageMult: 1.5 + state.awakeningBonuses.critDamageBonus };
    }
    return { isCrit: false, damageMult: 1.0 };
  }

  function applyAwakeningToAction(): void {
    const bonuses = state.awakeningBonuses;
    if (state.perfectDodgeCritCharges > 0 && state.actionMode !== 'idle') {
      state.perfectDodgeCritCharges -= 1;
      if (state.perfectDodgeCritCharges <= 0) {
        state.perfectDodgeCritTimer = 0;
      }
      if (!state.currentIsCrit && state.currentDamage > 0) {
        state.currentIsCrit = true;
        state.currentDamage = Math.round(
          state.currentDamage * (1.5 + bonuses.critDamageBonus)
        );
      }
      state.currentPoiseDamage = Math.round(state.currentPoiseDamage * 1.35);
      state.currentShieldBreakMult = Math.max(state.currentShieldBreakMult, 1.35);
      if (bonuses.perfectDodgeDashBoost > 0) {
        const fwdX = Math.sin(state.facingYaw);
        const fwdZ = Math.cos(state.facingYaw);
        state.lungeVx += fwdX * 5.2 * bonuses.perfectDodgeDashBoost;
        state.lungeVz += fwdZ * 5.2 * bonuses.perfectDodgeDashBoost;
      }
      if (!state.comboLabel.includes('極意')) {
        setActiveComboLabel(`${state.comboLabel} ⚡緋雷極意`);
      }
      spawnSkillBurst(state.x, state.y + 0.9, state.z, 0xfb7185, 8, 5.2, 0.28);
    } else if (currentWeapon !== 'katana' && state.currentDamage > 0) {
      const crit = rollExtraHitCrit(state.currentIsCrit);
      if (crit.isCrit) {
        state.currentIsCrit = true;
        state.currentDamage = Math.round(state.currentDamage * crit.damageMult);
      }
    }

    if (bonuses.lifestealBonusPct > 0 && state.actionMode === 'heavy' && state.currentDamage > 0) {
      const bonusHeal = Math.max(2, Math.ceil(state.maxHp * bonuses.lifestealBonusPct));
      const prevOnHit = state.currentOnHit;
      state.currentOnHit = (hitX: number, hitZ: number) => {
        prevOnHit?.(hitX, hitZ);
        healRabbit(bonusHeal, hitX, hitZ);
      };
    }
  }

  function spawnKatanaFlashLine(
    cx: number,
    cy: number,
    cz: number,
    length: number,
    yaw: number,
    pitch: number,
    roll: number,
    maxLife = 0.34,
    outerColorHex = 0xe11d48
  ): void {
    let slot: UltKatanaSlash | null = null;
    for (let i = 0; i < KATANA_FLASH_POOL_SIZE; i++) {
      const idx = (ultKatanaSlashPoolCursor + i) % KATANA_FLASH_POOL_SIZE;
      if (!ultKatanaSlashes[idx].active) {
        slot = ultKatanaSlashes[idx];
        ultKatanaSlashPoolCursor = (idx + 1) % KATANA_FLASH_POOL_SIZE;
        break;
      }
    }
    if (!slot) {
      slot = ultKatanaSlashes[ultKatanaSlashPoolCursor];
      ultKatanaSlashPoolCursor = (ultKatanaSlashPoolCursor + 1) % KATANA_FLASH_POOL_SIZE;
    }

    slot.active = true;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.startScaleX = 1.65;
    slot.endScaleX = 0.14;
    slot.outerMat.color.setHex(outerColorHex);
    slot.outerMat.opacity = 0.94;
    slot.coreMat.opacity = 0.98;
    slot.outerMesh.scale.set(1, 1, length);
    slot.coreMesh.scale.set(1, 1, length * 1.05);
    slot.group.position.set(cx, cy, cz);
    slot.group.rotation.order = 'YXZ';
    slot.group.rotation.set(pitch, yaw, roll);
    slot.group.scale.set(1.65, 1.65, 1);
    slot.group.visible = true;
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
      let sp: SkillParticle | null = null;
      for (let j = 0; j < skillParticles.length; j++) {
        const idx = (skillParticlePoolCursor + j) % skillParticles.length;
        if (!skillParticles[idx].active) {
          skillParticlePoolCursor = (idx + 1) % skillParticles.length;
          sp = skillParticles[idx];
          break;
        }
      }
      if (!sp) {
        sp = skillParticles[skillParticlePoolCursor];
        skillParticlePoolCursor = (skillParticlePoolCursor + 1) % skillParticles.length;
      }

      sp.active = true;
      sp.mesh.visible = true;
      sp.mesh.position.set(x, y, z);
      sp.mesh.scale.setScalar(1);
      sp.mesh.material.color.setHex(colorHex);
      sp.mesh.material.opacity = 0.95;

      const a = Math.random() * Math.PI * 2;
      const horiz = speed * (0.45 + Math.random() * 0.75);
      sp.vx = Math.cos(a) * horiz;
      sp.vy = speed * (0.35 + Math.random() * 0.85);
      sp.vz = Math.sin(a) * horiz;
      sp.life = life;
      sp.maxLife = life;
    }
  }

  function spawnImpactRing(
    x: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    life: number,
    y = state.currentGroundY + 0.08
  ): void {
    let ir: ImpactRing | null = null;
    for (let i = 0; i < impactRings.length; i++) {
      const idx = (impactRingPoolCursor + i) % impactRings.length;
      if (!impactRings[idx].active) {
        impactRingPoolCursor = (idx + 1) % impactRings.length;
        ir = impactRings[idx];
        break;
      }
    }
    if (!ir) {
      ir = impactRings[impactRingPoolCursor];
      impactRingPoolCursor = (impactRingPoolCursor + 1) % impactRings.length;
    }

    ir.active = true;
    ir.mesh.visible = true;
    ir.mesh.position.set(x, y, z);
    ir.mesh.scale.setScalar(startScale);
    ir.mesh.material.color.setHex(colorHex);
    ir.mesh.material.opacity = 0.88;
    ir.life = life;
    ir.maxLife = life;
    ir.startScale = startScale;
    ir.endScale = endScale;
  }

  function spawnMagicOrb(
    startPos: THREE.Vector3,
    dirX: number,
    dirZ: number,
    damage: number,
    speed = 13.5
  ): void {
    const group = new THREE.Group();
    const core = new THREE.Mesh(sharedGeos.orbCore, sharedMats.orbCore);
    const ring = new THREE.Mesh(sharedGeos.orbRing, sharedMats.orbRing);
    group.add(core);
    group.add(ring);
    group.position.copy(startPos);
    scene.add(group);

    const attackId = allocAttackId();
    const orbCrit = rollExtraHitCrit(false);
    const scaledDamage = scaleDamage(Math.round(damage * orbCrit.damageMult));
    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;
    const proj: ActiveProjectile = {
      kind: 'magic_orb',
      mesh: group,
      pos: startPos.clone(),
      prevPos: startPos.clone(),
      vx: dirX * speed,
      vy: 0,
      vz: dirZ * speed,
      speed,
      life: 1.8,
      maxLife: 1.8,
      damage: scaledDamage,
      radius: 0.48,
      piercing: false,
      homing: true,
      consumed: false,
      attackId,
      trailTimer: 0,
      trailColor: 0xa855f7,
      hitbox: {
        active: true,
        comboStep: 1,
        attackId,
        damage: scaledDamage,
        origin: new THREE.Vector3().copy(startPos),
        forward: new THREE.Vector3(dirX, 0, dirZ),
        bladeBase: new THREE.Vector3().copy(startPos),
        bladeTip: new THREE.Vector3().copy(startPos),
        reach: 0,
        radius: 0.48,
        isRadial: true,
        knockbackScale: 0.5,
        poiseDamage: Math.round(18 * poiseBonusMult),
        shieldBreakMult:
          state.awakeningBonuses.poiseBreakMultBonus > 0
            ? poiseBonusMult
            : undefined,
        isCrit: orbCrit.isCrit,
      },
    };
    proj.hitbox.onHit = (hitX, hitZ) => {
      if (proj.consumed) return;
      proj.consumed = true;
      proj.hitbox.active = false;
      spawnSkillBurst(hitX, proj.pos.y, hitZ, 0xa855f7, 12, 5.2, 0.32);
      spawnImpactRing(hitX, hitZ, 0xc084fc, 0.35, 1.45, 0.22, Math.max(0.05, proj.pos.y - 0.9));
    };
    projectiles.push(proj);
  }

  function buildArrowMesh(scale = 1): THREE.Group {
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
    g.scale.setScalar(scale);
    return g;
  }

  function acquireArrowMesh(scale = 1): THREE.Group {
    const recycled = arrowMeshPool.pop();
    if (recycled) {
      recycled.rotation.set(0, 0, 0);
      recycled.scale.setScalar(scale);
      recycled.visible = true;
      return recycled;
    }
    return buildArrowMesh(scale);
  }

  function releaseArrowMesh(mesh: THREE.Group): void {
    scene.remove(mesh);
    if (mesh.children.length === 4 && arrowMeshPool.length < 32) {
      mesh.visible = false;
      arrowMeshPool.push(mesh);
    }
  }

  function spawnStarlightArrow(
    startPos: THREE.Vector3,
    dirX: number,
    dirZ: number,
    opts?: {
      damage?: number;
      speed?: number;
      piercing?: boolean;
      homing?: boolean;
      range?: number;
      scale?: number;
      radius?: number;
    }
  ): void {
    const scale = opts?.scale ?? 1.0;
    const group = acquireArrowMesh(scale);
    group.position.copy(startPos);
    group.rotation.y = Math.atan2(dirX, dirZ);
    scene.add(group);

    const speed = opts?.speed ?? 32.0;
    const range = opts?.range ?? 14.5;
    const maxLife = range / speed;
    const attackId = allocAttackId();
    const arrowCrit = rollExtraHitCrit(false);
    const rawDamage = opts?.damage ?? 26;
    const damage = scaleDamage(Math.round(rawDamage * arrowCrit.damageMult));
    const piercing = opts?.piercing ?? false;
    const homing = opts?.homing ?? false;
    const radius = opts?.radius ?? 0.4;
    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;

    const proj: ActiveProjectile = {
      kind: piercing ? 'piercing_arrow' : 'starlight_arrow',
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
      radius,
      piercing,
      homing,
      consumed: false,
      attackId,
      trailTimer: 0,
      trailColor: piercing ? 0xfef08a : 0xfacc15,
      hitbox: {
        active: true,
        comboStep: piercing ? 3 : 1,
        attackId,
        damage,
        origin: new THREE.Vector3().copy(startPos),
        forward: new THREE.Vector3(dirX, 0, dirZ),
        bladeBase: new THREE.Vector3().copy(startPos),
        bladeTip: new THREE.Vector3().copy(startPos),
        reach: 0,
        radius,
        isRadial: true,
        knockbackScale: piercing ? 1.15 : 0.4,
        poiseDamage: Math.round((piercing ? 34 : 18) * poiseBonusMult),
        shieldBreakMult:
          state.awakeningBonuses.poiseBreakMultBonus > 0
            ? poiseBonusMult
            : undefined,
        isCrit: arrowCrit.isCrit,
      },
    };
    proj.hitbox.onHit = (hitX, hitZ) => {
      spawnSkillBurst(hitX, proj.pos.y, hitZ, 0xfacc15, piercing ? 14 : 10, 5.5, 0.28);
      if (!piercing && !proj.consumed) {
        proj.consumed = true;
        proj.hitbox.active = false;
      }
    };
    projectiles.push(proj);
  }

  function spawnSignalArrow(startPos: THREE.Vector3): void {
    const group = acquireArrowMesh(1.25);
    group.position.copy(startPos);
    group.rotation.x = -Math.PI * 0.5;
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
      life: 0.26,
      maxLife: 0.26,
      damage: 0,
      radius: 0,
      piercing: false,
      homing: false,
      consumed: false,
      attackId,
      trailTimer: 0,
      trailColor: 0xfacc15,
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

  function spawnCrescentWave(
    startPos: THREE.Vector3,
    dirX: number,
    dirZ: number,
    opts?: {
      kind?: 'crescent_wave' | 'twin_wave';
      damage?: number;
      speed?: number;
      life?: number;
      scale?: number;
      colorHex?: number;
      poiseDamage?: number;
      shieldBreakMult?: number;
      isHeavyOrUlt?: boolean;
      isResonanceWave?: boolean;
    }
  ): void {
    const kind = opts?.kind ?? 'crescent_wave';
    const isTwinWave = kind === 'twin_wave';
    const isCrimsonWave = opts?.colorHex === 0xe11d48 || opts?.colorHex === 0xf43f5e;
    const group = new THREE.Group();
    const outerMesh = new THREE.Mesh(
      sharedGeos.crescentWave,
      isCrimsonWave
        ? sharedMats.crimsonWaveOuter
        : isTwinWave
          ? sharedMats.twinWaveOuter
          : sharedMats.crescentOuter
    );
    outerMesh.rotation.x = Math.PI * 0.5;
    group.add(outerMesh);

    const coreMesh = new THREE.Mesh(
      sharedGeos.crescentCore,
      isCrimsonWave
        ? sharedMats.crimsonWaveCore
        : isTwinWave
          ? sharedMats.twinWaveCore
          : sharedMats.crescentCore
    );
    coreMesh.rotation.x = Math.PI * 0.5;
    coreMesh.scale.setScalar(1.02);
    group.add(coreMesh);

    const baseScaleRaw = opts?.scale ?? 1.0;
    const isResonanceWave = opts?.isResonanceWave ?? (opts?.colorHex === 0x7dd3fc);
    const baseScale = isResonanceWave
      ? baseScaleRaw * (1 + (state.spiritSkillParams.resonanceRadiusMult - 1) * 0.8)
      : baseScaleRaw;
    const waveY = startPos.y;
    group.position.set(startPos.x, waveY, startPos.z);
    group.rotation.y = Math.atan2(dirX, dirZ);
    group.scale.setScalar(baseScale);
    scene.add(group);

    const speed = opts?.speed ?? 18.0;
    const maxLife = opts?.life ?? 0.9;
    const attackId = allocAttackId();
    const waveCrit = rollExtraHitCrit(false);
    const rawDamage = opts?.damage ?? 85;
    const damage = scaleDamage(Math.round(rawDamage * waveCrit.damageMult));
    const rightX = dirZ;
    const rightZ = -dirX;
    const halfW = 1.4 * baseScale;
    const trailColor = opts?.colorHex ?? (isTwinWave ? 0x2dd4bf : 0x38bdf8);
    const basePoise = opts?.poiseDamage ?? (isTwinWave ? 20 : 48);
    const resPoiseMult = isResonanceWave ? state.spiritSkillParams.spiritPoiseBreakMult : 1.0;
    const poiseBonusMult = (1 + state.awakeningBonuses.poiseBreakMultBonus) * resPoiseMult;
    const mergedShieldBreak =
      (opts?.shieldBreakMult ?? 1.0) +
      state.awakeningBonuses.poiseBreakMultBonus +
      (resPoiseMult > 1 ? resPoiseMult - 1 : 0);

    const proj: ActiveProjectile = {
      kind,
      mesh: group,
      pos: new THREE.Vector3(startPos.x, waveY, startPos.z),
      prevPos: new THREE.Vector3(startPos.x, waveY, startPos.z),
      vx: dirX * speed,
      vy: 0,
      vz: dirZ * speed,
      speed,
      life: maxLife,
      maxLife,
      damage,
      radius: 0.72 * baseScale,
      piercing: true,
      homing: false,
      consumed: false,
      attackId,
      trailTimer: 0,
      trailColor,
      hitbox: {
        active: true,
        comboStep: 3,
        attackId,
        damage,
        origin: new THREE.Vector3(startPos.x, waveY, startPos.z),
        forward: new THREE.Vector3(dirX, 0, dirZ),
        bladeBase: new THREE.Vector3(startPos.x - rightX * halfW, waveY, startPos.z - rightZ * halfW),
        bladeTip: new THREE.Vector3(startPos.x + rightX * halfW, waveY, startPos.z + rightZ * halfW),
        reach: 0,
        radius: 0.72 * baseScale,
        isRadial: true,
        knockbackScale: isTwinWave ? 0.8 : 1.45,
        poiseDamage: Math.round(basePoise * poiseBonusMult),
        shieldBreakMult: mergedShieldBreak > 1.0 ? mergedShieldBreak : undefined,
        isHeavyOrUlt: opts?.isHeavyOrUlt ?? !isTwinWave,
        isCrit: waveCrit.isCrit,
        isResonanceWave,
        onHit: (hitX, hitZ) => {
          spawnSkillBurst(hitX, waveY + 0.08, hitZ, trailColor, 10, 6.0, 0.32);
        },
      },
    };
    projectiles.push(proj);
  }

  function spawnStarfallZone(x: number, z: number, bonusDamage = 0): void {
    const groundY = state.currentGroundY;
    const group = new THREE.Group();
    group.position.set(x, groundY, z);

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
    spawnImpactRing(x, z, 0xa855f7, 0.7, 3.8, 0.42, groundY + 0.05);
    spawnSkillBurst(x, groundY + 1.0, z, 0xc084fc, 20, 7.5, 0.5);

    starfallZones.push({
      mesh: group,
      pillarMat,
      coreMat,
      ringMat,
      x,
      groundY,
      z,
      elapsed: 0,
      duration: 1.05,
      pulseIndex: 0,
      bonusDamage,
    });
  }

  function spawnBlackHoleZone(x: number, z: number, bonusDamage = 0): void {
    const groundY = state.currentGroundY;
    const group = new THREE.Group();
    group.position.set(x, groundY, z);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x1e1b4b,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const core = new THREE.Mesh(sharedGeos.blackHoleCore, coreMat);
    core.position.y = 1.05;
    group.add(core);

    const diskMat = new THREE.MeshBasicMaterial({
      color: 0x9333ea,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const disk = new THREE.Mesh(sharedGeos.blackHoleDisk, diskMat);
    disk.rotation.x = -Math.PI * 0.5;
    disk.position.y = 0.08;
    group.add(disk);

    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerRing = new THREE.Mesh(sharedGeos.blackHoleOuter, outerRingMat);
    outerRing.rotation.x = -Math.PI * 0.5;
    outerRing.position.y = 0.09;
    group.add(outerRing);

    scene.add(group);
    spawnImpactRing(x, z, 0x9333ea, 4.2, 0.6, 0.45, groundY + 0.05);
    spawnSkillBurst(x, groundY + 1.0, z, 0xa855f7, 22, 7.0, 0.48);

    blackHoleZones.push({
      mesh: group,
      coreMat,
      diskMat,
      outerRingMat,
      x,
      groundY,
      z,
      elapsed: 0,
      pullDuration: 0.92,
      pullTickTimer: 0,
      detonated: false,
      bonusDamage,
    });
  }

  function spawnBeamZone(
    kind: 'aurora_beam' | 'orbital_cannon',
    startX: number,
    startY: number,
    startZ: number,
    dirX: number,
    dirZ: number,
    duration: number,
    damagePerTick: number
  ): BeamZone {
    const isOrbital = kind === 'orbital_cannon';
    const length = isOrbital ? 16.0 : 14.0;
    const radius = isOrbital ? 1.15 : 0.85;
    const group = new THREE.Group();
    group.position.set(startX, startY, startZ);
    group.rotation.y = Math.atan2(dirX, dirZ);

    const outerMat = new THREE.MeshBasicMaterial({
      color: isOrbital ? 0xfacc15 : 0xa855f7,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outerCyl = new THREE.Mesh(sharedGeos.beamOuter, outerMat);
    outerCyl.rotation.x = Math.PI * 0.5;
    outerCyl.scale.set(radius * 1.4, length, radius * 1.4);
    outerCyl.position.z = length * 0.5;
    group.add(outerCyl);

    const coreMat = new THREE.MeshBasicMaterial({
      color: isOrbital ? 0xfef9c3 : 0xe0f2fe,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreCyl = new THREE.Mesh(sharedGeos.beamCore, coreMat);
    coreCyl.rotation.x = Math.PI * 0.5;
    coreCyl.scale.set(radius * 1.25, length, radius * 1.25);
    coreCyl.position.z = length * 0.5;
    group.add(coreCyl);

    scene.add(group);

    const origin = new THREE.Vector3(startX, startY, startZ);
    const tip = new THREE.Vector3(startX + dirX * length, startY, startZ + dirZ * length);
    const beamCrit = rollExtraHitCrit(false);
    const scaledDamagePerTick = scaleDamage(Math.round(damagePerTick * beamCrit.damageMult));
    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;
    const beam: BeamZone = {
      kind,
      mesh: group,
      outerMat,
      coreMat,
      origin,
      dirX,
      dirZ,
      length,
      radius,
      elapsed: 0,
      duration,
      tickTimer: 0,
      damagePerTick: scaledDamagePerTick,
      hitbox: {
        active: true,
        comboStep: 3,
        attackId: allocAttackId(),
        damage: scaledDamagePerTick,
        origin: origin.clone(),
        forward: new THREE.Vector3(dirX, 0, dirZ),
        bladeBase: origin.clone(),
        bladeTip: tip,
        reach: 0,
        radius,
        isRadial: true,
        knockbackScale: isOrbital ? 1.4 : 0.6,
        poiseDamage: Math.round((isOrbital ? 52 : 34) * poiseBonusMult),
        shieldBreakMult:
          state.awakeningBonuses.poiseBreakMultBonus > 0
            ? poiseBonusMult
            : undefined,
        isHeavyOrUlt: true,
        isCrit: beamCrit.isCrit,
        onHit: (hitX, hitZ) => {
          spawnSkillBurst(hitX, startY, hitZ, isOrbital ? 0xfacc15 : 0xc084fc, 8, 5.2, 0.25);
        },
      },
    };
    beamZones.push(beam);
    return beam;
  }

  function spawnArrowRainZone(centerX: number, centerZ: number): void {
    const groundY = state.currentGroundY;
    const ringGroup = new THREE.Group();
    ringGroup.position.set(centerX, groundY + 0.04, centerZ);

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
      groundY,
      centerZ,
      radius: 4.0,
      elapsed: 0,
      delay: 0.16,
      duration: 1.2,
      spawnedCount: 0,
      totalArrows: 14,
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
    comboStep = 3,
    y = state.currentGroundY,
    slowDuration?: number,
    poiseOverride?: number,
    shieldBreakMult?: number,
    isCrit = false,
    isUlt = false,
    isUltFinale = false
  ): void {
    const attackId = allocAttackId();
    const pulseCrit = damage > 0 ? rollExtraHitCrit(isCrit) : { isCrit: false, damageMult: 1.0 };
    const effectiveDamage = Math.round(damage * pulseCrit.damageMult);
    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;
    const basePoise = poiseOverride ?? (comboStep >= 3 ? 52 : 24);
    const mergedShieldBreak =
      (shieldBreakMult ?? 1.0) + state.awakeningBonuses.poiseBreakMultBonus;
    frameAoEPulses.push({
      active: true,
      comboStep,
      attackId,
      damage: scaleDamage(effectiveDamage),
      origin: new THREE.Vector3(x, y, z),
      forward: new THREE.Vector3(0, 0, 1),
      bladeBase: new THREE.Vector3(x, y, z),
      bladeTip: new THREE.Vector3(x, y, z),
      reach,
      radius: 0,
      isRadial: true,
      knockbackScale,
      slowDuration,
      poiseDamage: Math.round(basePoise * poiseBonusMult),
      shieldBreakMult: mergedShieldBreak > 1.0 ? mergedShieldBreak : undefined,
      isHeavyOrUlt: comboStep >= 3,
      isCrit: pulseCrit.isCrit,
      isUlt,
      isUltFinale,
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

  function setActiveComboLabel(label: string): void {
    state.comboLabel = label;
    state.comboLabelTimer = 0.85;
  }

  const cachedTargetsPool: THREE.Vector3[] = [];
  let cachedTargetsCount = 0;

  function syncCachedTargets(targets?: readonly THREE.Vector3[]): void {
    if (!targets) return;
    const len = targets.length;
    while (cachedTargetsPool.length < len) {
      cachedTargetsPool.push(new THREE.Vector3());
    }
    for (let i = 0; i < len; i++) {
      cachedTargetsPool[i].copy(targets[i]);
    }
    cachedTargetsCount = len;
  }

  function snapFacingToLockTarget(): boolean {
    if (!state.hasLockedTarget) return false;
    const dx = state.lockedTarget.x - state.x;
    const dz = state.lockedTarget.z - state.z;
    if (dx * dx + dz * dz <= 0.0001) return false;
    state.facingYaw = Math.atan2(dx, dz);
    return true;
  }

  interface SoftLockOptions {
    maxForwardRange: number;
    closeFallbackRange: number;
    forwardConeDot: number;
    instantBlend: number;
    maxTurnRad: number;
  }

  function getAttackSoftLockOptions(isUltimate = false): SoftLockOptions {
    const isRanged = currentWeapon === 'moon_staff' || currentWeapon === 'starlight_bow';
    if (isUltimate) {
      return {
        maxForwardRange: isRanged ? 15.0 : 10.5,
        closeFallbackRange: 5.2,
        forwardConeDot: 0.25,
        instantBlend: 0.9,
        maxTurnRad: Math.PI * 0.72,
      };
    }
    if (isRanged) {
      return {
        maxForwardRange: 14.5,
        closeFallbackRange: 5.5,
        forwardConeDot: 0.32,
        instantBlend: 0.85,
        maxTurnRad: Math.PI * 0.58,
      };
    }
    const isLungeWeapon =
      currentWeapon === 'katana' ||
      currentWeapon === 'twinblades' ||
      currentWeapon === 'blood_scythe';
    return {
      maxForwardRange: isLungeWeapon ? 8.4 : 7.2,
      closeFallbackRange: state.lastInputLenSq > 0.02 ? 2.8 : 4.6,
      forwardConeDot: 0.3,
      instantBlend: 0.82,
      maxTurnRad: state.lastInputLenSq > 0.02 ? Math.PI * 0.48 : Math.PI * 0.62,
    };
  }

  function findBestSoftLockTarget(opts: SoftLockOptions): THREE.Vector3 | null {
    if (cachedTargetsCount <= 0) return null;

    const hasStickInput = state.lastInputLenSq > 0.02;
    let refX = Math.sin(state.facingYaw);
    let refZ = Math.cos(state.facingYaw);
    if (hasStickInput) {
      const invLen = 1 / Math.sqrt(state.lastInputLenSq);
      refX = state.lastInputX * invLen;
      refZ = state.lastInputZ * invLen;
    }

    // 待機無搖桿輸入時，兼顧攝影機視線前方（讓玩家轉視角揮砍時更容易對齊視野中心敵人）
    const camFwdX = -Math.sin(state.lastCameraYaw);
    const camFwdZ = -Math.cos(state.lastCameraYaw);
    const camRangeSq = Math.min(opts.maxForwardRange, 8.5) ** 2;

    let bestForward: THREE.Vector3 | null = null;
    let bestForwardScore = Infinity;
    let bestCamForward: THREE.Vector3 | null = null;
    let bestCamScore = Infinity;
    let bestClose: THREE.Vector3 | null = null;
    let bestCloseDistSq = opts.closeFallbackRange * opts.closeFallbackRange;

    const maxRangeSq = opts.maxForwardRange * opts.maxForwardRange;

    for (let i = 0; i < cachedTargetsCount; i++) {
      const tgt = cachedTargetsPool[i];
      const dx = tgt.x - state.x;
      const dz = tgt.z - state.z;
      const distSq = dx * dx + dz * dz;
      if (distSq <= 0.0004 || distSq > maxRangeSq) continue;

      const dist = Math.sqrt(distSq);
      const dirX = dx / dist;
      const dirZ = dz / dist;
      const dot = dirX * refX + dirZ * refZ;
      const camDot = !hasStickInput ? dirX * camFwdX + dirZ * camFwdZ : 0;

      if (dot >= opts.forwardConeDot) {
        const score = dist - dot * 2.4 - camDot * 0.45;
        if (score < bestForwardScore) {
          bestForwardScore = score;
          bestForward = tgt;
        }
      } else if (!hasStickInput && distSq <= camRangeSq && camDot >= 0.42) {
        const score = dist - camDot * 2.0;
        if (score < bestCamScore) {
          bestCamScore = score;
          bestCamForward = tgt;
        }
      } else if (distSq < bestCloseDistSq) {
        // 有搖桿推向時僅容許前側半圓（絕不強拉回頭）；待機無推桿時容許近身威脅微調
        const fallbackMinDot = hasStickInput ? 0.05 : -0.4;
        if (dot >= fallbackMinDot) {
          bestCloseDistSq = distSq;
          bestClose = tgt;
        }
      }
    }

    return bestForward ?? bestCamForward ?? bestClose;
  }

  function alignAttackFacing(isUltimate = false): void {
    if (snapFacingToLockTarget()) {
      state.hasSoftLockTarget = false;
      return;
    }

    const hasStickInput = state.lastInputLenSq > 0.02;
    const isBowMobileLight = currentWeapon === 'starlight_bow' && state.actionMode === 'light';
    if (hasStickInput && !isBowMobileLight) {
      state.facingYaw = Math.atan2(state.lastInputX, state.lastInputZ);
    }

    const opts = getAttackSoftLockOptions(isUltimate);
    const softTarget = findBestSoftLockTarget(opts);
    if (!softTarget) {
      state.hasSoftLockTarget = false;
      return;
    }

    state.hasSoftLockTarget = true;
    state.softLockTarget.copy(softTarget);

    if (isBowMobileLight && hasStickInput) {
      return;
    }

    const targetYaw = Math.atan2(softTarget.x - state.x, softTarget.z - state.z);
    const diff = wrapAngleDiff(state.facingYaw, targetYaw);
    const absDiff = Math.abs(diff);
    if (absDiff > opts.maxTurnRad) {
      // 超出容許夾角時只做自然局部微轉，避免瞬間 180 度鬼畜轉身
      state.facingYaw += Math.sign(diff) * Math.min(absDiff * 0.38, opts.maxTurnRad * 0.48);
      return;
    }

    const blend = absDiff <= 0.42 ? 1.0 : opts.instantBlend;
    state.facingYaw += diff * blend;
  }

  function getAimYawFrom(ox: number, oz: number, fallbackYaw: number): number {
    if (state.hasLockedTarget) {
      const dx = state.lockedTarget.x - ox;
      const dz = state.lockedTarget.z - oz;
      if (dx * dx + dz * dz > 0.0001) {
        return Math.atan2(dx, dz);
      }
    }
    if (state.hasSoftLockTarget) {
      const dx = state.softLockTarget.x - ox;
      const dz = state.softLockTarget.z - oz;
      if (dx * dx + dz * dz > 0.0001) {
        const targetYaw = Math.atan2(dx, dz);
        const diff = Math.abs(wrapAngleDiff(fallbackYaw, targetYaw));
        if (diff <= Math.PI * 0.68 || state.lastInputLenSq <= 0.02) {
          return targetYaw;
        }
      }
    }
    return fallbackYaw;
  }

  function startLightStep(step: number): void {
    beginLightStepImpl(step);
    applyAwakeningToAction();
  }

  function beginLightStepImpl(step: number): void {
    state.actionMode = 'light';
    state.gliding = false;
    state.lightStep = step;
    state.lastActionWasHeavy = false;
    state.queuedInput = null;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.attackId = allocAttackId();
    state.inHitWindow = false;
    state.stepBurstIndex = 0;
    state.stepEventFired = false;
    state.slamImpactDone = false;
    state.crimsonHealNotified = false;
    state.resonanceWaveFired = false;
    state.bodyBackflipAngle = 0;
    state.currentIsCrit = false;
    state.currentShieldBreakMult = 1.0;
    state.currentOnHit = undefined;
    slashVfx2.visible = false;
    syncSlashColorForWeapon(currentWeapon);

    alignAttackFacing(false);
    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    if (currentWeapon === 'greatsword') {
      state.currentRadius = 0.58;
      state.currentIsRadial = false;
      if (step === 1) {
        setActiveComboLabel('L1 · 符文橫掃');
        state.attackDuration = 0.42;
        state.currentDamage = 34;
        state.currentReach = 2.65;
        state.currentKnockbackScale = 1.0;
        slashPivot.rotation.set(0, 0, 0);
      } else if (step === 2) {
        setActiveComboLabel('L2 · 反手斜撩');
        state.attackDuration = 0.38;
        state.currentDamage = 38;
        state.currentReach = 2.7;
        state.currentKnockbackScale = 1.05;
        slashPivot.rotation.set(0.14, 0, -0.44);
        state.lungeVx = fwdX * 6.0;
        state.lungeVz = fwdZ * 6.0;
      } else if (step === 3) {
        setActiveComboLabel('L3 · 旋身重斬');
        state.attackDuration = 0.44;
        state.currentDamage = 45;
        state.currentReach = 2.85;
        state.currentKnockbackScale = 1.15;
        slashPivot.rotation.set(0, 0, 0.14);
        state.lungeVx = fwdX * 6.8;
        state.lungeVz = fwdZ * 6.8;
      } else {
        setActiveComboLabel('L4 · 跳躍碎地劈');
        state.attackDuration = 0.52;
        state.currentDamage = 55;
        state.currentReach = 3.0;
        state.currentKnockbackScale = 1.35;
        slashPivot.rotation.set(0, 0, Math.PI * 0.5);
        if (state.grounded) {
          state.grounded = false;
          state.vy = 4.9;
          state.squash = 1.2;
        }
        state.lungeVx = fwdX * 7.4;
        state.lungeVz = fwdZ * 7.4;
      }
      soundManager.playSlash(Math.min(3, step));
      return;
    }

    if (currentWeapon === 'twinblades') {
      state.currentRadius = 0.44;
      if (step === 1) {
        setActiveComboLabel('L1 · 月影右斬');
        state.attackDuration = 0.25;
        state.currentDamage = 18;
        state.currentReach = 1.9;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.85;
        slashPivot.rotation.set(0.16, 0, 0.48);
        state.lungeVx = fwdX * 4.8;
        state.lungeVz = fwdZ * 4.8;
      } else if (step === 2) {
        setActiveComboLabel('L2 · 左刃回撩');
        state.attackDuration = 0.24;
        state.currentDamage = 20;
        state.currentReach = 1.95;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.85;
        slashPivot.rotation.set(0.14, 0, -0.46);
        state.lungeVx = fwdX * 5.2;
        state.lungeVz = fwdZ * 5.2;
      } else if (step === 3) {
        setActiveComboLabel('L3 · 十字雙閃');
        state.attackDuration = 0.28;
        state.currentDamage = 24;
        state.currentReach = 2.05;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.9;
        slashPivot.rotation.set(0.14, 0, 0.52);
        slashPivot2.rotation.set(0.14, 0, -0.52);
      } else {
        setActiveComboLabel('L4 · 疾風旋斬');
        state.attackDuration = 0.32;
        state.currentDamage = 28;
        state.currentReach = 2.2;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.0;
        slashPivot.rotation.set(0, 0, 0);
        state.lungeVx = fwdX * 8.6;
        state.lungeVz = fwdZ * 8.6;
        state.earRollVel += 7.5;
      }
      soundManager.playTwinSlash(step);
      return;
    }

    if (currentWeapon === 'moon_staff') {
      const labels = ['L1 · 星輝魔彈', 'L2 · 月輪光矢', 'L3 · 紫星追蹤彈', 'L4 · 連星聚法球'];
      setActiveComboLabel(labels[Math.min(3, step - 1)]);
      state.attackDuration = step === 4 ? 0.34 : 0.29;
      state.currentDamage = 0;
      state.lungeVx = fwdX * 1.4;
      state.lungeVz = fwdZ * 1.4;
      soundManager.playMagicCast();
      return;
    }

    if (currentWeapon === 'blood_scythe') {
      state.currentRadius = 0.82;
      if (state.scytheAltCount > 0) {
        setActiveComboLabel('死神舞步 · 疾影勾斬');
        state.attackDuration = 0.34;
        state.currentDamage = 40;
        state.currentReach = 3.75;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.05;
        slashPivot.rotation.set(0.1, 0, -0.24);
        state.lungeVx = fwdX * 6.8;
        state.lungeVz = fwdZ * 6.8;
        soundManager.playSlash(2);
        return;
      }

      if (step === 1) {
        setActiveComboLabel('L1 · 血月橫斬');
        state.attackDuration = 0.4;
        state.currentDamage = 34;
        state.currentReach = 3.65;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.1;
        slashPivot.rotation.set(0, 0, 0.08);
      } else if (step === 2) {
        setActiveComboLabel('L2 · 逆血回勾');
        state.attackDuration = 0.36;
        state.currentDamage = 38;
        state.currentReach = 3.75;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.1;
        slashPivot.rotation.set(0.12, 0, -0.28);
        state.lungeVx = fwdX * 5.8;
        state.lungeVz = fwdZ * 5.8;
      } else if (step === 3) {
        setActiveComboLabel('L3 · 猩紅雙弧斬');
        state.attackDuration = 0.4;
        state.currentDamage = 42;
        state.currentReach = 3.85;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.15;
        slashPivot.rotation.set(-0.08, 0, 0.24);
        state.lungeVx = fwdX * 6.4;
        state.lungeVz = fwdZ * 6.4;
      } else {
        setActiveComboLabel('L4 · 死神斷罪');
        state.attackDuration = 0.46;
        state.currentDamage = 48;
        state.currentReach = 4.0;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.25;
        slashPivot.rotation.set(0, 0, 0);
        state.lungeVx = fwdX * 7.2;
        state.lungeVz = fwdZ * 7.2;
        state.earRollVel += 8.0;
      }
      soundManager.playSlash(Math.min(3, step));
      return;
    }

    if (currentWeapon === 'katana') {
      state.currentRadius = 0.6;
      state.currentShieldBreakMult = 1.85;
      if (step === 1) {
        const crit = rollKatanaCritDamage(34, 0.46, 1.75);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 64 : 48;
        setActiveComboLabel(crit.isCrit ? 'L1 · 居合踏前斬 ⚡會心破防' : 'L1 · 居合踏前斬');
        state.attackDuration = 0.27;
        state.currentReach = 2.85;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.95;
        slashPivot.rotation.set(0.1, 0, 0.26);
        state.lungeVx = fwdX * 16.8;
        state.lungeVz = fwdZ * 16.8;
        soundManager.playKatanaDraw();
        soundManager.playKatanaSlash(1);
      } else if (step === 2) {
        const crit = rollKatanaCritDamage(36, 0.48, 1.75);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 60 : 46;
        setActiveComboLabel(crit.isCrit ? 'L2 · 緋紅逆袈裟 ⚡會心' : 'L2 · 緋紅逆袈裟');
        state.attackDuration = 0.24;
        state.currentReach = 2.8;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.9;
        slashPivot.rotation.set(0.14, 0, -0.44);
        state.lungeVx = fwdX * 8.4;
        state.lungeVz = fwdZ * 8.4;
        soundManager.playKatanaSlash(2);
      } else if (step === 3) {
        const crit = rollKatanaCritDamage(42, 0.52, 1.8);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 72 : 54;
        setActiveComboLabel(crit.isCrit ? 'L3 · 燕返連閃 ⚡會心破防' : 'L3 · 燕返連閃');
        state.attackDuration = 0.26;
        state.currentReach = 2.95;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.05;
        slashPivot.rotation.set(-0.1, 0, 0.48);
        slashPivot2.rotation.set(0.1, 0, -0.48);
        state.lungeVx = fwdX * 9.4;
        state.lungeVz = fwdZ * 9.4;
        soundManager.playKatanaSlash(3);
      } else {
        const crit = rollKatanaCritDamage(54, 0.6, 1.9);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 96 : 74;
        state.currentShieldBreakMult = 2.05;
        setActiveComboLabel(crit.isCrit ? 'L4 · 居合迅影穿身斬 ⚡極限會心' : 'L4 · 居合迅影穿身斬');
        state.attackDuration = 0.33;
        state.currentReach = 3.25;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.2;
        state.invulnTimer = Math.max(state.invulnTimer, 0.28);
        slashPivot.rotation.set(0.06, 0, 0.14);
        state.lungeVx = fwdX * 18.4;
        state.lungeVz = fwdZ * 18.4;
        state.earPitchVel -= 5.6;
        soundManager.playKatanaDraw();
        soundManager.playKatanaSlash(4);
      }
      return;
    }

    // 星辰獵月弓：L1~L4 全速移動走射
    const bowLabels = ['L1 · 疾風連射', 'L2 · 雙星連矢', 'L3 · 追風破空矢', 'L4 · 貫星連珠'];
    setActiveComboLabel(bowLabels[Math.min(3, step - 1)]);
    state.attackDuration = 0.22;
    state.currentDamage = 0;
    soundManager.playBowShoot(0.95);
  }

  function startHeavyAction(kind: HeavyKind, chainStep = 1): void {
    beginHeavyActionImpl(kind, chainStep);
    applyAwakeningToAction();
  }

  function beginHeavyActionImpl(kind: HeavyKind, chainStep = 1): void {
    state.actionMode = 'heavy';
    state.gliding = false;
    state.heavyKind = kind;
    state.heavyChainStep = chainStep;
    state.lastActionWasHeavy = true;
    state.queuedInput = null;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.attackId = allocAttackId();
    state.inHitWindow = false;
    state.stepBurstIndex = 0;
    state.stepEventFired = false;
    state.slamImpactDone = false;
    state.crimsonHealNotified = false;
    state.bodyBackflipAngle = 0;
    state.beamZoneRef = null;
    state.currentIsCrit = false;
    state.currentShieldBreakMult = 1.0;
    state.currentOnHit = undefined;
    slashVfx2.visible = false;
    syncSlashColorForWeapon(currentWeapon);

    alignAttackFacing(false);
    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    // -----------------------------------------------------------------
    // ① 黑暗符文大劍重擊連鎖
    // -----------------------------------------------------------------
    if (kind === 'gs_c1') {
      setActiveComboLabel('C1 · 蓄力破甲斬');
      state.attackDuration = 0.46;
      state.currentDamage = 54;
      state.currentReach = 2.9;
      state.currentRadius = 0.65;
      state.currentIsRadial = false;
      state.currentKnockbackScale = 1.35;
      slashPivot.rotation.set(0.08, 0, 0.2);
      state.lungeVx = fwdX * 6.5;
      state.lungeVz = fwdZ * 6.5;
      soundManager.playSlash(3);
      return;
    }

    if (kind === 'gs_c2') {
      const labels = ['C2-1 · 符文重挑', 'C2-2 · 旋風連斬', 'C2-3 · 斷岳重劈'];
      setActiveComboLabel(labels[Math.min(2, chainStep - 1)]);
      state.attackDuration = chainStep === 3 ? 0.48 : 0.36;
      state.currentDamage = chainStep === 1 ? 44 : chainStep === 2 ? 50 : 64;
      state.currentReach = chainStep === 3 ? 3.1 : 2.85;
      state.currentRadius = 0.66;
      state.currentIsRadial = chainStep === 2;
      state.currentKnockbackScale = chainStep === 3 ? 1.45 : 1.15;
      slashPivot.rotation.set(0, 0, chainStep === 1 ? -0.45 : chainStep === 2 ? 0.1 : Math.PI * 0.5);
      state.lungeVx = fwdX * 7.0;
      state.lungeVz = fwdZ * 7.0;
      soundManager.playSlash(chainStep >= 3 ? 3 : 2);
      return;
    }

    if (kind === 'gs_c3') {
      const labels = ['C3-1 · 重劍突刺', 'C3-2 · 逆流上斬', 'C3-3 · 月牙天衝'];
      setActiveComboLabel(labels[Math.min(2, chainStep - 1)]);
      state.attackDuration = chainStep === 3 ? 0.44 : 0.35;
      state.currentDamage = chainStep === 1 ? 46 : chainStep === 2 ? 52 : 70;
      state.currentReach = chainStep === 3 ? 3.2 : 2.9;
      state.currentRadius = 0.68;
      state.currentIsRadial = false;
      state.currentKnockbackScale = chainStep === 3 ? 1.5 : 1.15;
      slashPivot.rotation.set(0, 0, chainStep === 2 ? -0.4 : 0.12);
      state.lungeVx = fwdX * (chainStep === 1 ? 9.5 : 6.4);
      state.lungeVz = fwdZ * (chainStep === 1 ? 9.5 : 6.4);
      soundManager.playSlash(chainStep === 3 ? 3 : 2);
      if (chainStep === 3) soundManager.playSkillBurst();
      return;
    }

    if (kind === 'gs_c4') {
      const labels = ['C4-1 · 破空迴旋', 'C4-2 · 裂地斜劈', 'C4-3 · 蒼穹崩擊'];
      setActiveComboLabel(labels[Math.min(2, chainStep - 1)]);
      state.attackDuration = chainStep === 3 ? 0.52 : 0.37;
      state.currentDamage = chainStep === 1 ? 50 : chainStep === 2 ? 58 : 78;
      state.currentReach = chainStep === 3 ? 3.45 : 3.0;
      state.currentRadius = 0.72;
      state.currentIsRadial = chainStep !== 2;
      state.currentKnockbackScale = chainStep === 3 ? 1.6 : 1.2;
      slashPivot.rotation.set(0, 0, chainStep === 3 ? Math.PI * 0.5 : 0.15);
      state.lungeVx = fwdX * 7.2;
      state.lungeVz = fwdZ * 7.2;
      soundManager.playSlash(3);
      return;
    }

    if (kind === 'gs_c5') {
      const labels = [
        'C5-1 · 星蝕橫掃',
        'C5-2 · 雙重十字劈',
        'C5-3 · 蓄勢騰躍斬',
        'C5-4 · 日蝕隕星大重劈',
      ];
      setActiveComboLabel(labels[Math.min(3, chainStep - 1)]);
      state.attackDuration = chainStep === 4 ? 0.64 : 0.38;
      state.currentDamage = chainStep === 1 ? 54 : chainStep === 2 ? 62 : chainStep === 3 ? 72 : 95;
      state.currentReach = chainStep === 4 ? 3.6 : 3.1;
      state.currentRadius = 0.78;
      state.currentIsRadial = chainStep === 1 || chainStep === 4;
      state.currentKnockbackScale = chainStep === 4 ? 1.9 : 1.25;
      if (chainStep === 3 && state.grounded) {
        state.grounded = false;
        state.vy = 6.2;
        state.squash = 1.22;
      } else if (chainStep === 4) {
        if (state.grounded) {
          state.grounded = false;
          state.vy = 5.6;
        }
        soundManager.playSkillBurst();
      }
      slashPivot.rotation.set(0, 0, chainStep === 4 ? Math.PI * 0.5 : 0.08);
      state.lungeVx = fwdX * (chainStep === 4 ? 8.2 : 6.8);
      state.lungeVz = fwdZ * (chainStep === 4 ? 8.2 : 6.8);
      soundManager.playSlash(3);
      return;
    }

    // -----------------------------------------------------------------
    // ② 月光雙刀多段高速連斬
    // -----------------------------------------------------------------
    if (kind === 'tb_c1') {
      setActiveComboLabel('C1 · 雙刃連突 (2連斬)');
      state.attackDuration = 0.36;
      state.lungeVx = fwdX * 8.5;
      state.lungeVz = fwdZ * 8.5;
      soundManager.playTwinSlash(1);
      return;
    }
    if (kind === 'tb_c2') {
      setActiveComboLabel('C2 · 翔月三連挑 (3連斬)');
      state.attackDuration = 0.46;
      state.lungeVx = fwdX * 7.2;
      state.lungeVz = fwdZ * 7.2;
      soundManager.playTwinSlash(2);
      return;
    }
    if (kind === 'tb_c3') {
      setActiveComboLabel('C3 · 十字氣刃亂斬 (4連斬)');
      state.attackDuration = 0.56;
      state.lungeVx = fwdX * 6.5;
      state.lungeVz = fwdZ * 6.5;
      soundManager.playTwinSlash(3);
      return;
    }
    if (kind === 'tb_c4') {
      setActiveComboLabel('C4 · 幻影旋風無敵斬 (6連斬)');
      state.attackDuration = 0.72;
      state.invulnTimer = Math.max(state.invulnTimer, 0.76);
      slashPivot.rotation.set(0.1, 0, 0.25);
      slashPivot2.rotation.set(-0.1, 0, -0.25);
      soundManager.playTwinSlash(3);
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'tb_c5') {
      setActiveComboLabel('C5 · 月蝕千刃 (8連斬)');
      state.attackDuration = 0.96;
      state.invulnTimer = Math.max(state.invulnTimer, 1.02);
      slashPivot.rotation.set(0.12, 0, 0.3);
      slashPivot2.rotation.set(-0.12, 0, -0.3);
      soundManager.playTwinSlash(3);
      soundManager.playSkillBurst();
      return;
    }

    // -----------------------------------------------------------------
    // ③ 聖光月輪法杖派生法術
    // -----------------------------------------------------------------
    if (kind === 'ms_c1') {
      setActiveComboLabel('C1 · 新月斥力場');
      state.attackDuration = 0.36;
      soundManager.playMagicCast();
      return;
    }
    if (kind === 'ms_c2') {
      setActiveComboLabel('C2 · 追蹤星彈齊射');
      state.attackDuration = 0.4;
      soundManager.playMagicCast();
      return;
    }
    if (kind === 'ms_c3') {
      setActiveComboLabel('C3 · 星隕審判光柱');
      state.attackDuration = 0.42;
      soundManager.playMagicCast();
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'ms_c4') {
      setActiveComboLabel('C4 · 月光極光射線');
      state.attackDuration = state.heavyHeld ? 1.75 : 0.72;
      soundManager.playMagicCast();
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'ms_c5') {
      setActiveComboLabel('C5 · 虛空引力黑洞');
      state.attackDuration = 0.48;
      soundManager.playMagicCast();
      soundManager.playSkillBurst();
      return;
    }

    // -----------------------------------------------------------------
    // ④ 血月巨鐮吸血與死神舞步交替
    // -----------------------------------------------------------------
    if (kind === 'bs_c1') {
      setActiveComboLabel('C1 · 血鎖鉤鐮');
      state.attackDuration = 0.44;
      state.currentDamage = 44;
      state.currentReach = 0;
      state.currentRadius = 1.05;
      state.currentIsRadial = true;
      state.currentKnockbackScale = -1.65; // 拉近前方怪物
      state.currentOnHit = (hitX, hitZ) => healRabbit(8, hitX, hitZ);
      slashPivot.rotation.set(0, 0, 0.06);
      soundManager.playSlash(2);
      return;
    }
    if (kind === 'bs_c2') {
      setActiveComboLabel('C2 · 猩紅圓舞旋風');
      state.attackDuration = 0.5;
      state.currentDamage = 58;
      state.currentReach = 4.35;
      state.currentRadius = 0.9;
      state.currentIsRadial = true;
      state.currentKnockbackScale = 1.25;
      state.currentOnHit = (hitX, hitZ) => healRabbit(10, hitX, hitZ);
      slashPivot.rotation.set(0, 0, 0);
      slashPivot2.rotation.set(0, 0, 0.24);
      state.lungeVx = fwdX * 5.2;
      state.lungeVz = fwdZ * 5.2;
      soundManager.playSlash(3);
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'bs_c3' || kind === 'bs_c4') {
      setActiveComboLabel(kind === 'bs_c3' ? 'C3 · 血輪迴旋收割' : 'C4 · 嗜血狂嵐');
      state.attackDuration = 0.52;
      state.currentDamage = kind === 'bs_c3' ? 64 : 72;
      state.currentReach = 4.45;
      state.currentRadius = 0.92;
      state.currentIsRadial = true;
      state.currentKnockbackScale = 1.3;
      state.currentOnHit = (hitX, hitZ) => healRabbit(kind === 'bs_c3' ? 11 : 12, hitX, hitZ);
      slashPivot.rotation.set(0, 0, 0);
      slashPivot2.rotation.set(0, 0, -0.22);
      state.lungeVx = fwdX * 6.4;
      state.lungeVz = fwdZ * 6.4;
      soundManager.playSlash(3);
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'bs_alt_cross') {
      setActiveComboLabel('交替終結 · 幽影瞬步處決');
      state.attackDuration = 0.54;
      state.invulnTimer = Math.max(state.invulnTimer, 0.42);
      state.currentDamage = 70;
      state.currentReach = 4.2;
      state.currentRadius = 0.95;
      state.currentIsRadial = true;
      state.currentKnockbackScale = 1.35;
      state.currentOnHit = (hitX, hitZ) => healRabbit(12, hitX, hitZ);
      slashPivot.rotation.set(0.18, 0, 0.55);
      slashPivot2.rotation.set(0.18, 0, -0.55);
      spawnSkillBurst(state.x, state.y + 0.85, state.z, 0xf43f5e, 18, 7.2, 0.38);
      soundManager.playDodge();
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'bs_c5') {
      setActiveComboLabel('C5 · 血月降臨');
      state.attackDuration = 0.64;
      state.invulnTimer = Math.max(state.invulnTimer, 0.5);
      state.currentDamage = 95;
      state.currentReach = 5.0;
      state.currentRadius = 1.05;
      state.currentIsRadial = true;
      state.currentKnockbackScale = 1.7;
      state.currentOnHit = (hitX, hitZ) => healRabbit(15, hitX, hitZ);
      if (state.grounded) {
        state.grounded = false;
        state.vy = 6.9;
        state.squash = 1.24;
      }
      state.lungeVx = fwdX * 6.5;
      state.lungeVz = fwdZ * 6.5;
      slashPivot.rotation.set(0, 0, 0);
      slashPivot2.rotation.set(0, 0, 0.25);
      soundManager.playSlash(3);
      soundManager.playSkillBurst();
      return;
    }

    // -----------------------------------------------------------------
    // ⑤ 緋紅太刀：納刀居合、高爆破防抜刀斬與次元切裂 (C1 ~ C5)
    // -----------------------------------------------------------------
    if (kind.startsWith('kt_')) {
      state.currentRadius = 0.72;
      state.currentShieldBreakMult = 2.05;
      if (kind === 'kt_c1') {
        const crit = rollKatanaCritDamage(60, 0.58, 1.88);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 96 : 82;
        setActiveComboLabel(crit.isCrit ? 'C1 · 納刀一閃 ⚡會心破防' : 'C1 · 納刀一閃');
        state.attackDuration = 0.35;
        state.currentReach = 3.3;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.3;
        slashPivot.rotation.set(0.06, 0, 0.16);
        soundManager.playKatanaDraw();
        return;
      }
      if (kind === 'kt_c2') {
        const crit = rollKatanaCritDamage(56, 0.58, 1.88);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 88 : 74;
        setActiveComboLabel(crit.isCrit ? 'C2 · 緋紅居合波 ⚡會心' : 'C2 · 緋紅居合波');
        state.attackDuration = 0.37;
        state.currentReach = 3.15;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.25;
        slashPivot.rotation.set(-0.08, 0, -0.28);
        soundManager.playKatanaDraw();
        return;
      }
      if (kind === 'kt_c3') {
        const crit = rollKatanaCritDamage(66, 0.64, 1.92);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 105 : 88;
        state.currentShieldBreakMult = 2.25;
        setActiveComboLabel(crit.isCrit ? 'C3 · 櫻裂破盾居合 ⚡會心破防' : 'C3 · 櫻裂破盾居合');
        state.attackDuration = 0.41;
        state.currentReach = 3.45;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.45;
        slashPivot.rotation.set(0, 0, Math.PI * 0.5);
        soundManager.playKatanaDraw();
        return;
      }
      if (kind === 'kt_c4') {
        const crit = rollKatanaCritDamage(50, 0.66, 1.92);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = 76;
        setActiveComboLabel(crit.isCrit ? 'C4 · 疾風納刀連閃 ⚡會心' : 'C4 · 疾風納刀連閃');
        state.attackDuration = 0.5;
        state.invulnTimer = Math.max(state.invulnTimer, 0.46);
        state.currentReach = 3.25;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.15;
        slashPivot.rotation.set(0.14, 0, 0.42);
        slashPivot2.rotation.set(0.14, 0, -0.42);
        soundManager.playKatanaDraw();
        return;
      }
      // kt_c5
      const crit = rollKatanaCritDamage(88, 0.75, 2.0);
      state.currentIsCrit = crit.isCrit;
      state.currentDamage = crit.damage;
      state.currentPoiseDamage = crit.isCrit ? 120 : 98;
      state.currentShieldBreakMult = 2.35;
      setActiveComboLabel(crit.isCrit ? 'C5 · 緋月次元切裂 ⚡極限會心' : 'C5 · 緋月次元切裂');
      state.attackDuration = 0.58;
      state.invulnTimer = Math.max(state.invulnTimer, 0.64);
      state.currentReach = 3.65;
      state.currentIsRadial = true;
      state.currentKnockbackScale = 1.65;
      slashPivot.rotation.set(0.16, 0, 0.52);
      slashPivot2.rotation.set(-0.16, 0, -0.52);
      soundManager.playKatanaDraw();
      soundManager.playSkillBurst();
      return;
    }

    // -----------------------------------------------------------------
    // ⑥ 星辰獵月弓：騰空後空翻射擊
    // -----------------------------------------------------------------
    const backX = -fwdX;
    const backZ = -fwdZ;
    state.invulnTimer = Math.max(state.invulnTimer, 0.42);
    state.grounded = false;
    state.squash = 1.2;

    if (kind === 'sb_c1') {
      setActiveComboLabel('C1 · 後躍三連矢');
      state.attackDuration = 0.42;
      state.vy = 5.4;
      state.lungeVx = backX * 9.5;
      state.lungeVz = backZ * 9.5;
      soundManager.playBowShoot(1);
    } else if (kind === 'sb_c2') {
      setActiveComboLabel('C2 · 穿雲貫穿光矢');
      state.attackDuration = 0.46;
      state.vy = 6.0;
      state.lungeVx = backX * 10.2;
      state.lungeVz = backZ * 10.2;
      soundManager.playBowShoot(1);
      soundManager.playSkillBurst();
    } else if (kind === 'sb_c3') {
      setActiveComboLabel('C3 · 騰空流星箭雨');
      state.attackDuration = 0.5;
      state.vy = 7.2;
      state.lungeVx = backX * 10.6;
      state.lungeVz = backZ * 10.6;
      soundManager.playBowShoot(1);
      soundManager.playSkillBurst();
    } else if (kind === 'sb_c4') {
      setActiveComboLabel('C4 · 迴旋星環八矢');
      state.attackDuration = 0.54;
      state.vy = 7.6;
      state.lungeVx = backX * 10.0;
      state.lungeVz = backZ * 10.0;
      soundManager.playBowShoot(1);
      soundManager.playSkillBurst();
    } else {
      setActiveComboLabel('C5 · 日蝕軌道光砲');
      state.attackDuration = 0.68;
      state.vy = 8.4;
      state.lungeVx = backX * 11.2;
      state.lungeVz = backZ * 11.2;
      soundManager.playBowShoot(1);
      soundManager.playSkillBurst();
    }
  }

  function resolveNextHeavyFromState(): { kind: HeavyKind; chainStep: number } | null {
    const step = state.lightStep;

    if (currentWeapon === 'greatsword') {
      // 連鎖重擊：於 C2~C5 期間繼續按強攻可追擊至滿段
      if (state.actionMode === 'heavy') {
        if (state.heavyKind === 'gs_c2' && state.heavyChainStep < 3) {
          return { kind: 'gs_c2', chainStep: state.heavyChainStep + 1 };
        }
        if (state.heavyKind === 'gs_c3' && state.heavyChainStep < 3) {
          return { kind: 'gs_c3', chainStep: state.heavyChainStep + 1 };
        }
        if (state.heavyKind === 'gs_c4' && state.heavyChainStep < 3) {
          return { kind: 'gs_c4', chainStep: state.heavyChainStep + 1 };
        }
        if (state.heavyKind === 'gs_c5' && state.heavyChainStep < 4) {
          return { kind: 'gs_c5', chainStep: state.heavyChainStep + 1 };
        }
        return { kind: 'gs_c1', chainStep: 1 };
      }
      if (step === 1) return { kind: 'gs_c2', chainStep: 1 };
      if (step === 2) return { kind: 'gs_c3', chainStep: 1 };
      if (step === 3) return { kind: 'gs_c4', chainStep: 1 };
      if (step >= 4) return { kind: 'gs_c5', chainStep: 1 };
      return { kind: 'gs_c1', chainStep: 1 };
    }

    if (currentWeapon === 'twinblades') {
      if (step === 1) return { kind: 'tb_c2', chainStep: 1 };
      if (step === 2) return { kind: 'tb_c3', chainStep: 1 };
      if (step === 3) return { kind: 'tb_c4', chainStep: 1 };
      if (step >= 4) return { kind: 'tb_c5', chainStep: 1 };
      return { kind: 'tb_c1', chainStep: 1 };
    }

    if (currentWeapon === 'moon_staff') {
      if (step === 1) return { kind: 'ms_c2', chainStep: 1 };
      if (step === 2) return { kind: 'ms_c3', chainStep: 1 };
      if (step === 3) return { kind: 'ms_c4', chainStep: 1 };
      if (step >= 4) return { kind: 'ms_c5', chainStep: 1 };
      return { kind: 'ms_c1', chainStep: 1 };
    }

    if (currentWeapon === 'blood_scythe') {
      // 血月巨鐮：輕→重→輕→重 交替觸發「幽影瞬步處決」
      if (state.scytheAltCount > 0 && state.actionMode === 'light') {
        return { kind: 'bs_alt_cross', chainStep: 1 };
      }
      if (step === 1) {
        state.scytheAltCount = Math.max(1, state.scytheAltCount);
        return { kind: 'bs_c2', chainStep: 1 };
      }
      if (step === 2) {
        state.scytheAltCount = Math.max(1, state.scytheAltCount);
        return { kind: 'bs_c3', chainStep: 1 };
      }
      if (step === 3) {
        state.scytheAltCount = Math.max(1, state.scytheAltCount);
        return { kind: 'bs_c4', chainStep: 1 };
      }
      if (step >= 4) return { kind: 'bs_c5', chainStep: 1 };
      return { kind: 'bs_c1', chainStep: 1 };
    }

    if (currentWeapon === 'katana') {
      if (step === 1) return { kind: 'kt_c2', chainStep: 1 };
      if (step === 2) return { kind: 'kt_c3', chainStep: 1 };
      if (step === 3) return { kind: 'kt_c4', chainStep: 1 };
      if (step >= 4) return { kind: 'kt_c5', chainStep: 1 };
      return { kind: 'kt_c1', chainStep: 1 };
    }

    // 星辰獵月弓
    if (step === 1) return { kind: 'sb_c2', chainStep: 1 };
    if (step === 2) return { kind: 'sb_c3', chainStep: 1 };
    if (step === 3) return { kind: 'sb_c4', chainStep: 1 };
    if (step >= 4) return { kind: 'sb_c5', chainStep: 1 };
    return { kind: 'sb_c1', chainStep: 1 };
  }

  function triggerLightAttack(): boolean {
    soundManager.unlock();
    if (state.hp <= 0 || state.ultKatanaTimer > 0) return false;
    if (state.dodging) {
      state.queuedInput = 'light';
      return true;
    }

    if (state.actionMode === 'idle') {
      if (currentWeapon === 'blood_scythe' && state.comboResetTimer > 0 && state.lastActionWasHeavy) {
        state.scytheAltCount += 1;
        startLightStep(Math.min(4, Math.max(2, state.lightStep + 1)));
        return true;
      }
      const nextStep =
        state.comboResetTimer > 0 && state.lightStep < 4 ? state.lightStep + 1 : 1;
      if (state.comboResetTimer <= 0) {
        state.scytheAltCount = 0;
      }
      startLightStep(nextStep);
      return true;
    }

    const progress = state.attackTimer / Math.max(0.01, state.attackDuration);
    if (progress >= 0.3) {
      if (state.actionMode === 'light' && state.lightStep < 4) {
        state.queuedInput = 'light';
        return true;
      }
      if (currentWeapon === 'starlight_bow' && state.actionMode === 'light') {
        state.queuedInput = 'light';
        return true;
      }
      // 血月巨鐮：強攻進行 >=30% 時按弱攻，緩衝交替「死神舞步」
      if (currentWeapon === 'blood_scythe' && state.actionMode === 'heavy') {
        state.queuedInput = 'light';
        return true;
      }
    }
    return false;
  }

  function triggerHeavyAttack(): boolean {
    soundManager.unlock();
    if (state.hp <= 0 || state.ultKatanaTimer > 0) return false;
    if (state.dodging) {
      state.queuedInput = 'heavy';
      return true;
    }

    if (state.actionMode === 'idle') {
      if (state.comboResetTimer <= 0) {
        state.lightStep = 0;
        state.scytheAltCount = 0;
      }
      const next = resolveNextHeavyFromState();
      if (!next) return false;
      startHeavyAction(next.kind, next.chainStep);
      return true;
    }

    const progress = state.attackTimer / Math.max(0.01, state.attackDuration);
    // 當動作進行超過 30% 時寫入輸入緩衝，於可取消點自動無縫銜接
    if (progress >= 0.3) {
      state.queuedInput = 'heavy';
      return true;
    }
    return false;
  }

  function setHeavyHeld(held: boolean): void {
    state.heavyHeld = held;
    if (
      held &&
      state.actionMode === 'heavy' &&
      state.heavyKind === 'ms_c4' &&
      state.attackDuration < 1.75
    ) {
      state.attackDuration = 1.75;
    }
  }

  function getCurrentComboLabel(): string {
    return state.actionMode !== 'idle' || state.comboLabelTimer > 0 ? state.comboLabel : '';
  }

  function triggerJump(): boolean {
    soundManager.unlock();
    if (state.hp <= 0) return false;
    if (!state.grounded) {
      if (
        state.actionMode === 'idle' &&
        !state.dodging &&
        (state.y - state.currentGroundY > 0.28 || state.vy < 2.5)
      ) {
        state.gliding = !state.gliding;
        if (state.gliding) {
          state.vy = Math.max(state.vy, 1.25);
          state.squash = 1.12;
          state.glideTrailTimer = 0;
          const { trailColor } = resolveTrailColors(state.skinId, state.cloakId);
          spawnSkillBurst(state.x, state.y + 0.85, state.z, trailColor, 8, 3.6, 0.28);
          soundManager.playJump();
        }
        return true;
      }
      return false;
    }
    state.grounded = false;
    state.gliding = false;
    state.vy = 7.4;
    state.squash = 1.24;
    state.earPitchVel += 6.5;
    soundManager.playJump();
    return true;
  }

  function triggerDodge(): boolean {
    soundManager.unlock();
    if (state.hp <= 0) return false;
    if (state.dodging || state.dodgeCooldown > 0) {
      if (!state.dodging && state.dodgeCooldown <= 0.16) {
        state.dodgeBufferTimer = 0.16;
      }
      return false;
    }

    state.dodgeBufferTimer = 0;
    state.dodging = true;
    state.gliding = false;
    state.dodgeTimer = 0;
    state.dodgeCooldown = state.dodgeMaxCooldown;
    state.invulnTimer = Math.max(state.invulnTimer, 0.34);
    state.actionMode = 'idle';
    state.hasSoftLockTarget = false;
    state.queuedInput = null;
    state.inHitWindow = false;
    state.lightStep = 0;
    state.scytheAltCount = 0;
    state.bodyBackflipAngle = 0;
    state.slashActive = false;
    bodyPivot.rotation.x = 0;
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

    const { trailColor } = resolveTrailColors(state.skinId, state.cloakId);
    spawnSkillBurst(state.x, state.y + 0.55, state.z, trailColor, 5, 3.2, 0.24);
    soundManager.playDodge();
    return true;
  }

  function triggerPerfectDodge(threatPos?: THREE.Vector3 | null): boolean {
    if (!triggerDodge()) return false;

    state.invulnTimer = Math.max(state.invulnTimer, 0.65);
    soundManager.playPerfectDodge();
    if (state.awakeningBonuses.perfectDodgeGuaranteedCritCharges > 0) {
      state.perfectDodgeCritCharges = state.awakeningBonuses.perfectDodgeGuaranteedCritCharges;
      state.perfectDodgeCritTimer = 7.0;
      setActiveComboLabel('⚡ 極限閃避 · 緋雷極意蓄勢！');
    } else {
      setActiveComboLabel('⚡ 極限閃避 · 月光反擊');
    }
    spirits.notifyAttackHit(threatPos ?? null);

    // 閃現兩道對應造型／披風色系的月光殘影與月環爆發
    const { trailColor, accentColor } = resolveTrailColors(state.skinId, state.cloakId);
    spawnUltAfterimage(state.x, state.y, state.z, state.facingYaw, trailColor);
    spawnUltAfterimage(
      state.x + state.dodgeDirX * 0.65,
      state.y,
      state.z + state.dodgeDirZ * 0.65,
      state.facingYaw,
      accentColor
    );
    spawnImpactRing(state.x, state.z, trailColor, 0.4, 3.2, 0.34, state.currentGroundY + 0.07);
    spawnSkillBurst(state.x, state.y + 0.9, state.z, accentColor, 16, 6.4, 0.36);

    // 自動朝攻擊來源（或鎖定目標／當前朝向）揮出一道高削韌月光反擊劍氣
    let counterYaw = state.facingYaw;
    if (threatPos) {
      const tdx = threatPos.x - state.x;
      const tdz = threatPos.z - state.z;
      if (tdx * tdx + tdz * tdz > 0.001) {
        counterYaw = Math.atan2(tdx, tdz);
      }
    } else if (state.hasLockedTarget) {
      const ldx = state.lockedTarget.x - state.x;
      const ldz = state.lockedTarget.z - state.z;
      if (ldx * ldx + ldz * ldz > 0.001) {
        counterYaw = Math.atan2(ldx, ldz);
      }
    }
    const cDirX = Math.sin(counterYaw);
    const cDirZ = Math.cos(counterYaw);
    _vec3A.set(state.x + cDirX * 0.9, state.y + 0.9, state.z + cDirZ * 0.9);
    spawnCrescentWave(_vec3A, cDirX, cDirZ, {
      kind: 'crescent_wave',
      damage: 72,
      speed: 25,
      life: 0.56,
      scale: 0.96,
      colorHex: 0x7dd3fc,
      poiseDamage: 65,
      isHeavyOrUlt: true,
      isResonanceWave: true,
    });
    return true;
  }

  function setWeapon(weapon: WeaponId, weaponLevel?: number): void {
    currentWeapon = weapon;
    if (weaponLevel !== undefined && Number.isFinite(weaponLevel)) {
      state.weaponLevel = Math.max(0, Math.floor(weaponLevel));
    }
    syncAwakeningBonuses();
    state.perfectDodgeCritCharges = 0;
    state.perfectDodgeCritTimer = 0;
    setWeaponVisual(weapon);
    syncSlashColorForWeapon(weapon);

    state.actionMode = 'idle';
    state.hasSoftLockTarget = false;
    state.gliding = false;
    state.queuedInput = null;
    state.inHitWindow = false;
    state.lightStep = 0;
    state.comboResetTimer = 0;
    state.comboLabel = '';
    state.comboLabelTimer = 0;
    state.attackTimer = 0;
    state.slashActive = false;
    state.moonOrbs = 0;
    state.scytheAltCount = 0;
    state.lastActionWasHeavy = false;
    state.heavyHeld = false;
    state.ultKatanaTimer = 0;
    state.ultKatanaFlashCount = 0;
    state.currentIsCrit = false;
    state.currentPoiseDamage = 24;
    state.waistYaw = 0;
    state.waistLean = 0;
    state.bodyBackflipAngle = 0;
    bodyPivot.rotation.x = 0;
    slashVfx.visible = false;
    slashVfx2.visible = false;
    swordGroup.rotation.set(0, 0, 0);
  }

  function getCurrentWeapon(): WeaponId {
    return currentWeapon;
  }

  function takeDamage(
    amount: number,
    attackerPos?: THREE.Vector3,
    knockbackSpeed = 9.5
  ): boolean {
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
      state.lungeVx = nx * knockbackSpeed;
      state.lungeVz = nz * knockbackSpeed;
      state.earPitchVel -= 14.0;
      state.earRollVel += 8.0;
    }

    return true;
  }

  function usePotion(): boolean {
    soundManager.unlock();
    if (
      state.potions <= 0 ||
      state.potionCooldown > 0 ||
      state.hp <= 0 ||
      state.hp >= state.maxHp
    ) {
      return false;
    }
    state.potions -= 1;
    state.potionCooldown = state.potionMaxCooldown;
    const healAmount = Math.ceil(state.maxHp * 0.35);
    state.hp = Math.min(state.maxHp, state.hp + healAmount);
    soundManager.playHeal();
    return true;
  }

  function refillPotion(amount = 1): number {
    if (amount <= 0) return 0;
    const prev = state.potions;
    state.potions = Math.min(3, state.potions + Math.floor(amount));
    return state.potions - prev;
  }

  function grantSuperArmor(duration: number): void {
    if (!Number.isFinite(duration) || duration <= 0) return;
    state.invulnTimer = Math.max(state.invulnTimer, duration);
  }

  function spawnUltAfterimage(
    x: number,
    y: number,
    z: number,
    yaw: number,
    colorHex = 0x38bdf8
  ): void {
    let slot: UltAfterimage | null = null;
    for (let i = 0; i < ULT_AFTERIMAGE_POOL_SIZE; i++) {
      const idx = (ultAfterimagePoolCursor + i) % ULT_AFTERIMAGE_POOL_SIZE;
      if (!ultAfterimages[idx].active) {
        slot = ultAfterimages[idx];
        ultAfterimagePoolCursor = (idx + 1) % ULT_AFTERIMAGE_POOL_SIZE;
        break;
      }
    }
    if (!slot) {
      slot = ultAfterimages[ultAfterimagePoolCursor];
      ultAfterimagePoolCursor = (ultAfterimagePoolCursor + 1) % ULT_AFTERIMAGE_POOL_SIZE;
    }
    slot.active = true;
    slot.life = 0.34;
    slot.maxLife = 0.34;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.56;
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.y = yaw;
    slot.mesh.visible = true;
  }

  function spawnUltTwinSlashArcs(): void {
    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);
    for (let k = 0; k < 2; k++) {
      let slot: UltSlashArc | null = null;
      for (let i = 0; i < ULT_SLASH_ARC_POOL_SIZE; i++) {
        const idx = (ultSlashArcPoolCursor + i) % ULT_SLASH_ARC_POOL_SIZE;
        if (!ultSlashArcs[idx].active) {
          slot = ultSlashArcs[idx];
          ultSlashArcPoolCursor = (idx + 1) % ULT_SLASH_ARC_POOL_SIZE;
          break;
        }
      }
      if (!slot) {
        slot = ultSlashArcs[ultSlashArcPoolCursor];
        ultSlashArcPoolCursor = (ultSlashArcPoolCursor + 1) % ULT_SLASH_ARC_POOL_SIZE;
      }
      slot.active = true;
      slot.life = 0.24;
      slot.maxLife = 0.24;
      slot.startScale = 1.35;
      slot.endScale = 2.65;
      slot.mesh.material.color.setHex(k === 0 ? 0x38bdf8 : 0x2dd4bf);
      slot.mesh.material.opacity = 0.92;
      slot.mesh.position.set(
        state.x + fwdX * 0.6,
        state.y + 0.85 + (k === 0 ? 0.12 : -0.08),
        state.z + fwdZ * 0.6
      );
      slot.mesh.rotation.set(
        Math.PI * 0.5 + (Math.random() - 0.5) * 0.8,
        Math.random() * Math.PI * 2,
        (k === 0 ? 1 : -1) * (0.45 + Math.random() * 0.45)
      );
      slot.mesh.scale.setScalar(1.35);
      slot.mesh.visible = true;
    }
  }

  function spawnUltMeteorZone(tx: number, tz: number): void {
    const groundY = state.currentGroundY;
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const group = new THREE.Group();
    const swordGroup = new THREE.Group();

    const bladeGeo = new THREE.BoxGeometry(0.92, 4.6, 0.26);
    const bladeMat = new THREE.MeshBasicMaterial({
      color: 0x6b21a8,
      transparent: true,
      opacity: 0.94,
    });
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.y = 2.5;
    swordGroup.add(blade);
    geometries.push(bladeGeo);
    materials.push(bladeMat);

    const tipGeo = new THREE.ConeGeometry(0.65, 1.35, 4);
    const tipMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tip = new THREE.Mesh(tipGeo, tipMat);
    tip.rotation.x = Math.PI;
    tip.rotation.y = Math.PI * 0.25;
    tip.position.y = -0.38;
    swordGroup.add(tip);
    geometries.push(tipGeo);
    materials.push(tipMat);

    const fullerGeo = new THREE.BoxGeometry(0.24, 4.4, 0.34);
    const fullerMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fuller = new THREE.Mesh(fullerGeo, fullerMat);
    fuller.position.y = 2.55;
    swordGroup.add(fuller);
    geometries.push(fullerGeo);
    materials.push(fullerMat);

    const guardGeo = new THREE.BoxGeometry(2.6, 0.36, 0.56);
    const guard = new THREE.Mesh(guardGeo, fullerMat);
    guard.position.y = 4.75;
    swordGroup.add(guard);
    geometries.push(guardGeo);

    swordGroup.position.set(tx, groundY + 13.5, tz);
    swordGroup.rotation.y = state.facingYaw;
    group.add(swordGroup);

    const ringGeo = new THREE.RingGeometry(5.6, 6.45, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI * 0.5;
    ringMesh.position.set(tx, groundY + 0.08, tz);
    group.add(ringMesh);
    geometries.push(ringGeo);
    materials.push(ringMat);

    const pillarGeo = new THREE.CylinderGeometry(2.8, 4.8, 12.0, 24, 1, true);
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pillarMesh = new THREE.Mesh(pillarGeo, pillarMat);
    pillarMesh.position.set(tx, groundY + 6.0, tz);
    pillarMesh.visible = false;
    group.add(pillarMesh);
    geometries.push(pillarGeo);
    materials.push(pillarMat);

    scene.add(group);
    ultMeteorZones.push({
      group,
      swordGroup,
      ringMesh,
      ringMat,
      pillarMesh,
      pillarMat,
      geometries,
      materials,
      tx,
      groundY,
      tz,
      elapsed: 0,
      slamTime: 0.22,
      duration: 0.95,
      impactDone: false,
    });
  }

  function spawnUltCoronaZone(cx: number, cz: number): void {
    const groundY = state.currentGroundY;
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const group = new THREE.Group();
    group.position.set(cx, groundY, cz);

    const outerGeo = new THREE.CylinderGeometry(3.2, 4.6, 14.0, 28, 1, true);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.position.y = 7.0;
    group.add(outer);
    geometries.push(outerGeo);
    materials.push(outerMat);

    const coreGeo = new THREE.CylinderGeometry(1.35, 2.0, 14.0, 18);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 7.0;
    group.add(core);
    geometries.push(coreGeo);
    materials.push(coreMat);

    const ringGeo1 = new THREE.RingGeometry(0.8, 1.35, 42);
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ringMesh1 = new THREE.Mesh(ringGeo1, ringMat1);
    ringMesh1.rotation.x = -Math.PI * 0.5;
    ringMesh1.position.y = 0.08;
    group.add(ringMesh1);
    geometries.push(ringGeo1);
    materials.push(ringMat1);

    const ringGeo2 = new THREE.RingGeometry(0.6, 1.15, 42);
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ringMesh2 = new THREE.Mesh(ringGeo2, ringMat2);
    ringMesh2.rotation.x = -Math.PI * 0.5;
    ringMesh2.position.y = 0.09;
    group.add(ringMesh2);
    geometries.push(ringGeo2);
    materials.push(ringMat2);

    const orbNodes: THREE.Group[] = [];
    for (let i = 0; i < 4; i++) {
      const orb = new THREE.Group();
      const c = new THREE.Mesh(sharedGeos.orbCore, coreMat);
      const r = new THREE.Mesh(sharedGeos.orbRing, ringMat2);
      orb.add(c);
      orb.add(r);
      orb.position.y = 1.1;
      group.add(orb);
      orbNodes.push(orb);
    }

    scene.add(group);
    ultCoronaZones.push({
      group,
      outerMat,
      coreMat,
      ringMat1,
      ringMat2,
      ringMesh1,
      ringMesh2,
      orbNodes,
      geometries,
      materials,
      x: cx,
      groundY,
      z: cz,
      elapsed: 0,
      duration: 0.92,
      secondBurstDone: false,
    });
  }

  function spawnUltScytheZone(cx: number, cz: number): void {
    const groundY = state.currentGroundY;
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const group = new THREE.Group();
    group.position.set(cx, groundY, cz);

    const geo1 = new THREE.TorusGeometry(4.4, 0.24, 8, 48, Math.PI * 1.65);
    const mat1 = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring1 = new THREE.Mesh(geo1, mat1);
    ring1.rotation.x = Math.PI * 0.5;
    ring1.position.y = 0.95;
    group.add(ring1);
    geometries.push(geo1);
    materials.push(mat1);

    const geo2 = new THREE.TorusGeometry(5.5, 0.18, 8, 48, Math.PI * 1.5);
    const mat2 = new THREE.MeshBasicMaterial({
      color: 0xfda4af,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring2 = new THREE.Mesh(geo2, mat2);
    ring2.rotation.x = Math.PI * 0.5;
    ring2.position.y = 1.12;
    group.add(ring2);
    geometries.push(geo2);
    materials.push(mat2);

    const groundGeo = new THREE.RingGeometry(4.8, 6.0, 48);
    const groundMat = new THREE.MeshBasicMaterial({
      color: 0xe11d48,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const groundRing = new THREE.Mesh(groundGeo, groundMat);
    groundRing.rotation.x = -Math.PI * 0.5;
    groundRing.position.y = 0.08;
    group.add(groundRing);
    geometries.push(groundGeo);
    materials.push(groundMat);

    scene.add(group);
    ultScytheZones.push({
      group,
      ring1,
      ring2,
      groundRing,
      mat1,
      mat2,
      groundMat,
      geometries,
      materials,
      elapsed: 0,
      duration: 0.65,
    });
  }

  function spawnUltStarlightRainZone(cx: number, cz: number): void {
    const groundY = state.currentGroundY;
    const radius = 8.0;
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    const ringGroup = new THREE.Group();
    ringGroup.position.set(cx, groundY + 0.08, cz);

    const outerGeo = new THREE.RingGeometry(radius - 0.35, radius, 54);
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const outer = new THREE.Mesh(outerGeo, outerMat);
    outer.rotation.x = -Math.PI * 0.5;
    ringGroup.add(outer);
    geometries.push(outerGeo);
    materials.push(outerMat);

    const fillGeo = new THREE.CircleGeometry(radius - 0.1, 48);
    const fillMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const fill = new THREE.Mesh(fillGeo, fillMat);
    fill.rotation.x = -Math.PI * 0.5;
    fill.position.y = 0.005;
    ringGroup.add(fill);
    geometries.push(fillGeo);
    materials.push(fillMat);

    scene.add(ringGroup);
    ultStarlightRainZones.push({
      ringGroup,
      outerMat,
      fillMat,
      geometries,
      materials,
      centerX: cx,
      groundY,
      centerZ: cz,
      radius,
      elapsed: 0,
      duration: 1.5,
      spawnedCount: 0,
      totalArrows: 24,
      pulseIndex: 0,
      arrows: [],
    });
  }

  function triggerUltimate(targets?: readonly THREE.Vector3[]): void {
    if (state.hp <= 0) return;
    soundManager.unlock();
    syncCachedTargets(targets);
    grantSuperArmor(1.2);
    state.gliding = false;
    alignAttackFacing(true);
    _vec3A.set(state.x, state.y, state.z);
    spirits.onResonancePulse(_vec3A, targets, state.hasLockedTarget ? state.lockedTarget : null);

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    if (currentWeapon === 'greatsword') {
      setActiveComboLabel('⚡ 無雙奧義 · 月蝕天墜');
      const pt = findNearestForwardPoint(5.2, targets);
      spawnUltMeteorZone(pt.x, pt.z);
      spawnSkillBurst(state.x, state.y + 1.0, state.z, 0xa855f7, 16, 6.2, 0.42);
      soundManager.playSkillBurst();
      return;
    }

    if (currentWeapon === 'twinblades') {
      setActiveComboLabel('⚡ 無雙奧義 · 幻月千影斬');
      state.ultTwinTimer = 0.72;
      state.ultTwinSlashCount = 0;
      state.lungeVx = fwdX * 14.5;
      state.lungeVz = fwdZ * 14.5;
      soundManager.playSkillBurst();
      return;
    }

    if (currentWeapon === 'moon_staff') {
      setActiveComboLabel('⚡ 無雙奧義 · 星辰日冕大爆炸');
      state.moonOrbs = 4;
      spawnUltCoronaZone(state.x, state.z);
      emitRadialPulse(state.x, state.z, 7.5, 195, 1.35, (hx, hz) => {
        spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xfef08a, 8, 5.8, 0.34);
      }, 3, state.currentGroundY, 4.0, undefined, undefined, false, true, false);
      spawnImpactRing(state.x, state.z, 0xfacc15, 0.8, 7.5, 0.44, state.currentGroundY + 0.08);
      spawnImpactRing(state.x, state.z, 0x38bdf8, 0.6, 6.4, 0.38, state.currentGroundY + 0.085);
      soundManager.playMagicCast();
      soundManager.playSkillBurst();
      return;
    }

    if (currentWeapon === 'blood_scythe') {
      setActiveComboLabel('⚡ 無雙奧義 · 猩紅死神圓舞');
      state.ultScytheTimer = 0.56;
      state.ultScytheSecondDone = false;
      state.ultScytheHealTotal = 0;
      const healPerEnemy = Math.ceil(state.maxHp * 0.08);
      const maxHeal = Math.ceil(state.maxHp * 0.4);
      spawnUltScytheZone(state.x, state.z);
      emitRadialPulse(state.x, state.z, 6.0, 125, 1.25, (hx, hz) => {
        spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xf43f5e, 10, 6.2, 0.36);
        if (state.ultScytheHealTotal < maxHeal && state.hp > 0) {
          const add = Math.min(healPerEnemy, maxHeal - state.ultScytheHealTotal);
          state.ultScytheHealTotal += add;
          state.hp = Math.min(state.maxHp, state.hp + add);
          spawnSkillBurst(state.x, state.y + 1.0, state.z, 0x34d399, 6, 3.8, 0.32);
          soundManager.playHeal();
        }
      }, 3, state.currentGroundY, undefined, undefined, undefined, false, true, false);
      soundManager.playSlash(3);
      soundManager.playSkillBurst();
      return;
    }

    if (currentWeapon === 'katana') {
      setActiveComboLabel('⚡ 無雙奧義 · 居合連續閃斬');
      // 約 0.2 秒收刀蓄力與全程無敵，免除施放期間受擊中斷
      state.invulnTimer = Math.max(state.invulnTimer, 1.15);
      grantSuperArmor(1.15);
      state.actionMode = 'idle';
      state.queuedInput = null;
      state.inHitWindow = false;
      state.slashActive = false;
      state.lungeVx = 0;
      state.lungeVz = 0;
      slashVfx.visible = false;
      slashVfx2.visible = false;

      state.ultKatanaTimer = 1.0;
      state.ultKatanaFlashCount = 0;
      state.ultKatanaOriginX = state.x;
      state.ultKatanaOriginZ = state.z;
      state.ultKatanaBaseYaw = state.facingYaw;
      state.ultKatanaFinaleDone = false;

      // 篩選前方扇形範圍內（半角 ~75°、距離 <= 11）之敵人作為連續瞬閃目標
      ultKatanaTargets.length = 0;
      const baseFwdX = Math.sin(state.ultKatanaBaseYaw);
      const baseFwdZ = Math.cos(state.ultKatanaBaseYaw);
      if (targets && targets.length > 0) {
        const fallbackTargets: THREE.Vector3[] = [];
        for (let i = 0; i < targets.length; i++) {
          const tgt = targets[i];
          const dx = tgt.x - state.x;
          const dz = tgt.z - state.z;
          const dSq = dx * dx + dz * dz;
          if (dSq <= 11.2 * 11.2) {
            const d = Math.sqrt(dSq);
            const dot = d > 0.1 ? (dx * baseFwdX + dz * baseFwdZ) / d : 1;
            if (dot >= 0.25) {
              ultKatanaTargets.push(tgt.clone());
            } else if (d <= 4.5) {
              fallbackTargets.push(tgt.clone());
            }
          }
        }
        if (ultKatanaTargets.length === 0 && fallbackTargets.length > 0) {
          ultKatanaTargets.push(...fallbackTargets);
        }
        ultKatanaTargets.sort((a, b) => {
          const da = (a.x - state.x) ** 2 + (a.z - state.z) ** 2;
          const db = (b.x - state.x) ** 2 + (b.z - state.z) ** 2;
          return da - db;
        });
        if (ultKatanaTargets.length > 8) {
          ultKatanaTargets.length = 8;
        }
      }

      // 收刀蓄力腳下緋紅衝擊環（+0.08 錯開地面，搭配 polygonOffset 防閃爍）
      spawnImpactRing(state.x, state.z, 0xe11d48, 0.45, 5.4, 0.34, state.currentGroundY + 0.08);
      spawnSkillBurst(state.x, state.y + 0.72, state.z, 0xfb7185, 18, 5.8, 0.36);
      soundManager.playKatanaDraw();
      return;
    }

    // starlight_bow — 流星群星箭雨
    setActiveComboLabel('⚡ 無雙奧義 · 流星群星箭雨');
    if (state.grounded) {
      state.grounded = false;
      state.vy = 9.2;
      state.squash = 1.28;
    }
    const muzzle = new THREE.Vector3(state.x, state.y + 1.15, state.z);
    for (let s = -1; s <= 1; s++) {
      spawnSignalArrow(new THREE.Vector3(muzzle.x + s * 0.25, muzzle.y, muzzle.z));
    }
    const pt = findNearestForwardPoint(5.2, targets);
    spawnUltStarlightRainZone(pt.x, pt.z);
    soundManager.playBowShoot(1.0);
    soundManager.playSkillBurst();
  }

  function heal(amount: number): number {
    if (state.hp <= 0 || amount <= 0) return 0;
    const prev = state.hp;
    state.hp = Math.min(state.maxHp, state.hp + amount);
    spawnSkillBurst(state.x, state.y + 1.0, state.z, 0x34d399, 14, 4.4, 0.4);
    soundManager.playHeal();
    return state.hp - prev;
  }

  function getHealthState(): PlayerHealthState {
    return {
      hp: state.hp,
      maxHp: state.maxHp,
      potions: state.potions,
      isDead: state.hp <= 0,
    };
  }

  function findNearestForwardPoint(
    defaultDist: number,
    targets?: readonly THREE.Vector3[]
  ): { x: number; z: number } {
    if (state.hasLockedTarget) {
      return { x: state.lockedTarget.x, z: state.lockedTarget.z };
    }
    if (state.hasSoftLockTarget) {
      return { x: state.softLockTarget.x, z: state.softLockTarget.z };
    }
    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);
    let px = state.x + fwdX * defaultDist;
    let pz = state.z + fwdZ * defaultDist;
    if (targets && targets.length > 0) {
      let bestDist = 10.5;
      for (let k = 0; k < targets.length; k++) {
        const tgt = targets[k];
        const dx = tgt.x - state.x;
        const dz = tgt.z - state.z;
        const d = Math.hypot(dx, dz);
        if (d < bestDist) {
          const dot = d > 0.01 ? (dx * fwdX + dz * fwdZ) / d : 1;
          if (dot > 0.15) {
            bestDist = d;
            px = tgt.x;
            pz = tgt.z;
          }
        }
      }
    }
    return { x: px, z: pz };
  }

  function updateProjectilesAndZones(dt: number, targets?: readonly THREE.Vector3[]): void {
    // 1. 飛行道具（魔彈、光箭、貫穿矢、月牙波、雙刀氣刃、信號箭）
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      if (p.consumed || p.life <= 0) {
        if (
          p.kind === 'starlight_arrow' ||
          p.kind === 'piercing_arrow' ||
          p.kind === 'signal_arrow'
        ) {
          releaseArrowMesh(p.mesh);
        } else {
          scene.remove(p.mesh);
        }
        projectiles.splice(i, 1);
        continue;
      }

      p.life -= dt;
      if (p.life <= 0) {
        if (p.kind === 'signal_arrow') {
          spawnSkillBurst(p.pos.x, p.pos.y, p.pos.z, 0xfacc15, 16, 6.2, 0.36);
        }
        if (
          p.kind === 'starlight_arrow' ||
          p.kind === 'piercing_arrow' ||
          p.kind === 'signal_arrow'
        ) {
          releaseArrowMesh(p.mesh);
        } else {
          scene.remove(p.mesh);
        }
        projectiles.splice(i, 1);
        continue;
      }

      p.prevPos.copy(p.pos);

      if (p.homing) {
        let nearest: THREE.Vector3 | null = null;
        if (state.hasLockedTarget) {
          const ldx = state.lockedTarget.x - p.pos.x;
          const ldz = state.lockedTarget.z - p.pos.z;
          if (ldx * ldx + ldz * ldz <= 24 * 24) {
            nearest = state.lockedTarget;
          }
        }
        if (!nearest && targets && targets.length > 0) {
          let nearestDistSq = 18 * 18;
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
        }
        if (nearest) {
          const curYaw = Math.atan2(p.vx, p.vz);
          const desiredYaw = Math.atan2(nearest.x - p.pos.x, nearest.z - p.pos.z);
          const nextYaw = lerpAngle(curYaw, desiredYaw, Math.min(1, 6.2 * dt));
          p.vx = Math.sin(nextYaw) * p.speed;
          p.vz = Math.cos(nextYaw) * p.speed;
          if (p.kind === 'starlight_arrow') {
            p.mesh.rotation.y = nextYaw;
          }
        }
      }

      p.pos.x += p.vx * dt;
      p.pos.y += p.vy * dt;
      p.pos.z += p.vz * dt;
      p.mesh.position.copy(p.pos);

      if (p.kind === 'magic_orb') {
        p.mesh.rotation.y += dt * 7.5;
        p.mesh.rotation.x += dt * 4.2;
      } else if (p.kind === 'crescent_wave' || p.kind === 'twin_wave') {
        const lifeRatio = p.life / p.maxLife;
        const scaleBoost = 1.0 + (1 - lifeRatio) * 0.32;
        p.mesh.scale.set(scaleBoost, 1, scaleBoost);
      }

      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = p.kind === 'starlight_arrow' || p.kind === 'piercing_arrow' ? 0.03 : 0.045;
        spawnSkillBurst(p.pos.x, p.pos.y, p.pos.z, p.trailColor, 1, 1.4, 0.16);
      }

      if (p.kind === 'crescent_wave' || p.kind === 'twin_wave') {
        const len = Math.hypot(p.vx, p.vz) || 1;
        const dirX = p.vx / len;
        const dirZ = p.vz / len;
        const rightX = dirZ;
        const rightZ = -dirX;
        const halfW = p.kind === 'twin_wave' ? 0.85 : 1.4;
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

    // 2. 【星隕審判光柱】
    for (let i = starfallZones.length - 1; i >= 0; i--) {
      const z = starfallZones[i];
      z.elapsed += dt;
      const t = Math.min(1, z.elapsed / z.duration);

      const pulseTimes = [0.05, 0.3, 0.56, 0.82];
      while (z.pulseIndex < pulseTimes.length && t >= pulseTimes[z.pulseIndex]) {
        z.pulseIndex += 1;
        emitRadialPulse(z.x, z.z, 3.55, 34 + z.bonusDamage, 0.7, undefined, 3, z.groundY);
        spawnImpactRing(z.x, z.z, 0xc084fc, 0.55, 3.5, 0.28, z.groundY + 0.05);
        spawnSkillBurst(z.x, z.groundY + 1.1, z.z, 0xe9d5ff, 10, 6.2, 0.34);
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

    // 3. 【虛空引力黑洞】吸引聚集後大引爆
    for (let i = blackHoleZones.length - 1; i >= 0; i--) {
      const bh = blackHoleZones[i];
      bh.elapsed += dt;
      bh.mesh.rotation.y += dt * 5.2;

      if (!bh.detonated) {
        bh.pullTickTimer -= dt;
        const shrink = 1.0 - Math.sin(bh.elapsed * 18) * 0.12;
        bh.mesh.scale.setScalar(shrink);

        if (bh.pullTickTimer <= 0) {
          bh.pullTickTimer = 0.2;
          // 負數 knockbackScale 將半徑 5.2 內怪物強力吸向黑洞中心
          emitRadialPulse(bh.x, bh.z, 5.2, 16, -1.15, (hx, hz) => {
            spawnSkillBurst(hx, bh.groundY + 0.9, hz, 0xc084fc, 4, 3.2, 0.2);
          }, 3, bh.groundY);
          spawnImpactRing(bh.x, bh.z, 0x9333ea, 4.4, 0.7, 0.22, bh.groundY + 0.05);
        }

        if (bh.elapsed >= bh.pullDuration) {
          bh.detonated = true;
          emitRadialPulse(bh.x, bh.z, 4.8, 96 + bh.bonusDamage, 1.9, (hx, hz) => {
            spawnSkillBurst(hx, bh.groundY + 1.0, hz, 0xe9d5ff, 12, 7.2, 0.36);
          }, 3, bh.groundY);
          spawnImpactRing(bh.x, bh.z, 0xc084fc, 0.5, 5.0, 0.38, bh.groundY + 0.05);
          spawnSkillBurst(bh.x, bh.groundY + 1.0, bh.z, 0xf3e8ff, 28, 9.5, 0.45);
          soundManager.playBossSlam();
        }
      } else {
        const postT = (bh.elapsed - bh.pullDuration) / 0.25;
        const fade = Math.max(0, 1 - postT);
        bh.mesh.scale.setScalar(1.0 + postT * 1.4);
        bh.coreMat.opacity = 0.9 * fade;
        bh.diskMat.opacity = 0.8 * fade;
        bh.outerRingMat.opacity = 0.9 * fade;

        if (postT >= 1) {
          scene.remove(bh.mesh);
          bh.coreMat.dispose();
          bh.diskMat.dispose();
          bh.outerRingMat.dispose();
          blackHoleZones.splice(i, 1);
        }
      }
    }

    // 4. 【月光極光射線 / 日蝕軌道光砲】連續貫穿光束
    for (let i = beamZones.length - 1; i >= 0; i--) {
      const bm = beamZones[i];
      bm.elapsed += dt;
      bm.tickTimer -= dt;

      if (bm.tickTimer <= 0) {
        bm.tickTimer = 0.14;
        bm.hitbox.attackId = allocAttackId();
      }

      const pulse = 0.88 + Math.sin(bm.elapsed * 32) * 0.14;
      bm.mesh.scale.set(pulse, pulse, 1);

      const fade =
        bm.elapsed < 0.08
          ? bm.elapsed / 0.08
          : bm.elapsed > bm.duration - 0.12
            ? Math.max(0, (bm.duration - bm.elapsed) / 0.12)
            : 1;
      bm.outerMat.opacity = 0.68 * fade;
      bm.coreMat.opacity = 0.95 * fade;

      if (bm.elapsed >= bm.duration) {
        scene.remove(bm.mesh);
        bm.outerMat.dispose();
        bm.coreMat.dispose();
        if (state.beamZoneRef === bm) {
          state.beamZoneRef = null;
        }
        beamZones.splice(i, 1);
      }
    }

    // 5. 【流星箭雨】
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

          const arrowMesh = acquireArrowMesh(1.14);
          arrowMesh.position.set(ax, zone.groundY + 10.5, az);
          arrowMesh.rotation.x = Math.PI * 0.5;
          scene.add(arrowMesh);

          zone.arrows.push({
            mesh: arrowMesh,
            x: ax,
            y: zone.groundY + 10.5,
            z: az,
            vy: -38.0,
          });
        }
      }

      for (let j = zone.arrows.length - 1; j >= 0; j--) {
        const a = zone.arrows[j];
        a.y += a.vy * dt;
        a.mesh.position.y = a.y;
        if (a.y <= zone.groundY + 0.18) {
          releaseArrowMesh(a.mesh);
          zone.arrows.splice(j, 1);
          spawnSkillBurst(a.x, zone.groundY + 0.28, a.z, 0xfacc15, 8, 5.2, 0.25);
          spawnImpactRing(a.x, a.z, 0xfef08a, 0.28, 1.85, 0.22, zone.groundY + 0.05);
          emitRadialPulse(a.x, a.z, 2.6, 16, 0.24, undefined, 3, zone.groundY);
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

    // 6. 戰技粒子與地面衝擊環（物件池複用）
    for (let i = 0; i < skillParticles.length; i++) {
      const sp = skillParticles[i];
      if (!sp.active) continue;
      sp.life -= dt;
      if (sp.life <= 0) {
        sp.active = false;
        sp.mesh.visible = false;
        continue;
      }
      sp.vy -= 12 * dt;
      sp.mesh.position.x += sp.vx * dt;
      sp.mesh.position.y = Math.max(state.currentGroundY + 0.04, sp.mesh.position.y + sp.vy * dt);
      sp.mesh.position.z += sp.vz * dt;
      const r = sp.life / sp.maxLife;
      sp.mesh.scale.setScalar(r);
      sp.mesh.material.opacity = r;
    }

    for (let i = 0; i < impactRings.length; i++) {
      const ir = impactRings[i];
      if (!ir.active) continue;
      ir.life -= dt;
      if (ir.life <= 0) {
        ir.active = false;
        ir.mesh.visible = false;
        continue;
      }
      const p = 1 - ir.life / ir.maxLife;
      ir.mesh.scale.setScalar(THREE.MathUtils.lerp(ir.startScale, ir.endScale, p));
      ir.mesh.material.opacity = (1 - p) * 0.86;
    }

    // 7. 無雙大招 3D 特效更新與自動釋放記憶體
    for (let i = ultMeteorZones.length - 1; i >= 0; i--) {
      const m = ultMeteorZones[i];
      m.elapsed += dt;
      if (!m.impactDone) {
        const dropT = Math.min(1, m.elapsed / m.slamTime);
        m.swordGroup.position.y = THREE.MathUtils.lerp(m.groundY + 13.5, m.groundY + 0.4, dropT * dropT);
        m.ringMat.opacity = 0.5 + Math.sin(m.elapsed * 28) * 0.3;
        if (m.elapsed >= m.slamTime) {
          m.impactDone = true;
          m.swordGroup.position.y = m.groundY + 0.4;
          m.pillarMesh.visible = true;
          emitRadialPulse(m.tx, m.tz, 6.5, 220, 2.3, (hx, hz) => {
            spawnSkillBurst(hx, m.groundY + 0.9, hz, 0xfacc15, 10, 6.6, 0.36);
          }, 3, m.groundY, undefined, undefined, undefined, false, true, true);
          spawnImpactRing(m.tx, m.tz, 0xa855f7, 0.8, 6.5, 0.44, m.groundY + 0.08);
          spawnImpactRing(m.tx, m.tz, 0xfacc15, 0.5, 5.4, 0.38, m.groundY + 0.085);
          spawnSkillBurst(m.tx, m.groundY + 0.9, m.tz, 0xfacc15, 26, 10.2, 0.46);
          spawnSkillBurst(m.tx, m.groundY + 0.9, m.tz, 0xa855f7, 22, 9.0, 0.44);
          soundManager.playBossSlam();
        }
      } else {
        const postT = Math.min(1, (m.elapsed - m.slamTime) / Math.max(0.01, m.duration - m.slamTime));
        const fade = 1 - postT;
        m.pillarMat.opacity = 0.65 * fade;
        m.pillarMesh.scale.set(1 + postT * 0.85, 1, 1 + postT * 0.85);
        m.ringMat.opacity = 0.78 * fade;
        for (let k = 0; k < m.materials.length; k++) {
          const mat = m.materials[k];
          if (mat !== m.pillarMat && mat !== m.ringMat) {
            mat.opacity = 0.95 * fade;
          }
        }
      }
      if (m.elapsed >= m.duration) {
        scene.remove(m.group);
        for (let g = 0; g < m.geometries.length; g++) m.geometries[g].dispose();
        for (let mt = 0; mt < m.materials.length; mt++) m.materials[mt].dispose();
        ultMeteorZones.splice(i, 1);
      }
    }

    for (let i = 0; i < ultSlashArcs.length; i++) {
      const a = ultSlashArcs[i];
      if (!a.active) continue;
      a.life -= dt;
      if (a.life <= 0) {
        a.active = false;
        a.mesh.visible = false;
        continue;
      }
      const p = 1 - a.life / a.maxLife;
      a.mesh.scale.setScalar(THREE.MathUtils.lerp(a.startScale, a.endScale, p));
      a.mesh.material.opacity = (1 - p) * 0.92;
    }

    for (let i = 0; i < ultAfterimages.length; i++) {
      const af = ultAfterimages[i];
      if (!af.active) continue;
      af.life -= dt;
      if (af.life <= 0) {
        af.active = false;
        af.mesh.visible = false;
        continue;
      }
      af.mat.opacity = (af.life / af.maxLife) * 0.56;
    }

    for (let i = ultCoronaZones.length - 1; i >= 0; i--) {
      const c = ultCoronaZones[i];
      c.elapsed += dt;
      const t = Math.min(1, c.elapsed / c.duration);
      const fade = t < 0.15 ? t / 0.15 : Math.max(0, 1 - (t - 0.15) / 0.85);
      if (!c.secondBurstDone && c.elapsed >= 0.18) {
        c.secondBurstDone = true;
        emitRadialPulse(c.x, c.z, 7.5, 85, 1.0, undefined, 3, c.groundY, 4.0, undefined, undefined, false, true, true);
        spawnSkillBurst(c.x, c.groundY + 1.2, c.z, 0xfef08a, 24, 9.6, 0.44);
      }
      c.group.rotation.y += dt * 3.8;
      c.outerMat.opacity = 0.72 * fade;
      c.coreMat.opacity = 0.92 * fade;
      c.ringMat1.opacity = 0.9 * fade;
      c.ringMat2.opacity = 0.86 * fade;
      c.ringMesh1.scale.setScalar(1 + t * 5.2);
      c.ringMesh2.scale.setScalar(1 + t * 4.4);
      const orbR = 0.9 + t * 6.4;
      for (let k = 0; k < c.orbNodes.length; k++) {
        const ang = (k / 4) * Math.PI * 2 + c.elapsed * 5.0;
        c.orbNodes[k].position.set(Math.cos(ang) * orbR, 1.1 + t * 1.4, Math.sin(ang) * orbR);
      }
      if (c.elapsed >= c.duration) {
        scene.remove(c.group);
        for (let g = 0; g < c.geometries.length; g++) c.geometries[g].dispose();
        for (let mt = 0; mt < c.materials.length; mt++) c.materials[mt].dispose();
        ultCoronaZones.splice(i, 1);
      }
    }

    for (let i = ultScytheZones.length - 1; i >= 0; i--) {
      const sc = ultScytheZones[i];
      sc.elapsed += dt;
      const t = Math.min(1, sc.elapsed / sc.duration);
      const fade = 1 - t;
      sc.ring1.rotation.z += dt * 16.0;
      sc.ring2.rotation.z -= dt * 19.0;
      sc.ring1.scale.setScalar(0.75 + t * 0.55);
      sc.ring2.scale.setScalar(0.7 + t * 0.45);
      sc.groundRing.scale.setScalar(0.72 + t * 0.38);
      sc.mat1.opacity = 0.92 * fade;
      sc.mat2.opacity = 0.88 * fade;
      sc.groundMat.opacity = 0.82 * fade;
      if (sc.elapsed >= sc.duration) {
        scene.remove(sc.group);
        for (let g = 0; g < sc.geometries.length; g++) sc.geometries[g].dispose();
        for (let mt = 0; mt < sc.materials.length; mt++) sc.materials[mt].dispose();
        ultScytheZones.splice(i, 1);
      }
    }

    for (let i = ultStarlightRainZones.length - 1; i >= 0; i--) {
      const rz = ultStarlightRainZones[i];
      rz.elapsed += dt;

      if (rz.elapsed <= rz.duration) {
        const interval = rz.duration / rz.totalArrows;
        while (rz.spawnedCount < rz.totalArrows && rz.elapsed >= rz.spawnedCount * interval) {
          rz.spawnedCount += 1;
          const ang = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * (rz.radius * 0.92);
          const ax = rz.centerX + Math.cos(ang) * rad;
          const az = rz.centerZ + Math.sin(ang) * rad;
          const arrowMesh = buildArrowMesh(1.32);
          const beamShaft = new THREE.Mesh(sharedGeos.ultArrowBeamShaft, sharedMats.arrowShaft);
          beamShaft.position.y = -0.5;
          arrowMesh.add(beamShaft);
          arrowMesh.position.set(ax, rz.groundY + 13.0, az);
          arrowMesh.rotation.x = Math.PI * 0.5;
          scene.add(arrowMesh);
          rz.arrows.push({ mesh: arrowMesh, x: ax, y: rz.groundY + 13.0, z: az, vy: -42.0 });
        }

        const pulseTimes = [0.15, 0.4, 0.65, 0.9, 1.15, 1.4];
        while (rz.pulseIndex < pulseTimes.length && rz.elapsed >= pulseTimes[rz.pulseIndex]) {
          rz.pulseIndex += 1;
          emitRadialPulse(rz.centerX, rz.centerZ, rz.radius, 38, 0.25, undefined, 3, rz.groundY, undefined, undefined, undefined, false, true, rz.pulseIndex === pulseTimes.length);
          soundManager.playBowShoot(0.55);
        }
      }

      for (let j = rz.arrows.length - 1; j >= 0; j--) {
        const a = rz.arrows[j];
        a.y += a.vy * dt;
        a.mesh.position.y = a.y;
        if (a.y <= rz.groundY + 0.18) {
          scene.remove(a.mesh);
          rz.arrows.splice(j, 1);
          spawnSkillBurst(a.x, rz.groundY + 0.3, a.z, 0xfacc15, 6, 5.0, 0.24);
          spawnImpactRing(a.x, a.z, 0x38bdf8, 0.3, 1.9, 0.2, rz.groundY + 0.08);
        }
      }

      const ringFade =
        rz.elapsed < rz.duration ? 1 : Math.max(0, 1 - (rz.elapsed - rz.duration) / 0.35);
      rz.outerMat.opacity = 0.88 * ringFade;
      rz.fillMat.opacity = (0.14 + Math.sin(rz.elapsed * 16) * 0.04) * ringFade;

      if (rz.elapsed >= rz.duration + 0.35 && rz.arrows.length === 0) {
        scene.remove(rz.ringGroup);
        for (let g = 0; g < rz.geometries.length; g++) rz.geometries[g].dispose();
        for (let mt = 0; mt < rz.materials.length; mt++) rz.materials[mt].dispose();
        ultStarlightRainZones.splice(i, 1);
      }
    }

    for (let i = 0; i < ultKatanaSlashes.length; i++) {
      const ks = ultKatanaSlashes[i];
      if (!ks.active) continue;
      ks.life -= dt;
      if (ks.life <= 0) {
        ks.active = false;
        ks.group.visible = false;
        continue;
      }
      const p = 1 - ks.life / ks.maxLife;
      const sx = THREE.MathUtils.lerp(ks.startScaleX, ks.endScaleX, p);
      ks.group.scale.set(sx, sx, 1 + p * 0.25);
      const fade = Math.pow(1 - p, 1.45);
      ks.outerMat.opacity = 0.92 * fade;
      ks.coreMat.opacity = 0.98 * fade;
    }
  }

  function update(
    delta: number,
    moveInput: MoveInput,
    cameraYaw: number,
    lockedTargetPos?: THREE.Vector3 | readonly THREE.Vector3[] | null,
    groundY: number | readonly THREE.Vector3[] = 0,
    targetsArg?: readonly THREE.Vector3[]
  ): void {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    if (dt <= 0) return;
    state.elapsed += dt;
    const elapsed = state.elapsed;

    const isLockedArray = Array.isArray(lockedTargetPos);
    const resolvedLockedPos = isLockedArray ? null : (lockedTargetPos as THREE.Vector3 | null | undefined);
    const isGroundArray = Array.isArray(groundY);
    const resolvedGroundY = isGroundArray ? 0 : (groundY as number);
    const targets =
      targetsArg ??
      (isGroundArray
        ? (groundY as readonly THREE.Vector3[])
        : isLockedArray
          ? (lockedTargetPos as readonly THREE.Vector3[])
          : undefined);
    state.currentGroundY = resolvedGroundY;
    state.lastCameraYaw = cameraYaw;
    syncCachedTargets(targets);

    if (resolvedLockedPos) {
      state.hasLockedTarget = true;
      state.lockedTarget.copy(resolvedLockedPos);
      state.hasSoftLockTarget = false;
    } else {
      state.hasLockedTarget = false;
    }

    if (state.hasSoftLockTarget) {
      if (
        state.hp <= 0 ||
        state.dodging ||
        (state.actionMode === 'idle' && state.ultTwinTimer <= 0 && state.ultKatanaTimer <= 0)
      ) {
        state.hasSoftLockTarget = false;
      } else {
        let tracked: THREE.Vector3 | null = null;
        let bestTrackDistSq = 2.8 * 2.8;
        for (let i = 0; i < cachedTargetsCount; i++) {
          const tgt = cachedTargetsPool[i];
          const dx = tgt.x - state.softLockTarget.x;
          const dz = tgt.z - state.softLockTarget.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestTrackDistSq) {
            bestTrackDistSq = dSq;
            tracked = tgt;
          }
        }
        if (tracked) {
          state.softLockTarget.copy(tracked);
        } else {
          state.hasSoftLockTarget = false;
        }
      }
    }

    frameAoEPulses.length = 0;

    state.x = root.position.x;
    state.z = root.position.z;

    if (state.dodgeCooldown > 0) {
      state.dodgeCooldown = Math.max(0, state.dodgeCooldown - dt);
    }
    if (state.dodgeBufferTimer > 0) {
      state.dodgeBufferTimer = Math.max(0, state.dodgeBufferTimer - dt);
      if (!state.dodging && state.dodgeCooldown <= 0) {
        state.dodgeBufferTimer = 0;
        triggerDodge();
      }
    }
    if (state.potionCooldown > 0) {
      state.potionCooldown = Math.max(0, state.potionCooldown - dt);
    }
    if (state.invulnTimer > 0) {
      state.invulnTimer = Math.max(0, state.invulnTimer - dt);
    }
    if (state.skyBuffTimer > 0) {
      state.skyBuffTimer = Math.max(0, state.skyBuffTimer - dt);
    }
    if (state.perfectDodgeCritTimer > 0) {
      state.perfectDodgeCritTimer = Math.max(0, state.perfectDodgeCritTimer - dt);
      if (state.perfectDodgeCritTimer <= 0) {
        state.perfectDodgeCritCharges = 0;
      }
    }

    // 雙刀無雙：幻月千影斬（連續 6 段高頻斬擊＋殘影突進）
    if (state.ultTwinTimer > 0) {
      const prevElapsed = 0.72 - state.ultTwinTimer;
      state.ultTwinTimer = Math.max(0, state.ultTwinTimer - dt);
      const ultElapsed = 0.72 - state.ultTwinTimer;
      if (state.hasLockedTarget) {
        const ldx = state.lockedTarget.x - state.x;
        const ldz = state.lockedTarget.z - state.z;
        if (ldx * ldx + ldz * ldz > 0.0004) {
          state.facingYaw = lerpAngle(state.facingYaw, Math.atan2(ldx, ldz), 1 - Math.exp(-16 * dt));
        }
      } else if (state.hasSoftLockTarget) {
        const sdx = state.softLockTarget.x - state.x;
        const sdz = state.softLockTarget.z - state.z;
        if (sdx * sdx + sdz * sdz > 0.0004) {
          const targetYaw = Math.atan2(sdx, sdz);
          if (Math.abs(wrapAngleDiff(state.facingYaw, targetYaw)) <= Math.PI * 0.65) {
            state.facingYaw = lerpAngle(state.facingYaw, targetYaw, 1 - Math.exp(-14 * dt));
          }
        }
      }
      const dashSpd = ultElapsed < 0.45 ? 14.0 : 5.5;
      state.x += Math.sin(state.facingYaw) * dashSpd * dt;
      state.z += Math.cos(state.facingYaw) * dashSpd * dt;

      const slashTimes = [0.02, 0.13, 0.24, 0.35, 0.46, 0.58];
      while (
        state.ultTwinSlashCount < slashTimes.length &&
        ultElapsed >= slashTimes[state.ultTwinSlashCount]
      ) {
        state.ultTwinSlashCount += 1;
        emitRadialPulse(state.x, state.z, 4.8, 42, 0.35, (hx, hz) => {
          spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0x38bdf8, 6, 4.8, 0.24);
        }, 3, state.currentGroundY, undefined, undefined, undefined, false, true, state.ultTwinSlashCount === slashTimes.length);
        spawnUltTwinSlashArcs();
        spawnUltAfterimage(state.x, state.y, state.z, state.facingYaw);
        spawnImpactRing(state.x, state.z, 0x2dd4bf, 0.6, 4.8, 0.24, state.currentGroundY + 0.08);
        soundManager.playTwinSlash(((state.ultTwinSlashCount - 1) % 3) + 1);
      }
      if (prevElapsed < 0.72 && state.ultTwinTimer <= 0) {
        state.waistYaw = 0;
      }
    }

    // 血月巨鐮無雙：猩紅死神圓舞（第 2 段 360° 血刃風暴＋吸血）
    if (state.ultScytheTimer > 0) {
      state.ultScytheTimer = Math.max(0, state.ultScytheTimer - dt);
      const scytheElapsed = 0.56 - state.ultScytheTimer;
      if (!state.ultScytheSecondDone && scytheElapsed >= 0.26) {
        state.ultScytheSecondDone = true;
        const healPerEnemy = Math.ceil(state.maxHp * 0.08);
        const maxHeal = Math.ceil(state.maxHp * 0.4);
        emitRadialPulse(state.x, state.z, 6.0, 125, 1.45, (hx, hz) => {
          spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xf43f5e, 10, 6.4, 0.36);
          if (state.ultScytheHealTotal < maxHeal && state.hp > 0) {
            const add = Math.min(healPerEnemy, maxHeal - state.ultScytheHealTotal);
            state.ultScytheHealTotal += add;
            state.hp = Math.min(state.maxHp, state.hp + add);
            spawnSkillBurst(state.x, state.y + 1.0, state.z, 0x34d399, 6, 3.8, 0.32);
            soundManager.playHeal();
          }
        }, 3, state.currentGroundY, undefined, undefined, undefined, false, true, true);
        soundManager.playSlash(3);
      }
    }

    // 緋紅太刀無雙：居合連續閃斬（0.20s 無敵納刀蓄勢 → 前方扇形 8 段高速瞬閃次元斬 → 殘心收刀）
    if (state.ultKatanaTimer > 0) {
      state.ultKatanaTimer = Math.max(0, state.ultKatanaTimer - dt);
      const ultElapsed = 1.0 - state.ultKatanaTimer;
      const flashTimes = [0.2, 0.27, 0.34, 0.41, 0.48, 0.55, 0.62, 0.7];
      // 前方扇形閃斬軌跡角度與深度（保證無目標時亦在前方扇形內交錯瞬閃）
      const fanAngles = [-0.72, 0.64, -0.45, 0.48, -0.82, 0.76, -0.24, 0.0];
      const fanRadii = [3.6, 4.8, 6.2, 5.4, 7.2, 6.6, 4.2, 6.0];

      while (
        state.ultKatanaFlashCount < flashTimes.length &&
        ultElapsed >= flashTimes[state.ultKatanaFlashCount]
      ) {
        const idx = state.ultKatanaFlashCount;
        state.ultKatanaFlashCount += 1;
        const isFinale = idx === flashTimes.length - 1;

        spawnUltAfterimage(state.x, state.y, state.z, state.facingYaw, 0xe11d48);

        const fanYaw = state.ultKatanaBaseYaw + fanAngles[idx];
        let targetX = state.ultKatanaOriginX + Math.sin(fanYaw) * fanRadii[idx];
        let targetZ = state.ultKatanaOriginZ + Math.cos(fanYaw) * fanRadii[idx];
        let dashDirYaw = Math.atan2(targetX - state.x, targetZ - state.z);

        if (ultKatanaTargets.length > 0 && !isFinale) {
          const tgt = ultKatanaTargets[idx % ultKatanaTargets.length];
          const tdx = tgt.x - state.x;
          const tdz = tgt.z - state.z;
          const dist = Math.hypot(tdx, tdz);
          if (dist > 0.2) {
            dashDirYaw = Math.atan2(tdx, tdz);
            const stepLen = Math.min(3.8, dist * 0.92 + 0.85);
            targetX = state.x + (tdx / dist) * stepLen;
            targetZ = state.z + (tdz / dist) * stepLen;
          }
        } else if (isFinale && ultKatanaTargets.length > 0) {
          // 終結一閃取前方扇形目標群重心
          let sumX = 0;
          let sumZ = 0;
          for (let k = 0; k < ultKatanaTargets.length; k++) {
            sumX += ultKatanaTargets[k].x;
            sumZ += ultKatanaTargets[k].z;
          }
          targetX = sumX / ultKatanaTargets.length;
          targetZ = sumZ / ultKatanaTargets.length;
          dashDirYaw = Math.atan2(targetX - state.x, targetZ - state.z);
        }

        const midX = (state.x + targetX) * 0.5;
        const midZ = (state.z + targetZ) * 0.5;
        state.facingYaw = dashDirYaw;
        state.x = targetX;
        state.z = targetZ;

        const crit = rollKatanaCritDamage(isFinale ? 96 : 46, isFinale ? 0.9 : 0.78, isFinale ? 1.88 : 1.72);
        const poiseDmg = isFinale ? 92 : 46;
        emitRadialPulse(
          targetX,
          targetZ,
          isFinale ? 6.4 : 4.7,
          crit.damage,
          isFinale ? 1.75 : 0.45,
          (hx, hz) => {
            spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xfb7185, isFinale ? 14 : 6, 6.4, 0.3);
          },
          3,
          state.currentGroundY,
          undefined,
          poiseDmg,
          2.15,
          crit.isCrit,
          true,
          isFinale
        );

        // 場上綻放多道交錯緋紅次元斬閃光線條
        const basePitch = (idx % 2 === 0 ? 0.42 : -0.42) + (Math.random() - 0.5) * 0.28;
        const baseRoll = (idx % 2 === 0 ? 1 : -1) * (0.58 + Math.random() * 0.42);
        spawnKatanaFlashLine(
          midX,
          state.y + 0.96,
          midZ,
          isFinale ? 10.6 : 6.8,
          dashDirYaw + (Math.random() - 0.5) * 0.65,
          basePitch,
          baseRoll,
          isFinale ? 0.44 : 0.32,
          0xe11d48
        );
        spawnKatanaFlashLine(
          targetX,
          state.y + 1.06,
          targetZ,
          isFinale ? 9.4 : 5.8,
          dashDirYaw + Math.PI * 0.48 + (Math.random() - 0.5) * 0.55,
          -basePitch,
          -baseRoll,
          isFinale ? 0.46 : 0.3,
          0xf43f5e
        );
        if (isFinale) {
          const fanCenterX = state.ultKatanaOriginX + Math.sin(state.ultKatanaBaseYaw) * 4.6;
          const fanCenterZ = state.ultKatanaOriginZ + Math.cos(state.ultKatanaBaseYaw) * 4.6;
          spawnKatanaFlashLine(
            targetX,
            state.y + 1.18,
            targetZ,
            11.2,
            state.ultKatanaBaseYaw + 0.72,
            0.14,
            0.28,
            0.48,
            0xfb7185
          );
          spawnKatanaFlashLine(
            fanCenterX,
            state.y + 1.08,
            fanCenterZ,
            10.4,
            state.ultKatanaBaseYaw - 0.72,
            -0.18,
            -0.32,
            0.46,
            0xffe4e6
          );
          emitRadialPulse(
            fanCenterX,
            fanCenterZ,
            5.8,
            Math.round(crit.damage * 0.55),
            1.4,
            undefined,
            3,
            state.currentGroundY,
            undefined,
            64,
            2.15,
            crit.isCrit,
            true,
            true
          );
          spawnImpactRing(targetX, targetZ, 0xe11d48, 0.75, 6.4, 0.4, state.currentGroundY + 0.08);
          spawnImpactRing(targetX, targetZ, 0xffe4e6, 0.45, 5.0, 0.34, state.currentGroundY + 0.085);
          spawnSkillBurst(targetX, state.y + 1.0, targetZ, 0xffe4e6, 26, 9.8, 0.42);
        } else {
          spawnImpactRing(targetX, targetZ, 0xe11d48, 0.45, 4.1, 0.22, state.currentGroundY + 0.08);
        }
        soundManager.playKatanaUltFlash(idx);
      }

      if (!state.ultKatanaFinaleDone && ultElapsed >= 0.84) {
        state.ultKatanaFinaleDone = true;
        soundManager.playKatanaDraw();
        spawnSkillBurst(state.x, state.y + 0.78, state.z, 0xfb7185, 14, 5.2, 0.32);
      }
      if (state.ultKatanaTimer <= 0) {
        state.waistYaw = 0;
        ultKatanaTargets.length = 0;
      }
    }
    if (state.hurtInvulnTimer > 0) {
      state.hurtInvulnTimer = Math.max(0, state.hurtInvulnTimer - dt);
      bodyPivot.visible = Math.sin(elapsed * 38) > 0;
    } else if (!bodyPivot.visible) {
      bodyPivot.visible = true;
    }

    if (state.actionMode === 'idle') {
      if (state.comboResetTimer > 0) {
        state.comboResetTimer = Math.max(0, state.comboResetTimer - dt);
        if (state.comboResetTimer <= 0) {
          state.lightStep = 0;
          state.scytheAltCount = 0;
          state.lastActionWasHeavy = false;
        }
      }
      if (state.comboLabelTimer > 0) {
        state.comboLabelTimer = Math.max(0, state.comboLabelTimer - dt);
      }
    }

    const input = computeCameraRelativeDir(moveInput, cameraYaw);
    state.lastInputX = input.x;
    state.lastInputZ = input.z;
    state.lastInputLenSq = input.lenSq;

    const prevX = state.x;
    const prevZ = state.z;
    let speedRatio = 0;

    const lockDx = state.hasLockedTarget ? state.lockedTarget.x - state.x : 0;
    const lockDz = state.hasLockedTarget ? state.lockedTarget.z - state.z : 0;
    const hasLockDir = state.hasLockedTarget && lockDx * lockDx + lockDz * lockDz > 0.0001;
    const lockYaw = hasLockDir ? Math.atan2(lockDx, lockDz) : state.facingYaw;

    let hasSoftDir = false;
    let softYaw = state.facingYaw;
    let softDistSq = 0;
    if (!hasLockDir && state.hasSoftLockTarget) {
      const sdx = state.softLockTarget.x - state.x;
      const sdz = state.softLockTarget.z - state.z;
      softDistSq = sdx * sdx + sdz * sdz;
      if (softDistSq > 0.0004) {
        const candidateYaw = Math.atan2(sdx, sdz);
        if (Math.abs(wrapAngleDiff(state.facingYaw, candidateYaw)) <= Math.PI * 0.62) {
          if (input.lenSq > 0.25) {
            const invInput = 1 / Math.sqrt(input.lenSq);
            const invSoft = 1 / Math.sqrt(softDistSq);
            const stickDot =
              input.x * invInput * (sdx * invSoft) + input.z * invInput * (sdz * invSoft);
            if (stickDot >= -0.15) {
              hasSoftDir = true;
              softYaw = candidateYaw;
            }
          } else {
            hasSoftDir = true;
            softYaw = candidateYaw;
          }
        }
      }
    }

    // 移動控制（雙刀常駐 +15% 移速；弓箭弱攻 100% 全速奔跑不減速；鎖定時支援繞圈側移並維持面向目標）
    if (state.dodging) {
      state.dodgeTimer += dt;
      const dashSpeed = 14.5;
      state.x += state.dodgeDirX * dashSpeed * dt;
      state.z += state.dodgeDirZ * dashSpeed * dt;
      speedRatio = 1.4;
      if (state.dodgeTimer >= state.dodgeDuration) {
        state.dodging = false;
        if (state.queuedInput) {
          const queued = state.queuedInput;
          state.queuedInput = null;
          if (queued === 'heavy') {
            const next = resolveNextHeavyFromState();
            if (next) {
              startHeavyAction(next.kind, next.chainStep);
            }
          } else if (queued === 'light') {
            startLightStep(1);
          }
        }
      }
    } else if (
      state.actionMode === 'heavy' &&
      (state.heavyKind === 'tb_c4' || state.heavyKind === 'tb_c5')
    ) {
      if (hasLockDir) {
        state.facingYaw = lerpAngle(state.facingYaw, lockYaw, 1 - Math.exp(-12 * dt));
      } else if (hasSoftDir) {
        state.facingYaw = lerpAngle(state.facingYaw, softYaw, 1 - Math.exp(-10 * dt));
      } else if (input.lenSq > 0.02) {
        const targetYaw = Math.atan2(input.x, input.z);
        state.facingYaw = lerpAngle(state.facingYaw, targetYaw, 1 - Math.exp(-7 * dt));
      }
      const rushSpeed = state.heavyKind === 'tb_c5' ? 13.0 : 11.4;
      const isFlipEnd = state.heavyKind === 'tb_c5' && state.attackTimer / state.attackDuration > 0.76;
      const dirSign = isFlipEnd ? -1 : 1;
      state.x += Math.sin(state.facingYaw) * rushSpeed * dirSign * dt;
      state.z += Math.cos(state.facingYaw) * rushSpeed * dirSign * dt;
      speedRatio = 1.25;
    } else if (state.ultKatanaTimer > 0) {
      speedRatio = state.ultKatanaTimer <= 0.8 && state.ultKatanaTimer >= 0.2 ? 1.55 : 0;
    } else if (input.lenSq > 0.001) {
      const baseSpeed =
        currentWeapon === 'twinblades' ? 6.1 * 1.15 : currentWeapon === 'katana' ? 6.1 * 1.1 : 6.1;
      let moveSpeed = baseSpeed;
      if (state.gliding && !state.grounded && state.actionMode === 'idle') {
        moveSpeed = 7.6;
      } else if (state.actionMode !== 'idle') {
        if (currentWeapon === 'starlight_bow' && state.actionMode === 'light') {
          // 弓箭弱攻保持 100% 全速移動走射！
          moveSpeed = baseSpeed;
        } else if (currentWeapon === 'moon_staff' && state.actionMode === 'light') {
          moveSpeed = 4.1;
        } else if (currentWeapon === 'twinblades') {
          moveSpeed = 3.0;
        } else if (currentWeapon === 'katana') {
          moveSpeed = 2.6;
        } else {
          moveSpeed = 1.85;
        }
      }
      const norm = Math.sqrt(input.lenSq);
      const nx = input.x / norm;
      const nz = input.z / norm;
      state.x += nx * moveSpeed * input.mag * dt;
      state.z += nz * moveSpeed * input.mag * dt;

      if (hasLockDir) {
        const lockTurnRate = state.actionMode !== 'idle' ? 18 : 14;
        state.facingYaw = lerpAngle(state.facingYaw, lockYaw, 1 - Math.exp(-lockTurnRate * dt));
      } else {
        const isBowMobileFire = currentWeapon === 'starlight_bow' && state.actionMode === 'light';
        if (hasSoftDir && state.actionMode !== 'idle' && !isBowMobileFire) {
          state.facingYaw = lerpAngle(state.facingYaw, softYaw, 1 - Math.exp(-13 * dt));
        } else {
          const turnRate = state.actionMode !== 'idle' && !isBowMobileFire ? 5.5 : 16;
          const targetYaw = Math.atan2(nx, nz);
          state.facingYaw = lerpAngle(state.facingYaw, targetYaw, 1 - Math.exp(-turnRate * dt));
        }
      }
      speedRatio = input.mag;
    } else {
      if (state.gliding && !state.grounded && state.actionMode === 'idle') {
        state.x += Math.sin(state.facingYaw) * 4.4 * dt;
        state.z += Math.cos(state.facingYaw) * 4.4 * dt;
        speedRatio = 0.72;
      }
      if (hasLockDir) {
        // 待機或原地施招期間持續平滑轉向鎖定目標
        const lockTurnRate = state.actionMode !== 'idle' ? 18 : 14;
        state.facingYaw = lerpAngle(state.facingYaw, lockYaw, 1 - Math.exp(-lockTurnRate * dt));
      } else if (hasSoftDir && state.actionMode !== 'idle') {
        state.facingYaw = lerpAngle(state.facingYaw, softYaw, 1 - Math.exp(-14 * dt));
      }
    }

    // 揮砍前衝或後躍動量衰減（鎖定或軟鎖定期間微調前衝方向朝向目標，並避免貼身揮砍穿模滑過頭）
    if (Math.abs(state.lungeVx) > 0.02 || Math.abs(state.lungeVz) > 0.02) {
      const curFwdX = Math.sin(state.facingYaw);
      const curFwdZ = Math.cos(state.facingYaw);
      const isForwardLunge =
        currentWeapon !== 'starlight_bow' &&
        state.actionMode !== 'idle' &&
        state.lungeVx * curFwdX + state.lungeVz * curFwdZ > 0.01;
      if (isForwardLunge && (hasLockDir || hasSoftDir)) {
        const lungeSpd = Math.hypot(state.lungeVx, state.lungeVz);
        state.lungeVx = curFwdX * lungeSpd;
        state.lungeVz = curFwdZ * lungeSpd;
      }
      state.x += state.lungeVx * dt;
      state.z += state.lungeVz * dt;
      const isPassThrough =
        (currentWeapon === 'katana' && state.actionMode === 'light' && state.lightStep === 4) ||
        (state.actionMode === 'heavy' &&
          (state.heavyKind === 'kt_c5' || state.heavyKind === 'bs_alt_cross'));
      const activeTargetDistSq = hasLockDir
        ? lockDx * lockDx + lockDz * lockDz
        : hasSoftDir
          ? softDistSq
          : Infinity;
      const lungeDecayRate =
        isForwardLunge && !isPassThrough && activeTargetDistSq < 0.95 * 0.95 ? 24 : 12;
      const lungeDamp = Math.exp(-lungeDecayRate * dt);
      state.lungeVx *= lungeDamp;
      state.lungeVz *= lungeDamp;
    }

    // 重力、披風滑翔氣流緩降、斜坡貼合與落地彈壓
    if (!state.grounded) {
      if (state.gliding && state.actionMode === 'idle' && !state.dodging) {
        state.vy = Math.max(state.vy - 8.5 * dt, -2.3);
      } else {
        state.vy -= 21.5 * dt;
      }
      state.y += state.vy * dt;
      if (state.y <= resolvedGroundY) {
        state.y = resolvedGroundY;
        state.vy = 0;
        state.grounded = true;
        state.gliding = false;
        state.squash = 0.76;
        state.earPitchVel -= 7.5;
      }
    } else {
      state.gliding = false;
      if (state.y - resolvedGroundY > 0.45) {
        state.grounded = false;
        state.vy = Math.min(state.vy, 0);
      } else {
        state.y = THREE.MathUtils.damp(state.y, resolvedGroundY, 32, dt);
        if (Math.abs(state.y - resolvedGroundY) < 0.001) {
          state.y = resolvedGroundY;
        }
        state.vy = 0;
      }
    }

    state.squash = THREE.MathUtils.damp(state.squash, 1, 12, dt);

    // 計算世界加速度供長耳彈簧物理使用（頓幀期間 dt 極小時跳過避免除以極小值抖動）
    let curVelX = state.prevVelX;
    let curVelZ = state.prevVelZ;
    let accelX = 0;
    let accelZ = 0;
    if (dt > 0.002) {
      curVelX = (state.x - prevX) / dt;
      curVelZ = (state.z - prevZ) / dt;
      accelX = (curVelX - state.prevVelX) / dt;
      accelZ = (curVelZ - state.prevVelZ) / dt;
      state.prevVelX = curVelX;
      state.prevVelZ = curVelZ;
    }

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);
    const rightX = Math.cos(state.facingYaw);
    const rightZ = -Math.sin(state.facingYaw);
    const forwardAccel = accelX * fwdX + accelZ * fwdZ;
    const sideAccel = accelX * rightX + accelZ * rightZ;

    root.position.set(state.x, state.y, state.z);
    root.rotation.y = state.facingYaw;

    const heightAboveGround = Math.max(0, state.y - resolvedGroundY);
    const shadowScale = Math.max(0.45, 1 - heightAboveGround * 0.25);
    contactShadow.scale.setScalar(shadowScale);
    contactShadow.position.y = -(state.y - resolvedGroundY) + 0.015;

    // 待機呼吸與奔跑彈跳（弓箭全速走射亦維持流暢奔跑腳步！）
    let targetWaistYaw = 0;
    let targetWaistLean = 0;
    const breath = Math.sin(elapsed * 2.8);
    const isRunningVisual =
      speedRatio > 0.05 &&
      state.grounded &&
      (state.actionMode === 'idle' ||
        (currentWeapon === 'starlight_bow' && state.actionMode === 'light'));

    if (isRunningVisual) {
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
      cape.scale.set(1, 1, 1);
    } else {
      bodyPivot.position.y = 0;
      targetWaistLean = state.dodging ? 0.45 : state.gliding ? 0.24 : 0;

      const sy = (1 + breath * 0.032) * state.squash;
      const sxz = 1 - breath * 0.018;
      bodyPivot.scale.set(sxz, sy, sxz);

      footL.position.set(0.2, 0.07, 0.1);
      footR.position.set(-0.2, 0.07, 0.1);
      if (state.gliding && !state.grounded) {
        cape.rotation.x = THREE.MathUtils.damp(cape.rotation.x, 1.14 + Math.sin(elapsed * 10) * 0.07, 14, dt);
        cape.scale.set(1.36, 1.06, 1.15);
        glideRibbonGroup.visible = true;
        const flutter = 0.85 + Math.sin(elapsed * 18) * 0.18;
        sharedMats.glideRibbonOuter.opacity = 0.38 + Math.sin(elapsed * 14) * 0.12;
        sharedMats.glideRibbonAccent.opacity = 0.44 + Math.cos(elapsed * 15) * 0.12;
        for (let rIdx = 0; rIdx < glideRibbons.length; rIdx++) {
          const ribbon = glideRibbons[rIdx];
          const side = rIdx === 0 ? -1 : 1;
          ribbon.scale.set(1, flutter, 1);
          ribbon.rotation.z = side * Math.sin(elapsed * 14 + rIdx) * 0.12;
        }
        state.glideTrailTimer += dt;
        if (state.glideTrailTimer >= 0.075) {
          state.glideTrailTimer = 0;
          const { trailColor, accentColor } = resolveTrailColors(state.skinId, state.cloakId);
          const backX = state.x - Math.sin(state.facingYaw) * 0.24;
          const backZ = state.z - Math.cos(state.facingYaw) * 0.24;
          spawnSkillBurst(backX, state.y + 0.62, backZ, trailColor, 1, 1.4, 0.24);
          spawnSkillBurst(backX, state.y + 0.56, backZ, accentColor, 1, 1.2, 0.2);
        }
      } else {
        glideRibbonGroup.visible = false;
        state.glideTrailTimer = 0;
        cape.rotation.x = THREE.MathUtils.damp(cape.rotation.x, 0.24 + breath * 0.04, 14, dt);
        cape.scale.set(1, 1, 1);
      }
    }

    // 更新法杖周身 0~4 顆漂浮月光法球位置與旋轉
    floatingOrbGroup.visible = currentWeapon === 'moon_staff' && state.moonOrbs > 0;
    if (floatingOrbGroup.visible) {
      floatingOrbGroup.rotation.y = elapsed * 2.4;
      for (let i = 0; i < 4; i++) {
        const node = floatingOrbNodes[i];
        node.visible = i < state.moonOrbs;
        if (node.visible) {
          const ang = (i / Math.max(1, state.moonOrbs)) * Math.PI * 2;
          node.position.set(
            Math.cos(ang) * 0.85,
            Math.sin(elapsed * 4.2 + i * 1.4) * 0.12,
            Math.sin(ang) * 0.85
          );
          node.rotation.y += dt * 4.5;
        }
      }
    }

    // =========================================================================
    // 六把武器姿態、弱攻與強攻連段動畫及招式觸發
    // =========================================================================
    const isTwin = currentWeapon === 'twinblades';
    const isStaff = currentWeapon === 'moon_staff';
    const isScythe = currentWeapon === 'blood_scythe';
    const isBow = currentWeapon === 'starlight_bow';
    const isKatana = currentWeapon === 'katana';

    let useLeftGrip = currentWeapon === 'greatsword' || isScythe || isKatana;
    let leftHandBlendRate = 26;
    let freeLeftTargetX = isTwin ? 0.42 : isBow ? 0.14 : isKatana ? 0.34 : 0.36;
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
    state.bodyBackflipAngle = 0;

    const idleWpX = isTwin
      ? 0.48 + breath * 0.04
      : isStaff
        ? 0.16 + breath * 0.03
        : isScythe
          ? 0.34 + breath * 0.03
          : isBow
            ? 0.25
            : isKatana
              ? 0.46 + breath * 0.028
              : 0.38 + breath * 0.035;
    const idleWpY = isTwin ? -0.25 : isStaff ? -0.1 : isScythe ? -0.35 : isKatana ? -0.32 : -0.22;
    const idleWpZ = isTwin ? 0.42 : isStaff ? 0.22 : isScythe ? 0.66 : isKatana ? 0.54 : 0.52;
    const idleTwinRPosX = -0.42;
    const idleTwinRPosY = 0.64;
    const idleTwinRPosZ = 0.28;

    let wpX = idleWpX;
    let wpY = idleWpY;
    let wpZ = idleWpZ;
    let swordTwistY = 0;

    if (state.actionMode === 'light') {
      const prevT = state.attackTimer / state.attackDuration;
      state.attackTimer += dt * (1 + state.awakeningBonuses.attackSpeedBonus);
      const t = Math.min(1, state.attackTimer / state.attackDuration);
      const step = state.lightStep;
      let slashProgress = 0;

      if (isTwin) {
        useLeftGrip = false;
        leftHandBlendRate = 34;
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
          } else if (t < 0.54) {
            const e = easeOutExpo((t - 0.14) / 0.4);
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
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const e = easeInOutQuad((t - 0.54) / 0.46);
            wpX = THREE.MathUtils.lerp(1.15, idleWpX, e);
            wpY = THREE.MathUtils.lerp(1.95, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.68, idleWpZ, e);
            targetPivotPosX = THREE.MathUtils.lerp(0.15, idleTwinRPosX, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.56, idleTwinRPosY, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.48, idleTwinRPosZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.48, 0, e);
          }
        } else if (step === 2) {
          if (t < 0.48) {
            const e = easeOutExpo(t / 0.48);
            if (prevT < 0.05) {
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
            }
            freeLeftTargetX = THREE.MathUtils.lerp(0.46, -0.18, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.82, 0.56, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.26, 0.48, e);
            targetLeftRotX = THREE.MathUtils.lerp(-0.22, 1.25, e);
            targetLeftRotY = THREE.MathUtils.lerp(0.45, -1.85, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.92, -0.52, e);
            targetPivotPosX = -0.44;
            targetPivotPosY = 0.64;
            targetPivotPosZ = 0.06;
            targetWaistYaw = THREE.MathUtils.lerp(0.45, -0.52, e);
            targetWaistLean = 0.22;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const e = easeInOutQuad((t - 0.48) / 0.52);
            targetWaistYaw = THREE.MathUtils.lerp(-0.52, 0, e);
          }
        } else if (step === 3) {
          if (t < 0.16) {
            const e = easeInOutQuad(t / 0.16);
            targetPivotPosX = THREE.MathUtils.lerp(idleTwinRPosX, -0.56, e);
            targetPivotPosY = THREE.MathUtils.lerp(idleTwinRPosY, 0.84, e);
            freeLeftTargetX = THREE.MathUtils.lerp(0.42, 0.56, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.64, 0.84, e);
            wpX = -0.15;
            wpY = -0.6;
            wpZ = 1.12;
            targetLeftRotX = -0.15;
            targetLeftRotY = 0.6;
            targetLeftRotZ = -1.12;
          } else if (t < 0.58) {
            const e = easeOutExpo((t - 0.16) / 0.42);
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
            targetWaistLean = 0.28;
            state.inHitWindow = true;
            slashProgress = e;
          }
        } else {
          const spinProgress = easeOutExpo(Math.min(1, t / 0.8));
          forceImmediateWaistSpin = true;
          targetWaistYaw = spinProgress * Math.PI * 2;
          targetWaistLean = 0.25;
          if (prevT < 0.05) {
            state.slashActive = true;
            state.slashFadeTimer = 0;
            slashVfx.visible = true;
          }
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
          state.inHitWindow = t < 0.82;
          slashProgress = spinProgress;
        }
      } else if (isStaff) {
        useLeftGrip = false;
        const castSwing = Math.sin(Math.min(1, t / 0.68) * Math.PI);
        const dirSign = step % 2 === 0 ? -1 : 1;
        targetPivotPosX = -0.34 + castSwing * 0.08 * dirSign;
        targetPivotPosY = 0.72 + castSwing * 0.18;
        targetPivotPosZ = 0.34 + castSwing * 0.22;
        wpX = THREE.MathUtils.lerp(idleWpX, 0.95, castSwing);
        wpY = dirSign * castSwing * 0.42;
        wpZ = THREE.MathUtils.lerp(idleWpZ, 0.08, castSwing);
        targetWaistYaw = dirSign * castSwing * 0.28;
        targetWaistLean = castSwing * 0.14;

        if (!state.stepEventFired && t >= 0.24) {
          state.stepEventFired = true;
          bodyPivot.updateMatrixWorld(true);
          staffCastAnchor.getWorldPosition(_vec3A);
          _vec3A.y = state.y + 0.96;
          const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
          spawnMagicOrb(_vec3A, Math.sin(aimYaw), Math.cos(aimYaw), step === 4 ? 36 : 28);
          if (state.moonlightResonance) {
            spawnCrescentWave(_vec3A, Math.sin(aimYaw), Math.cos(aimYaw), {
              kind: 'twin_wave',
              damage: 18,
              speed: 22,
              life: 0.4,
              scale: 0.56,
              colorHex: 0x7dd3fc,
            });
          }
          state.moonOrbs = Math.min(4, state.moonOrbs + 1);
          spawnSkillBurst(_vec3A.x, _vec3A.y, _vec3A.z, 0xa855f7, 8, 4.2, 0.25);
        }
      } else if (isBow) {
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

        if (!state.stepEventFired && t >= 0.22) {
          state.stepEventFired = true;
          bodyPivot.updateMatrixWorld(true);
          bowMuzzleAnchor.getWorldPosition(_vec3A);
          _vec3A.y = state.y + 0.92;
          const baseAimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
          if (step === 2 || step === 4) {
            const spread = step === 4 ? 0.12 : 0.08;
            for (let s = -1; s <= 1; s += 2) {
              const yaw = baseAimYaw + s * spread;
              spawnStarlightArrow(_vec3A, Math.sin(yaw), Math.cos(yaw), {
                damage: step === 4 ? 22 : 18,
              });
            }
          } else {
            spawnStarlightArrow(_vec3A, Math.sin(baseAimYaw), Math.cos(baseAimYaw), {
              damage: step === 3 ? 32 : 26,
            });
          }
          if (state.moonlightResonance) {
            spawnCrescentWave(_vec3A, Math.sin(baseAimYaw), Math.cos(baseAimYaw), {
              kind: 'twin_wave',
              damage: 18,
              speed: 23,
              life: 0.42,
              scale: 0.54,
              colorHex: 0x7dd3fc,
            });
          }
          spawnSkillBurst(_vec3A.x, _vec3A.y, _vec3A.z, 0xfacc15, 5, 3.6, 0.18);
        }
      } else if (isScythe) {
        if (step % 2 === 1 && step !== 4) {
          if (t < 0.2) {
            const e = easeInOutQuad(t / 0.2);
            wpX = THREE.MathUtils.lerp(idleWpX, 0.18, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.52, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.48, e);
            targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, -0.46, e);
            targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.26, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.52, e);
            useLeftGrip = true;
          } else if (t < 0.52) {
            const e = easeOutExpo((t - 0.2) / 0.32);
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
            const k = (t - 0.52) / 0.48;
            const e = easeInOutQuad(k);
            wpX = THREE.MathUtils.lerp(0.25, idleWpX, e);
            wpY = THREE.MathUtils.lerp(2.85, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.38, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.64, 0, e);
            useLeftGrip = k > 0.35;
          }
        } else if (step === 2) {
          if (t < 0.4) {
            const e = easeOutExpo(t / 0.4);
            if (prevT < 0.04) {
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
            }
            wpX = THREE.MathUtils.lerp(0.32, -0.18, e);
            wpY = THREE.MathUtils.lerp(2.75, -0.45, e);
            wpZ = THREE.MathUtils.lerp(1.32, 1.24, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.58, -0.58, e);
            useLeftGrip = false;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const k = (t - 0.4) / 0.6;
            const e = easeInOutQuad(k);
            wpX = THREE.MathUtils.lerp(-0.18, idleWpX, e);
            wpY = THREE.MathUtils.lerp(-0.45, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.24, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.58, 0, e);
            useLeftGrip = k > 0.35;
          }
        } else {
          const spinProgress = easeOutExpo(Math.min(1, t / 0.78));
          forceImmediateWaistSpin = true;
          headYawCompensationRatio = 0.18;
          targetWaistYaw = spinProgress * Math.PI * 2;
          targetWaistLean = 0.25;
          if (prevT < 0.06) {
            state.slashActive = true;
            state.slashFadeTimer = 0;
            slashVfx.visible = true;
          }
          wpX = 1.42;
          wpY = -0.35;
          wpZ = 1.38;
          useLeftGrip = true;
          state.inHitWindow = t < 0.75;
          slashProgress = spinProgress;
        }
        } else {
          // 緋紅太刀 vs 黑暗符文大劍 L1 ~ L4
          if (isKatana) {
            if (step === 1) {
              // 居合踏前斬：短納刀蓄力 -> 迅捷平拔突進一閃
              if (t < 0.14) {
                const e = easeInOutQuad(t / 0.14);
                targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, 0.25, e);
                targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.35, e);
                targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.06, e);
                wpX = THREE.MathUtils.lerp(idleWpX, -0.38, e);
                wpY = THREE.MathUtils.lerp(idleWpY, -0.64, e);
                wpZ = THREE.MathUtils.lerp(idleWpZ, 1.4, e);
                targetWaistYaw = THREE.MathUtils.lerp(0, -0.48, e);
                targetWaistLean = THREE.MathUtils.lerp(0, 0.26, e);
                useLeftGrip = false;
                freeLeftTargetX = 0.28;
                freeLeftTargetY = 0.32;
                freeLeftTargetZ = 0.05;
              } else if (t < 0.56) {
                const e = easeOutExpo((t - 0.14) / 0.42);
                if (prevT < 0.14) {
                  state.slashActive = true;
                  state.slashFadeTimer = 0;
                  slashVfx.visible = true;
                  state.earPitchVel -= 5.2;
                  spawnSkillBurst(state.x, state.y + 0.85, state.z, 0xe11d48, 10, 6.0, 0.24);
                  spawnKatanaFlashLine(
                    state.x + fwdX * 1.15,
                    state.y + 0.9,
                    state.z + fwdZ * 1.15,
                    3.6,
                    state.facingYaw,
                    0.06,
                    0.24,
                    0.22,
                    0xe11d48
                  );
                }
                targetPivotPosX = THREE.MathUtils.lerp(0.25, -0.4, e);
                targetPivotPosY = THREE.MathUtils.lerp(0.35, 0.65, e);
                targetPivotPosZ = THREE.MathUtils.lerp(0.06, 0.44, e);
                wpX = THREE.MathUtils.lerp(-0.28, 0.24, e);
                wpY = THREE.MathUtils.lerp(-0.64, 2.58, e);
                wpZ = THREE.MathUtils.lerp(1.4, 1.24, e);
                targetWaistYaw = THREE.MathUtils.lerp(-0.48, 0.58, e);
                targetWaistLean = 0.3;
                useLeftGrip = false;
                state.inHitWindow = true;
                slashProgress = e;
              } else {
                const k = (t - 0.56) / 0.44;
                const e = easeInOutQuad(k);
                wpX = THREE.MathUtils.lerp(0.24, idleWpX, e);
                wpY = THREE.MathUtils.lerp(2.58, idleWpY, e);
                wpZ = THREE.MathUtils.lerp(1.24, idleWpZ, e);
                targetWaistYaw = THREE.MathUtils.lerp(0.58, 0, e);
                useLeftGrip = k > 0.36;
              }
            } else if (step === 2) {
              if (t < 0.48) {
                const e = easeOutExpo(t / 0.48);
                if (prevT < 0.05) {
                  state.slashActive = true;
                  state.slashFadeTimer = 0;
                  slashVfx.visible = true;
                }
                wpX = THREE.MathUtils.lerp(0.26, -0.22, e);
                wpY = THREE.MathUtils.lerp(2.48, -0.42, e);
                wpZ = THREE.MathUtils.lerp(1.22, 1.18, e);
                targetWaistYaw = THREE.MathUtils.lerp(0.54, -0.54, e);
                targetWaistLean = 0.22;
                useLeftGrip = true;
                state.inHitWindow = true;
                slashProgress = e;
              } else {
                const e = easeInOutQuad((t - 0.48) / 0.52);
                wpX = THREE.MathUtils.lerp(-0.22, idleWpX, e);
                wpY = THREE.MathUtils.lerp(-0.42, idleWpY, e);
                wpZ = THREE.MathUtils.lerp(1.18, idleWpZ, e);
                targetWaistYaw = THREE.MathUtils.lerp(-0.54, 0, e);
                useLeftGrip = true;
              }
            } else if (step === 3) {
              if (t < 0.56) {
                const e = easeOutExpo(t / 0.56);
                if (prevT < 0.05) {
                  state.slashActive = true;
                  state.slashFadeTimer = 0;
                  slashVfx.visible = true;
                  slashVfx2.visible = true;
                  state.earPitchVel -= 4.8;
                }
                wpX = THREE.MathUtils.lerp(-0.22, 0.34, e);
                wpY = THREE.MathUtils.lerp(-0.4, 2.7, e);
                wpZ = THREE.MathUtils.lerp(1.28, 1.16, e);
                targetWaistYaw = THREE.MathUtils.lerp(-0.52, 0.62, e);
                targetWaistLean = 0.26;
                useLeftGrip = false;
                state.inHitWindow = true;
                slashProgress = e;
              } else {
                const k = (t - 0.56) / 0.44;
                const e = easeInOutQuad(k);
                wpX = THREE.MathUtils.lerp(0.34, idleWpX, e);
                wpY = THREE.MathUtils.lerp(2.7, idleWpY, e);
                wpZ = THREE.MathUtils.lerp(1.16, idleWpZ, e);
                targetWaistYaw = THREE.MathUtils.lerp(0.62, 0, e);
                useLeftGrip = k > 0.35;
              }
            } else {
              // L4 · 居合迅影穿身斬（無敵踏前穿梭 ＋ 交錯次元閃光）
              const spinProgress = easeOutExpo(Math.min(1, t / 0.72));
              forceImmediateWaistSpin = true;
              headYawCompensationRatio = 0.2;
              targetWaistYaw = spinProgress * Math.PI * 2;
              targetWaistLean = 0.34;
              if (prevT < 0.05) {
                state.slashActive = true;
                state.slashFadeTimer = 0;
                slashVfx.visible = true;
                spawnUltAfterimage(state.x, state.y, state.z, state.facingYaw, 0xe11d48);
                spawnImpactRing(
                  state.x + fwdX * 1.1,
                  state.z + fwdZ * 1.1,
                  0xe11d48,
                  0.45,
                  3.2,
                  0.24,
                  resolvedGroundY + 0.08
                );
                spawnKatanaFlashLine(
                  state.x + fwdX * 1.6,
                  state.y + 0.94,
                  state.z + fwdZ * 1.6,
                  5.4,
                  state.facingYaw,
                  0.18,
                  0.38,
                  0.28,
                  0xe11d48
                );
                spawnKatanaFlashLine(
                  state.x + fwdX * 2.0,
                  state.y + 1.04,
                  state.z + fwdZ * 2.0,
                  4.4,
                  state.facingYaw + 0.42,
                  -0.2,
                  -0.44,
                  0.26,
                  0xfb7185
                );
              }
              wpX = 1.32;
              wpY = -0.18;
              wpZ = 1.44;
              useLeftGrip = false;
              state.inHitWindow = t < 0.74;
              slashProgress = spinProgress;
            }
          } else {
            // 黑暗符文大劍 L1 ~ L4
            if (step === 1 || step === 3) {
              if (t < 0.2) {
                const e = easeInOutQuad(t / 0.2);
                wpX = THREE.MathUtils.lerp(idleWpX, 0.16, e);
                wpY = THREE.MathUtils.lerp(idleWpY, -0.35, e);
                wpZ = THREE.MathUtils.lerp(idleWpZ, 1.42, e);
                targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, -0.44, e);
                targetWaistYaw = THREE.MathUtils.lerp(0, -0.46, e);
                useLeftGrip = true;
              } else if (t < 0.48) {
                const e = easeOutExpo((t - 0.2) / 0.28);
                if (prevT < 0.2) {
                  state.lungeVx = fwdX * 7.2;
                  state.lungeVz = fwdZ * 7.2;
                  state.slashActive = true;
                  state.slashFadeTimer = 0;
                  slashVfx.visible = true;
                  state.earPitchVel -= 5.2;
                }
                wpX = 0.18;
                wpY = THREE.MathUtils.lerp(-0.35, 2.72, e);
                wpZ = THREE.MathUtils.lerp(1.42, 1.32, e);
                targetWaistYaw =
                  step === 3 ? e * Math.PI * 2 : THREE.MathUtils.lerp(-0.46, 0.56, e);
                if (step === 3) forceImmediateWaistSpin = true;
                targetWaistLean = 0.3;
                useLeftGrip = false;
                state.inHitWindow = true;
                slashProgress = e;
              } else {
                const k = (t - 0.48) / 0.52;
                const e = easeInOutQuad(k);
                wpX = THREE.MathUtils.lerp(0.18, idleWpX, e);
                wpY = THREE.MathUtils.lerp(2.72, idleWpY, e);
                wpZ = THREE.MathUtils.lerp(1.32, idleWpZ, e);
                targetWaistYaw = step === 3 ? 0 : THREE.MathUtils.lerp(0.56, 0, e);
                useLeftGrip = k > 0.35;
              }
            } else if (step === 2) {
              if (t < 0.35) {
                const e = easeOutExpo(t / 0.35);
                if (prevT < 0.04) {
                  state.slashActive = true;
                  state.slashFadeTimer = 0;
                  slashVfx.visible = true;
                }
                wpX = THREE.MathUtils.lerp(0.32, -0.22, e);
                wpY = THREE.MathUtils.lerp(2.65, -0.32, e);
                wpZ = THREE.MathUtils.lerp(1.26, 1.18, e);
                targetWaistYaw = THREE.MathUtils.lerp(0.55, -0.5, e);
                useLeftGrip = false;
                state.inHitWindow = true;
                slashProgress = e;
              } else {
                const k = (t - 0.35) / 0.65;
                const e = easeInOutQuad(k);
                wpX = THREE.MathUtils.lerp(-0.22, idleWpX, e);
                wpY = THREE.MathUtils.lerp(-0.32, idleWpY, e);
                wpZ = THREE.MathUtils.lerp(1.18, idleWpZ, e);
                targetWaistYaw = THREE.MathUtils.lerp(-0.5, 0, e);
                useLeftGrip = k > 0.35;
              }
            } else {
              useLeftGrip = true;
              leftHandBlendRate = 34;
              if (t < 0.22) {
                const e = easeInOutQuad(t / 0.22);
                wpX = THREE.MathUtils.lerp(idleWpX, -0.25, e);
                wpY = THREE.MathUtils.lerp(idleWpY, 0.35, e);
                wpZ = THREE.MathUtils.lerp(idleWpZ, 0.78, e);
                targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.94, e);
                targetWaistLean = THREE.MathUtils.lerp(0, -0.24, e);
              } else if (t < 0.5) {
                const k = (t - 0.22) / 0.28;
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
                targetWaistLean = THREE.MathUtils.lerp(-0.24, 0.44, e);
                state.inHitWindow = true;
                slashProgress = e;

                if (k > 0.7 && !state.slamImpactDone) {
                  state.slamImpactDone = true;
                  state.squash = 0.72;
                  state.slamRingTimer = 0.26;
                  slamRing.position.set(state.x + fwdX * 1.15, resolvedGroundY + 0.04, state.z + fwdZ * 1.15);
                  slamRing.scale.setScalar(0.5);
                  slamRing.visible = true;
                }
              } else {
                const e = easeInOutQuad((t - 0.5) / 0.5);
                wpX = THREE.MathUtils.lerp(1.85, idleWpX, e);
                wpY = THREE.MathUtils.lerp(0.26, idleWpY, e);
                wpZ = THREE.MathUtils.lerp(0.12, idleWpZ, e);
                targetWaistLean = THREE.MathUtils.lerp(0.44, 0, e);
              }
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
            slashVfx2.scale.setScalar(0.66 + slashProgress * 0.22);
          } else {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-Math.PI * 2, 0.25, slashProgress);
          }
          slashVfx.scale.setScalar(step === 4 ? 0.92 + slashProgress * 0.16 : 0.66 + slashProgress * 0.24);
        } else if (isScythe) {
          slashVfx.rotation.y =
            step === 2
              ? THREE.MathUtils.lerp(-0.25, -2.75, slashProgress)
              : step === 4
                ? THREE.MathUtils.lerp(-Math.PI * 2, 0.2, slashProgress)
                : THREE.MathUtils.lerp(-2.75, -0.25, slashProgress);
          slashVfx.scale.setScalar(step === 4 ? 1.55 + slashProgress * 0.2 : 1.28 + slashProgress * 0.28);
        } else if (isKatana) {
          if (step === 3) {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.7, -0.35, slashProgress);
            slashVfx2.rotation.y = THREE.MathUtils.lerp(-0.35, -2.7, slashProgress);
            slashVfx2.scale.setScalar(0.86 + slashProgress * 0.28);
          } else if (step === 4) {
            slashVfx.rotation.y = THREE.MathUtils.lerp(-Math.PI * 2, 0.25, slashProgress);
          } else {
            slashVfx.rotation.y =
              step === 2
                ? THREE.MathUtils.lerp(-0.3, -2.7, slashProgress)
                : THREE.MathUtils.lerp(-2.7, -0.3, slashProgress);
          }
          slashVfx.scale.setScalar(step === 4 ? 1.15 + slashProgress * 0.22 : 0.88 + slashProgress * 0.3);
        } else {
          slashVfx.rotation.y =
            step === 2
              ? THREE.MathUtils.lerp(-0.35, -2.65, slashProgress)
              : THREE.MathUtils.lerp(-2.65, -0.35, slashProgress);
          slashVfx.scale.setScalar(0.75 + slashProgress * 0.35);
        }
      }

      // 踩在「地面月光共鳴陣」內時，近戰弱攻揮擊瞬間額外釋放一道月光劍氣波，並通知星靈協戰共鳴
      if (!isStaff && !isBow && state.moonlightResonance && state.inHitWindow && !state.resonanceWaveFired) {
        state.resonanceWaveFired = true;
        _vec3A.set(state.x + fwdX * 0.95, state.y + 0.88, state.z + fwdZ * 0.95);
        const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
        spawnCrescentWave(_vec3A, Math.sin(aimYaw), Math.cos(aimYaw), {
          kind: 'twin_wave',
          damage: 20,
          speed: 21,
          life: 0.42,
          scale: 0.62,
          colorHex: 0x7dd3fc,
        });
        spirits.onResonancePulse(_vec3A, targets, state.hasLockedTarget ? state.lockedTarget : null);
      }

      // 通用輸入緩衝可取消點 (Cancel Window)
      const cancelPoint = isBow ? 0.66 : isTwin ? 0.56 : isKatana ? 0.54 : 0.62;
      if (state.queuedInput && t >= cancelPoint) {
        const queued = state.queuedInput;
        state.queuedInput = null;
        if (queued === 'heavy') {
          const next = resolveNextHeavyFromState();
          if (next) {
            startHeavyAction(next.kind, next.chainStep);
          }
        } else if (queued === 'light') {
          startLightStep(isBow ? (step % 4) + 1 : Math.min(4, step + 1));
        }
      } else if (t >= 1) {
        state.actionMode = 'idle';
        state.inHitWindow = false;
        state.comboResetTimer = 0.55;
        state.waistYaw = 0;
      }
    } else if (state.actionMode === 'heavy') {
      const prevT = state.attackTimer / state.attackDuration;
      state.attackTimer += dt * (1 + state.awakeningBonuses.attackSpeedBonus);
      const t = Math.min(1, state.attackTimer / state.attackDuration);
      const hk = state.heavyKind;
      let slashProgress = 0;

      // -----------------------------------------------------------------
      // ① 黑暗符文大劍重擊連鎖動作
      // -----------------------------------------------------------------
      if (hk.startsWith('gs_')) {
        useLeftGrip = t < 0.3 || t > 0.68;
        if (t < 0.22) {
          const e = easeInOutQuad(t / 0.22);
          wpX = THREE.MathUtils.lerp(idleWpX, -0.45, e);
          wpY = THREE.MathUtils.lerp(idleWpY, -0.38, e);
          wpZ = THREE.MathUtils.lerp(idleWpZ, 1.32, e);
          targetWaistYaw = THREE.MathUtils.lerp(0, -0.52, e);
          targetWaistLean = THREE.MathUtils.lerp(0, -0.18, e);
        } else if (t < 0.62) {
          const k = (t - 0.22) / 0.4;
          const e = easeOutExpo(k);
          if (prevT < 0.22) {
            state.slashActive = true;
            state.slashFadeTimer = 0;
            slashVfx.visible = true;
            state.earPitchVel -= 7.5;

            if (hk === 'gs_c3' && state.heavyChainStep === 3) {
              // C3-3【月牙天衝】發射巨大青藍色貫穿劍氣波
              _vec3A.set(state.x + fwdX * 1.1, state.y + 0.88, state.z + fwdZ * 1.1);
              const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
              spawnCrescentWave(_vec3A, Math.sin(aimYaw), Math.cos(aimYaw), {
                damage: 85,
                scale: 1.15,
              });
            } else if (hk === 'gs_c4' && state.heavyChainStep === 3) {
              // C4-3【蒼穹崩擊】地面衝擊波
              emitRadialPulse(state.x + fwdX * 1.4, state.z + fwdZ * 1.4, 3.6, 55, 1.5);
              spawnImpactRing(state.x + fwdX * 1.4, state.z + fwdZ * 1.4, 0x38bdf8, 0.5, 3.8, 0.34);
            } else if (hk === 'gs_c5' && state.heavyChainStep === 4) {
              // C5-4【日蝕隕星大重劈】全場巨型衝擊波
              state.vy = Math.min(state.vy, -10.5);
              emitRadialPulse(state.x + fwdX * 1.5, state.z + fwdZ * 1.5, 6.2, 110, 1.95, (hx, hz) => {
                spawnSkillBurst(hx, state.y + 1.0, hz, 0x38bdf8, 14, 7.5, 0.4);
              });
              spawnImpactRing(state.x + fwdX * 1.5, state.z + fwdZ * 1.5, 0x38bdf8, 0.7, 6.4, 0.48);
              spawnImpactRing(state.x + fwdX * 1.5, state.z + fwdZ * 1.5, 0xfbbf24, 0.4, 4.6, 0.36);
              spawnSkillBurst(state.x + fwdX * 1.5, state.y + 0.5, state.z + fwdZ * 1.5, 0x38bdf8, 28, 9.5, 0.5);
              soundManager.playBossSlam();
            }
          }

          if (hk === 'gs_c5' && state.heavyChainStep === 4) {
            wpX = THREE.MathUtils.lerp(-0.95, 1.95, e);
            wpY = THREE.MathUtils.lerp(0.65, 0.18, e);
            wpZ = THREE.MathUtils.lerp(0.2, 0.1, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.25, 0.48, e);
          } else {
            wpX = THREE.MathUtils.lerp(-0.45, 0.36, e);
            wpY = THREE.MathUtils.lerp(-0.38, 2.75, e);
            wpZ = THREE.MathUtils.lerp(1.32, 1.15, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.52, 0.68, e);
            targetWaistLean = 0.32;
          }
          state.inHitWindow = true;
          slashProgress = e;
        } else {
          const e = easeInOutQuad((t - 0.62) / 0.38);
          wpX = THREE.MathUtils.lerp(0.36, idleWpX, e);
          wpY = THREE.MathUtils.lerp(2.75, idleWpY, e);
          wpZ = THREE.MathUtils.lerp(1.15, idleWpZ, e);
          targetWaistYaw = THREE.MathUtils.lerp(0.68, 0, e);
        }
        if (state.slashActive) {
          slashVfx.rotation.y = THREE.MathUtils.lerp(-2.7, -0.3, slashProgress);
          const sScale = hk === 'gs_c5' && state.heavyChainStep === 4 ? 1.55 : 1.05 + slashProgress * 0.25;
          slashVfx.scale.setScalar(sScale);
        }
      }
      // -----------------------------------------------------------------
      // ② 月光雙刀多段高速自動連斬
      // -----------------------------------------------------------------
      else if (hk.startsWith('tb_')) {
        useLeftGrip = false;
        const hitCount =
          hk === 'tb_c1' ? 2 : hk === 'tb_c2' ? 3 : hk === 'tb_c3' ? 4 : hk === 'tb_c4' ? 6 : 8;
        const spinEnd = hk === 'tb_c5' ? 0.76 : 0.92;
        const inFlurry = t < spinEnd;

        if (inFlurry) {
          forceImmediateWaistSpin = true;
          headYawCompensationRatio = 0.15;
          targetWaistYaw = (t / spinEnd) * Math.PI * (hitCount >= 6 ? 7.0 : 3.5);
          targetWaistLean = 0.26;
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
          slashVfx.scale.setScalar(0.95);
          slashVfx2.scale.setScalar(0.95);

          const interval = spinEnd / hitCount;
          while (state.stepBurstIndex < hitCount && t >= state.stepBurstIndex * interval + 0.03) {
            state.stepBurstIndex += 1;
            emitRadialPulse(state.x, state.z, 2.55, 22, 0.55);
            spawnSkillBurst(state.x, state.y + 0.85, state.z, 0x2dd4bf, 7, 5.2, 0.24);
            soundManager.playTwinSlash((state.stepBurstIndex % 3) + 1);
            if (hk === 'tb_c3' && (state.stepBurstIndex === 2 || state.stepBurstIndex === 4)) {
              _vec3A.set(state.x + fwdX * 0.9, state.y + 0.88, state.z + fwdZ * 0.9);
              const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
              spawnCrescentWave(_vec3A, Math.sin(aimYaw), Math.cos(aimYaw), {
                kind: 'twin_wave',
                damage: 32,
                speed: 20,
                life: 0.42,
                scale: 0.68,
              });
            }
          }
        } else if (hk === 'tb_c5') {
          // 月蝕千刃結尾華麗後空翻！
          const flipT = (t - spinEnd) / (1 - spinEnd);
          if (prevT < spinEnd) {
            state.grounded = false;
            state.vy = 5.4;
            soundManager.playJump();
          }
          state.bodyBackflipAngle = -flipT * Math.PI * 2;
          targetWaistYaw = 0;
          targetWaistLean = -0.25;
        }
      }
      // -----------------------------------------------------------------
      // ③ 聖光月輪法杖派生法術
      // -----------------------------------------------------------------
      else if (hk.startsWith('ms_')) {
        useLeftGrip = false;
        const holdPose = hk === 'ms_c4' ? Math.min(1, t / 0.16) : Math.sin(t * Math.PI);
        targetPivotPosX = -0.28;
        targetPivotPosY = 0.74 + holdPose * 0.26;
        targetPivotPosZ = 0.38;
        wpX = THREE.MathUtils.lerp(idleWpX, hk === 'ms_c4' ? 1.25 : -0.35, holdPose);
        wpY = 0.05;
        wpZ = 0.18;

        // C4 長按延長：持續按住 heavyHeld 可將射線延長至最多 1.5 秒（總長 1.75 秒）
        if (hk === 'ms_c4' && state.beamZoneRef) {
          if (state.heavyHeld && state.beamZoneRef.duration < 1.52) {
            state.beamZoneRef.duration = Math.min(1.52, state.beamZoneRef.duration + dt * 1.4);
            state.attackDuration = Math.max(state.attackDuration, 0.2 + state.beamZoneRef.duration);
          }
          const beamY = state.y + 0.96;
          state.beamZoneRef.mesh.position.set(state.x + fwdX * 0.85, beamY, state.z + fwdZ * 0.85);
          state.beamZoneRef.mesh.rotation.y = state.facingYaw;
          state.beamZoneRef.hitbox.origin.set(state.x + fwdX * 0.85, beamY, state.z + fwdZ * 0.85);
          state.beamZoneRef.hitbox.bladeBase.copy(state.beamZoneRef.hitbox.origin);
          state.beamZoneRef.hitbox.bladeTip.set(
            state.x + fwdX * (0.85 + state.beamZoneRef.length),
            beamY,
            state.z + fwdZ * (0.85 + state.beamZoneRef.length)
          );
          state.beamZoneRef.hitbox.forward.set(fwdX, 0, fwdZ);
        }

        if (!state.stepEventFired && t >= 0.2) {
          state.stepEventFired = true;
          const orbBonus = state.moonOrbs;
          state.moonOrbs = 0;

          if (hk === 'ms_c1') {
            emitRadialPulse(state.x, state.z, 4.3, 42 + orbBonus * 10, 2.25);
            spawnImpactRing(state.x, state.z, 0xa855f7, 0.6, 4.4, 0.36);
            spawnSkillBurst(state.x, state.y + 0.95, state.z, 0xc084fc, 22, 7.5, 0.38);
          } else if (hk === 'ms_c2') {
            const count = 3 + orbBonus;
            bodyPivot.updateMatrixWorld(true);
            staffCastAnchor.getWorldPosition(_vec3A);
            _vec3A.y = state.y + 0.96;
            const baseAimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
            for (let i = 0; i < count; i++) {
              const offset = count > 1 ? ((i / (count - 1)) - 0.5) * 0.72 : 0;
              const yaw = baseAimYaw + offset;
              spawnMagicOrb(_vec3A, Math.sin(yaw), Math.cos(yaw), 28);
            }
          } else if (hk === 'ms_c3') {
            const pt = findNearestForwardPoint(4.8, targets);
            spawnStarfallZone(pt.x, pt.z, orbBonus * 6);
          } else if (hk === 'ms_c4') {
            const initialBeamDur = state.heavyHeld ? 1.5 : 0.5;
            state.beamZoneRef = spawnBeamZone(
              'aurora_beam',
              state.x + fwdX * 0.85,
              state.y + 0.96,
              state.z + fwdZ * 0.85,
              fwdX,
              fwdZ,
              initialBeamDur,
              28 + orbBonus * 5
            );
          } else {
            const pt = findNearestForwardPoint(5.2, targets);
            spawnBlackHoleZone(pt.x, pt.z, orbBonus * 15);
          }
        }
      }
      // -----------------------------------------------------------------
      // ④ 血月巨鐮重擊、血鎖鉤鐮、幽影瞬步處決與血月降臨
      // -----------------------------------------------------------------
      else if (hk.startsWith('bs_')) {
        if (hk === 'bs_c1') {
          useLeftGrip = true;
          if (t < 0.24) {
            const e = easeInOutQuad(t / 0.24);
            wpX = THREE.MathUtils.lerp(idleWpX, -0.35, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.45, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.35, e);
          } else if (t < 0.72) {
            if (prevT < 0.24) {
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
              slashVfx.scale.setScalar(1.45);
              spawnImpactRing(state.x + fwdX * 3.2, state.z + fwdZ * 3.2, 0xf43f5e, 2.2, 0.5, 0.28);
            }
            wpX = 0.3;
            wpY = 1.65;
            wpZ = 1.2;
            state.inHitWindow = true;
            slashProgress = (t - 0.24) / 0.48;
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.5, -0.5, slashProgress);
          }
        } else if (hk === 'bs_alt_cross') {
          useLeftGrip = true;
          if (t < 0.34) {
            // 化作紅霧向前瞬移穿過敵人背後
            const dashSpd = 18.5;
            state.x += fwdX * dashSpd * dt;
            state.z += fwdZ * dashSpd * dt;
            bodyPivot.visible = Math.sin(elapsed * 45) > 0;
            if (Math.random() < 0.75) {
              spawnSkillBurst(state.x, state.y + 0.9, state.z, 0xf43f5e, 3, 3.8, 0.24);
            }
          } else {
            bodyPivot.visible = true;
            if (prevT < 0.34) {
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
              slashVfx2.visible = true;
              slashVfx.scale.setScalar(1.65);
              slashVfx2.scale.setScalar(1.65);
              spawnImpactRing(state.x, state.z, 0xf43f5e, 0.7, 4.3, 0.34);
              spawnSkillBurst(state.x, state.y + 0.95, state.z, 0xfda4af, 22, 8.0, 0.4);
              soundManager.playSlash(3);
            }
            forceImmediateWaistSpin = true;
            const k = (t - 0.34) / 0.66;
            targetWaistYaw = Math.PI + k * Math.PI;
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.7, -0.3, k);
            slashVfx2.rotation.y = THREE.MathUtils.lerp(-0.3, -2.7, k);
            state.inHitWindow = t < 0.85;
          }
        } else {
          // bs_c2, bs_c3, bs_c4, bs_c5 (血月旋風 / 高躍血月降臨)
          useLeftGrip = true;
          forceImmediateWaistSpin = true;
          headYawCompensationRatio = 0.18;
          const spin = easeOutExpo(Math.min(1, t / 0.85));
          targetWaistYaw = spin * Math.PI * 2;
          targetWaistLean = 0.24;
          wpX = 1.48;
          wpY = -0.35;
          wpZ = 1.38;

          const activeAt = hk === 'bs_c5' ? 0.42 : 0.14;
          if (prevT < activeAt && t >= activeAt) {
            if (hk === 'bs_c5') {
              state.vy = Math.min(state.vy, -11.5);
              soundManager.playBossSlam();
            }
            state.slashActive = true;
            state.slashFadeTimer = 0;
            slashVfx.visible = true;
            slashVfx2.visible = true;
            const rScale = hk === 'bs_c5' ? 2.1 : 1.75;
            slashVfx.scale.setScalar(rScale);
            slashVfx2.scale.setScalar(rScale * 0.88);
            spawnImpactRing(state.x, state.z, 0xf43f5e, 0.85, hk === 'bs_c5' ? 5.2 : 4.4, 0.38);
            spawnSkillBurst(state.x, state.y + 0.85, state.z, 0xf43f5e, 24, 8.5, 0.44);
          }
          if (state.slashActive) {
            slashVfx.rotation.y = -spin * Math.PI * 2.2;
            slashVfx2.rotation.y = -spin * Math.PI * 2.2 + Math.PI;
          }
          state.inHitWindow = t >= activeAt && t <= 0.88;
        }
      }
      // -----------------------------------------------------------------
      // ⑤ 緋紅太刀：納刀居合與次元切裂重擊動作 (C1 ~ C5)
      // -----------------------------------------------------------------
      else if (hk.startsWith('kt_')) {
        if (hk === 'kt_c1' || hk === 'kt_c2') {
          if (t < 0.24) {
            // 壓低身形左手護鞘納刀蓄勢
            const e = easeInOutQuad(t / 0.24);
            useLeftGrip = false;
            freeLeftTargetX = 0.28;
            freeLeftTargetY = 0.32;
            freeLeftTargetZ = 0.04;
            targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, 0.22, e);
            targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.34, e);
            targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.06, e);
            wpX = THREE.MathUtils.lerp(idleWpX, -0.4, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.65, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.42, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.58, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.28, e);
          } else if (t < 0.64) {
            const k = (t - 0.24) / 0.4;
            const e = easeOutExpo(k);
            if (prevT < 0.24) {
              state.lungeVx = fwdX * (hk === 'kt_c1' ? 16.5 : 8.5);
              state.lungeVz = fwdZ * (hk === 'kt_c1' ? 16.5 : 8.5);
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
              slashVfx.scale.setScalar(1.28);
              soundManager.playKatanaSlash(hk === 'kt_c1' ? 3 : 2);
              spawnImpactRing(
                state.x + fwdX * 1.1,
                state.z + fwdZ * 1.1,
                0xe11d48,
                0.45,
                2.8,
                0.24,
                resolvedGroundY + 0.08
              );
              if (hk === 'kt_c1') {
                spawnKatanaFlashLine(
                  state.x + fwdX * 1.8,
                  state.y + 0.92,
                  state.z + fwdZ * 1.8,
                  4.6,
                  state.facingYaw,
                  0.08,
                  0.28,
                  0.28,
                  0xe11d48
                );
              } else {
                _vec3A.set(state.x + fwdX * 1.05, state.y + 0.9, state.z + fwdZ * 1.05);
                const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
                spawnCrescentWave(_vec3A, Math.sin(aimYaw), Math.cos(aimYaw), {
                  kind: 'crescent_wave',
                  damage: state.currentDamage,
                  speed: 25,
                  life: 0.62,
                  scale: 0.98,
                  colorHex: 0xe11d48,
                  poiseDamage: state.currentPoiseDamage,
                  shieldBreakMult: state.currentShieldBreakMult,
                  isHeavyOrUlt: true,
                });
              }
            }
            useLeftGrip = false;
            targetPivotPosX = THREE.MathUtils.lerp(0.22, -0.38, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.34, 0.66, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.06, 0.44, e);
            wpX = THREE.MathUtils.lerp(-0.4, 0.28, e);
            wpY = THREE.MathUtils.lerp(-0.65, 2.7, e);
            wpZ = THREE.MathUtils.lerp(1.42, 1.2, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.58, 0.68, e);
            targetWaistLean = 0.26;
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.75, -0.25, e);
            state.inHitWindow = true;
          } else {
            const k = (t - 0.64) / 0.36;
            const e = easeInOutQuad(k);
            wpX = THREE.MathUtils.lerp(0.28, idleWpX, e);
            wpY = THREE.MathUtils.lerp(2.7, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.2, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.68, 0, e);
            useLeftGrip = k > 0.4;
          }
        } else if (hk === 'kt_c3') {
          useLeftGrip = true;
          if (t < 0.24) {
            const e = easeInOutQuad(t / 0.24);
            wpX = THREE.MathUtils.lerp(idleWpX, -0.82, e);
            wpY = THREE.MathUtils.lerp(idleWpY, 0.25, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 0.38, e);
            targetWaistLean = THREE.MathUtils.lerp(0, -0.24, e);
          } else if (t < 0.6) {
            const e = easeOutExpo((t - 0.24) / 0.36);
            if (prevT < 0.24) {
              state.lungeVx = fwdX * 9.5;
              state.lungeVz = fwdZ * 9.5;
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
              slashVfx.scale.setScalar(1.38);
              soundManager.playKatanaSlash(3);
              soundManager.playBossSlam();
              emitRadialPulse(
                state.x + fwdX * 1.4,
                state.z + fwdZ * 1.4,
                3.85,
                state.currentDamage,
                1.4,
                (hx, hz) => {
                  spawnSkillBurst(hx, resolvedGroundY + 0.9, hz, 0xfb7185, 10, 6.2, 0.32);
                },
                3,
                resolvedGroundY,
                undefined,
                state.currentPoiseDamage,
                state.currentShieldBreakMult,
                state.currentIsCrit
              );
              spawnImpactRing(
                state.x + fwdX * 1.4,
                state.z + fwdZ * 1.4,
                0xe11d48,
                0.5,
                4.2,
                0.34,
                resolvedGroundY + 0.08
              );
              spawnKatanaFlashLine(
                state.x + fwdX * 1.5,
                state.y + 1.0,
                state.z + fwdZ * 1.5,
                5.4,
                state.facingYaw,
                Math.PI * 0.42,
                0,
                0.3,
                0xe11d48
              );
            }
            wpX = THREE.MathUtils.lerp(-0.82, 1.82, e);
            wpY = THREE.MathUtils.lerp(0.25, 0.14, e);
            wpZ = THREE.MathUtils.lerp(0.38, 0.18, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.24, 0.44, e);
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.6, -0.4, e);
            state.inHitWindow = true;
          } else {
            const e = easeInOutQuad((t - 0.6) / 0.4);
            wpX = THREE.MathUtils.lerp(1.82, idleWpX, e);
            wpY = THREE.MathUtils.lerp(0.14, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.18, idleWpZ, e);
          }
        } else if (hk === 'kt_c4') {
          useLeftGrip = false;
          forceImmediateWaistSpin = true;
          headYawCompensationRatio = 0.18;
          const flurryEnd = 0.84;
          if (t < flurryEnd) {
            targetWaistYaw = (t / flurryEnd) * Math.PI * 4.5;
            targetWaistLean = 0.28;
            wpX = 0.36;
            wpY = -0.22;
            wpZ = 1.45;
            state.slashActive = true;
            state.slashFadeTimer = 0;
            slashVfx.visible = true;
            slashVfx2.visible = true;
            slashVfx.rotation.y = -t * Math.PI * 9;
            slashVfx2.rotation.y = t * Math.PI * 9;
            slashVfx.scale.setScalar(1.2);
            slashVfx2.scale.setScalar(1.1);
            const pulseTimes = [0.1, 0.34, 0.6];
            while (state.stepBurstIndex < pulseTimes.length && t >= pulseTimes[state.stepBurstIndex]) {
              const idx = state.stepBurstIndex;
              state.stepBurstIndex += 1;
              state.lungeVx = fwdX * 8.2;
              state.lungeVz = fwdZ * 8.2;
              emitRadialPulse(
                state.x + fwdX * 1.1,
                state.z + fwdZ * 1.1,
                3.4,
                state.currentDamage,
                0.7,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                46,
                state.currentShieldBreakMult,
                state.currentIsCrit
              );
              spawnKatanaFlashLine(
                state.x + fwdX * 1.4,
                state.y + 0.95,
                state.z + fwdZ * 1.4,
                4.8,
                state.facingYaw + (idx - 1) * 0.55,
                (idx % 2 === 0 ? 1 : -1) * 0.35,
                0.42,
                0.28,
                0xe11d48
              );
              soundManager.playKatanaSlash(idx + 1);
            }
            state.inHitWindow = true;
          } else {
            targetWaistYaw = 0;
          }
        } else {
          // kt_c5: 緋月次元切裂
          useLeftGrip = false;
          if (t < 0.22) {
            const e = easeInOutQuad(t / 0.22);
            freeLeftTargetX = 0.28;
            freeLeftTargetY = 0.32;
            freeLeftTargetZ = 0.04;
            targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, 0.24, e);
            targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.34, e);
            wpX = THREE.MathUtils.lerp(idleWpX, -0.45, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.68, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.44, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.62, e);
            targetWaistLean = 0.3;
          } else if (t < 0.58) {
            const dashSpd = 18.0;
            state.x += fwdX * dashSpd * dt;
            state.z += fwdZ * dashSpd * dt;
            if (prevT < 0.22) {
              spawnUltAfterimage(state.x, state.y, state.z, state.facingYaw, 0xe11d48);
              soundManager.playKatanaSlash(4);
              state.slashActive = true;
              state.slashFadeTimer = 0;
              slashVfx.visible = true;
              slashVfx2.visible = true;
              slashVfx.scale.setScalar(1.55);
              slashVfx2.scale.setScalar(1.45);
            }
            if (!state.stepEventFired && t >= 0.44) {
              state.stepEventFired = true;
              emitRadialPulse(
                state.x,
                state.z,
                4.4,
                state.currentDamage,
                1.6,
                (hx, hz) => {
                  spawnSkillBurst(hx, resolvedGroundY + 0.95, hz, 0xffe4e6, 12, 7.2, 0.36);
                },
                3,
                resolvedGroundY,
                undefined,
                state.currentPoiseDamage,
                state.currentShieldBreakMult,
                state.currentIsCrit
              );
              for (let k = 0; k < 4; k++) {
                spawnKatanaFlashLine(
                  state.x - fwdX * 1.4,
                  state.y + 0.95 + (k % 2) * 0.22,
                  state.z - fwdZ * 1.4,
                  6.8,
                  state.facingYaw + (k - 1.5) * 0.58,
                  (k % 2 === 0 ? 1 : -1) * 0.38,
                  (k % 2 === 0 ? -1 : 1) * 0.48,
                  0.38,
                  k % 2 === 0 ? 0xe11d48 : 0xfb7185
                );
              }
              spawnImpactRing(state.x, state.z, 0xe11d48, 0.6, 4.8, 0.36, resolvedGroundY + 0.08);
              soundManager.playKatanaUltFlash(3);
            }
            forceImmediateWaistSpin = true;
            const k = (t - 0.22) / 0.36;
            targetWaistYaw = k * Math.PI * 2;
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.8, -0.2, k);
            slashVfx2.rotation.y = THREE.MathUtils.lerp(-0.2, -2.8, k);
            state.inHitWindow = true;
          } else {
            const k = (t - 0.58) / 0.42;
            const e = easeInOutQuad(k);
            wpX = THREE.MathUtils.lerp(0.3, idleWpX, e);
            wpY = THREE.MathUtils.lerp(2.6, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.2, idleWpZ, e);
            targetWaistYaw = 0;
            useLeftGrip = k > 0.35;
          }
        }
      }
      // -----------------------------------------------------------------
      // ⑥ 星辰獵月弓：騰空後空翻射擊 (C1 ~ C5)
      // -----------------------------------------------------------------
      else if (hk.startsWith('sb_')) {
        useLeftGrip = false;
        targetWaistYaw = -0.5;
        headYawCompensationRatio = 0.9;
        freeLeftTargetX = 0.15;
        freeLeftTargetY = 0.82;
        freeLeftTargetZ = 0.45;
        targetLeftRotX = hk === 'sb_c3' ? -0.95 : 0.12;
        targetLeftRotY = 0.5;
        targetLeftRotZ = 0.04;
        targetPivotPosX = -0.14;
        targetPivotPosY = 0.72;
        targetPivotPosZ = 0.12;

        // 騰空後空翻 360° 動作
        state.bodyBackflipAngle = -easeOutExpo(Math.min(1, t / 0.85)) * Math.PI * 2;

        if (!state.stepEventFired && t >= 0.24) {
          state.stepEventFired = true;
          bodyPivot.updateMatrixWorld(true);
          bowMuzzleAnchor.getWorldPosition(_vec3A);
          _vec3A.y = Math.max(state.y + 0.95, _vec3A.y);
          const baseAimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);

          if (hk === 'sb_c1') {
            for (let s = -1; s <= 1; s++) {
              const yaw = baseAimYaw + s * 0.24;
              spawnStarlightArrow(_vec3A, Math.sin(yaw), Math.cos(yaw), { damage: 28 });
            }
          } else if (hk === 'sb_c2') {
            spawnStarlightArrow(_vec3A, Math.sin(baseAimYaw), Math.cos(baseAimYaw), {
              damage: 72,
              speed: 38,
              piercing: true,
              range: 18,
              scale: 1.45,
              radius: 0.62,
            });
          } else if (hk === 'sb_c3') {
            spawnSignalArrow(_vec3A);
            const pt = findNearestForwardPoint(5.2, targets);
            spawnArrowRainZone(pt.x, pt.z);
          } else if (hk === 'sb_c4') {
            for (let k = 0; k < 8; k++) {
              const yaw = baseAimYaw + (k / 8) * Math.PI * 2;
              spawnStarlightArrow(_vec3A, Math.sin(yaw), Math.cos(yaw), {
                damage: 28,
                speed: 24,
                homing: true,
                range: 16,
              });
            }
          } else {
            // sb_c5 日蝕軌道光砲
            const beamOriginX = state.x + fwdX * 0.9;
            const beamOriginY = state.y + 0.96;
            const beamOriginZ = state.z + fwdZ * 0.9;
            const beamAimYaw = getAimYawFrom(beamOriginX, beamOriginZ, state.facingYaw);
            spawnBeamZone(
              'orbital_cannon',
              beamOriginX,
              beamOriginY,
              beamOriginZ,
              Math.sin(beamAimYaw),
              Math.cos(beamAimYaw),
              0.7,
              46
            );
            const pt = findNearestForwardPoint(6.0, targets);
            spawnImpactRing(pt.x, pt.z, 0xfacc15, 0.8, 5.2, 0.45);
            spawnSkillBurst(pt.x, state.y + 1.0, pt.z, 0xfef08a, 24, 9.0, 0.45);
          }
        }
      }

      weaponPivot.position.set(targetPivotPosX, targetPivotPosY, targetPivotPosZ);
      weaponPivot.rotation.set(wpX, wpY, wpZ);
      swordGroup.rotation.set(0, swordTwistY, 0);

      // 強攻輸入緩衝可取消點（支援大劍連鎖重擊 C2~C5 與血月巨鐮交替「輕→重→輕→重」）
      const cancelPoint =
        hk === 'ms_c4'
          ? 0.88
          : hk.startsWith('kt_')
            ? 0.66
            : hk.startsWith('gs_') && state.heavyChainStep < (hk === 'gs_c5' ? 4 : 3)
              ? 0.56
              : 0.72;
      if (state.queuedInput && t >= cancelPoint) {
        const queued = state.queuedInput;
        state.queuedInput = null;
        if (queued === 'heavy') {
          const next = resolveNextHeavyFromState();
          if (next) {
            startHeavyAction(next.kind, next.chainStep);
          }
        } else if (queued === 'light' && isScythe) {
          state.scytheAltCount += 1;
          startLightStep(Math.min(4, Math.max(2, state.lightStep + 1)));
        }
      } else if (t >= 1) {
        state.actionMode = 'idle';
        state.inHitWindow = false;
        state.comboResetTimer = 0.55;
        state.waistYaw = 0;
        state.bodyBackflipAngle = 0;
        bodyPivot.visible = true;
      }
    } else {
      // 待機／奔跑姿態
      const walkBob = Math.sin(state.walkPhase) * speedRatio * 0.03;
      const targetBaseX = isTwin ? idleTwinRPosX : isBow ? -0.12 : weaponPivotBasePos.x;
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

      // 無雙奧義【居合連續閃斬】專屬 0.2s 收刀蓄勢與瞬閃姿態覆寫
      if (state.ultKatanaTimer > 0 && isKatana) {
        const ultElapsed = 1.0 - state.ultKatanaTimer;
        if (ultElapsed < 0.2) {
          useLeftGrip = false;
          freeLeftTargetX = 0.28;
          freeLeftTargetY = 0.32;
          freeLeftTargetZ = 0.04;
          weaponPivot.position.set(0.22, 0.34, 0.06);
          weaponPivot.rotation.set(-0.42, -0.68, 1.44);
          targetWaistYaw = -0.58;
          targetWaistLean = 0.32;
        } else if (ultElapsed < 0.78) {
          useLeftGrip = false;
          forceImmediateWaistSpin = true;
          targetWaistYaw = ultElapsed * Math.PI * 8.5;
          targetWaistLean = 0.32;
          weaponPivot.position.set(-0.34, 0.68, 0.4);
          weaponPivot.rotation.set(0.22, 2.4, 1.38);
        } else {
          useLeftGrip = false;
          freeLeftTargetX = 0.28;
          freeLeftTargetY = 0.34;
          freeLeftTargetZ = 0.05;
          weaponPivot.position.set(0.22, 0.36, 0.08);
          weaponPivot.rotation.set(-0.32, -0.55, 1.35);
          targetWaistYaw = 0;
          targetWaistLean = 0.12;
        }
      }
    }

    // 劍氣弧線快速淡出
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

    // 重劈地面衝擊環
    if (state.slamRingTimer > 0) {
      state.slamRingTimer = Math.max(0, state.slamRingTimer - dt);
      const rt = 1 - state.slamRingTimer / 0.26;
      slamRing.scale.setScalar(0.5 + rt * 3.4);
      slamRingMat.opacity = (1 - rt) * 0.85;
      if (state.slamRingTimer <= 0) {
        slamRing.visible = false;
      }
    }

    // 腰部扭轉、前傾與騰空後空翻姿態
    const prevWaistYaw = state.waistYaw;
    if (forceImmediateWaistSpin) {
      state.waistYaw = targetWaistYaw;
    } else {
      state.waistYaw = THREE.MathUtils.damp(state.waistYaw, targetWaistYaw, 20, dt);
    }
    state.waistLean = THREE.MathUtils.damp(state.waistLean, targetWaistLean, 18, dt);
    bodyPivot.rotation.y = state.waistYaw;
    bodyPivot.rotation.x = state.waistLean + state.bodyBackflipAngle;
    headPivot.rotation.y = -state.waistYaw * headYawCompensationRatio;

    // 同步右手臂至 weaponPivot 內的 rightHand(0,0,0)
    alignLimbCylinder(rightArmMesh, rightShoulderLocal, weaponPivot.position);

    // 更新左手位置與旋轉
    bodyPivot.updateMatrixWorld(true);
    if (useLeftGrip) {
      const gripAnchor = isKatana ? katanaLowerGripAnchor : lowerGripAnchor;
      gripAnchor.getWorldPosition(_vec3A);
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
    const waistAngularVel = dt > 0.002 ? (state.waistYaw - prevWaistYaw) / dt : 0;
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
    spirits.update(dt, {
      playerX: state.x,
      playerY: state.y,
      playerZ: state.z,
      groundY: resolvedGroundY,
      facingYaw: state.facingYaw,
      velX: curVelX,
      velZ: curVelZ,
      isGliding: state.gliding && !state.grounded,
      inResonance: state.moonlightResonance,
      hp: state.hp,
      maxHp: state.maxHp,
      lockedTargetPos: state.hasLockedTarget ? state.lockedTarget : null,
      targets,
    });
  }

  function populateExtraHitboxes(): void {
    extraHitboxesCache.length = 0;
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (!p.consumed && p.hitbox.active) {
        extraHitboxesCache.push(p.hitbox);
      }
    }
    for (let i = 0; i < beamZones.length; i++) {
      if (beamZones[i].hitbox.active) {
        extraHitboxesCache.push(beamZones[i].hitbox);
      }
    }
    for (let i = 0; i < frameAoEPulses.length; i++) {
      if (frameAoEPulses[i].active) {
        extraHitboxesCache.push(frameAoEPulses[i]);
      }
    }
    const spiritHitboxes = spirits.getActiveHitboxes();
    for (let i = 0; i < spiritHitboxes.length; i++) {
      if (spiritHitboxes[i].active) {
        extraHitboxesCache.push(spiritHitboxes[i]);
      }
    }
  }

  function getSwordHitbox(): SwordHitbox {
    root.updateMatrixWorld(true);
    populateExtraHitboxes();
    hitboxCache.extraHitboxes = extraHitboxesCache;

    const isMeleeActive = state.actionMode !== 'idle' && state.inHitWindow;
    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    if (currentWeapon === 'moon_staff' || currentWeapon === 'starlight_bow') {
      hitboxCache.active = false;
      hitboxCache.comboStep = state.lightStep;
      hitboxCache.attackId = state.attackId;
      hitboxCache.damage = 0;
      hitboxCache.reach = 0;
      hitboxCache.radius = 0;
      hitboxCache.isRadial = false;
      hitboxCache.poiseDamage = 0;
      hitboxCache.isHeavyOrUlt = false;
      hitboxCache.isCrit = false;
      hitboxCache.isUlt = false;
      hitboxCache.isUltFinale = false;
      hitboxCache.onHit = undefined;
      hitboxCache.origin.set(state.x, state.y, state.z);
      hitboxCache.forward.set(fwdX, 0, fwdZ);
      return hitboxCache;
    }

    let active = isMeleeActive;
    let comboStep = state.actionMode === 'heavy' ? 3 : state.lightStep;
    let poiseDamage = state.actionMode === 'heavy' ? 48 : state.lightStep === 4 ? 28 : 18;
    let isHeavyOrUlt = false;
    let onHit: ((hitX: number, hitZ: number) => void) | undefined = undefined;
    let forwardX = fwdX;
    let forwardZ = fwdZ;

    if (currentWeapon === 'twinblades') {
      const useLeftAnchor = state.actionMode === 'light' && state.lightStep === 2;
      (useLeftAnchor ? twinBaseL : twinBaseR).getWorldPosition(hitboxCache.bladeBase);
      (useLeftAnchor ? twinTipL : twinTipR).getWorldPosition(hitboxCache.bladeTip);
      active = isMeleeActive && state.actionMode === 'light';
      comboStep = state.lightStep;
      poiseDamage = state.lightStep === 4 ? 26 : 16;
      const hitboxYaw =
        state.lightStep === 4 ? state.facingYaw + state.waistYaw : state.facingYaw;
      forwardX = Math.sin(hitboxYaw);
      forwardZ = Math.cos(hitboxYaw);
    } else if (currentWeapon === 'blood_scythe') {
      if (state.actionMode === 'heavy' && state.heavyKind === 'bs_c1') {
        // 血鎖鉤鐮前方 5.6 單位拉扯線段
        hitboxCache.bladeBase.set(state.x, state.y + 0.9, state.z);
        hitboxCache.bladeTip.set(state.x + fwdX * 5.6, state.y + 0.9, state.z + fwdZ * 5.6);
      } else {
        scytheBaseAnchor.getWorldPosition(hitboxCache.bladeBase);
        scytheTipAnchor.getWorldPosition(hitboxCache.bladeTip);
      }
      poiseDamage = state.actionMode === 'heavy' ? 46 : state.lightStep === 4 ? 28 : 18;
      isHeavyOrUlt =
        state.actionMode === 'heavy' &&
        (state.heavyKind === 'bs_c5' || state.heavyKind === 'bs_alt_cross' || state.heavyChainStep >= 3);
      onHit = state.currentOnHit;
    } else if (currentWeapon === 'katana') {
      katanaBaseAnchor.getWorldPosition(hitboxCache.bladeBase);
      katanaTipAnchor.getWorldPosition(hitboxCache.bladeTip);
      poiseDamage = state.currentPoiseDamage;
      isHeavyOrUlt =
        state.actionMode === 'heavy' || state.lightStep === 4 || state.currentIsCrit;
      onHit = state.currentOnHit;
    } else {
      bladeBaseAnchor.getWorldPosition(hitboxCache.bladeBase);
      bladeTipAnchor.getWorldPosition(hitboxCache.bladeTip);
      isHeavyOrUlt =
        state.actionMode === 'heavy' &&
        (state.heavyKind === 'gs_c5' || state.heavyChainStep >= 3);
    }

    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;
    const baseShieldBreak = currentWeapon === 'katana' ? state.currentShieldBreakMult : 1.0;
    const finalShieldBreak = baseShieldBreak + state.awakeningBonuses.poiseBreakMultBonus;

    hitboxCache.active = active;
    hitboxCache.comboStep = comboStep;
    hitboxCache.attackId = state.attackId;
    hitboxCache.damage = scaleDamage(state.currentDamage);
    hitboxCache.reach = state.currentReach;
    hitboxCache.radius = state.currentRadius;
    hitboxCache.isRadial = state.currentIsRadial;
    hitboxCache.knockbackScale = state.currentKnockbackScale;
    hitboxCache.poiseDamage = Math.round(poiseDamage * poiseBonusMult);
    hitboxCache.shieldBreakMult = finalShieldBreak > 1.0 ? finalShieldBreak : undefined;
    hitboxCache.isHeavyOrUlt = isHeavyOrUlt || state.currentIsCrit;
    hitboxCache.isCrit = state.currentIsCrit;
    hitboxCache.isUlt = false;
    hitboxCache.isUltFinale = false;
    hitboxCache.onHit = onHit;
    hitboxCache.origin.set(state.x, state.y, state.z);
    hitboxCache.forward.set(forwardX, 0, forwardZ);
    return hitboxCache;
  }

  function getActiveHitboxes(): SwordHitbox[] {
    activeHitboxes.length = 0;
    const melee = getSwordHitbox();
    if (melee.active) {
      activeHitboxes.push(melee);
    }
    for (let i = 0; i < extraHitboxesCache.length; i++) {
      activeHitboxes.push(extraHitboxesCache[i]);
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

    for (let i = 0; i < blackHoleZones.length; i++) {
      const bh = blackHoleZones[i];
      scene.remove(bh.mesh);
      bh.coreMat.dispose();
      bh.diskMat.dispose();
      bh.outerRingMat.dispose();
    }
    blackHoleZones.length = 0;

    for (let i = 0; i < beamZones.length; i++) {
      const bm = beamZones[i];
      scene.remove(bm.mesh);
      bm.outerMat.dispose();
      bm.coreMat.dispose();
    }
    beamZones.length = 0;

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

    for (let i = 0; i < ultMeteorZones.length; i++) {
      const m = ultMeteorZones[i];
      scene.remove(m.group);
      for (let g = 0; g < m.geometries.length; g++) m.geometries[g].dispose();
      for (let mt = 0; mt < m.materials.length; mt++) m.materials[mt].dispose();
    }
    ultMeteorZones.length = 0;

    for (let i = 0; i < ultSlashArcs.length; i++) {
      scene.remove(ultSlashArcs[i].mesh);
      ultSlashArcs[i].mesh.material.dispose();
    }
    ultSlashArcs.length = 0;

    for (let i = 0; i < ultAfterimages.length; i++) {
      scene.remove(ultAfterimages[i].mesh);
      ultAfterimages[i].mat.dispose();
    }
    ultAfterimages.length = 0;

    for (let i = 0; i < ultCoronaZones.length; i++) {
      const c = ultCoronaZones[i];
      scene.remove(c.group);
      for (let g = 0; g < c.geometries.length; g++) c.geometries[g].dispose();
      for (let mt = 0; mt < c.materials.length; mt++) c.materials[mt].dispose();
    }
    ultCoronaZones.length = 0;

    for (let i = 0; i < ultScytheZones.length; i++) {
      const sc = ultScytheZones[i];
      scene.remove(sc.group);
      for (let g = 0; g < sc.geometries.length; g++) sc.geometries[g].dispose();
      for (let mt = 0; mt < sc.materials.length; mt++) sc.materials[mt].dispose();
    }
    ultScytheZones.length = 0;

    for (let i = 0; i < ultStarlightRainZones.length; i++) {
      const rz = ultStarlightRainZones[i];
      for (let j = 0; j < rz.arrows.length; j++) {
        scene.remove(rz.arrows[j].mesh);
      }
      scene.remove(rz.ringGroup);
      for (let g = 0; g < rz.geometries.length; g++) rz.geometries[g].dispose();
      for (let mt = 0; mt < rz.materials.length; mt++) rz.materials[mt].dispose();
    }
    ultStarlightRainZones.length = 0;

    for (let i = 0; i < ultKatanaSlashes.length; i++) {
      const ks = ultKatanaSlashes[i];
      scene.remove(ks.group);
      ks.outerMat.dispose();
      ks.coreMat.dispose();
    }
    ultKatanaSlashes.length = 0;
    ultKatanaTargets.length = 0;
    cachedTargetsPool.length = 0;
    cachedTargetsCount = 0;
    state.hasSoftLockTarget = false;

    arrowMeshPool.length = 0;

    Object.values(sharedGeos).forEach((g) => g.dispose());
    Object.values(sharedMats).forEach((m) => m.dispose());
    spirits.dispose();
    disposeRabbitModel();
  }

  return {
    mesh: root,
    triggerLightAttack,
    triggerHeavyAttack,
    setHeavyHeld,
    getCurrentComboLabel,
    triggerAttack: triggerLightAttack,
    triggerSkill: triggerHeavyAttack,
    triggerDodge,
    triggerPerfectDodge,
    triggerJump,
    setWeapon,
    getCurrentWeapon,
    setSkin: (skinId: SkinId) => {
      state.skinId = skinId;
      applySkin(skinId);
      const { trailColor, accentColor } = resolveTrailColors(state.skinId, state.cloakId);
      sharedMats.glideRibbonOuter.color.setHex(trailColor);
      sharedMats.glideRibbonAccent.color.setHex(accentColor);
    },
    setCloak: (cloakId: CloakId) => {
      state.cloakId = cloakId;
      applyCloak(cloakId);
      const { trailColor, accentColor } = resolveTrailColors(state.skinId, state.cloakId);
      sharedMats.glideRibbonOuter.color.setHex(trailColor);
      sharedMats.glideRibbonAccent.color.setHex(accentColor);
    },
    applyUpgrades,
    setSpiritLoadout: (cosmeticId: SpiritCosmeticId, skillId: SpiritSkillId) => {
      state.spiritCosmeticId = cosmeticId;
      state.spiritSkillId = skillId;
      state.spiritSkillParams = getSpiritSkillConfig(skillId).params;
      spirits.setLoadout(cosmeticId, skillId);
    },
    getWeaponAwakeningBonuses: () => state.awakeningBonuses,
    getSpiritSkillParams: () => state.spiritSkillParams,
    takeDamage,
    usePotion,
    refillPotion,
    grantSuperArmor,
    triggerUltimate,
    setMoonlightResonance: (active: boolean) => {
      if (active && !state.moonlightResonance) {
        _vec3A.set(state.x, state.y, state.z);
        spirits.onResonancePulse(_vec3A, undefined, state.hasLockedTarget ? state.lockedTarget : null);
      }
      state.moonlightResonance = active;
    },
    setSkyResonanceBuff: (duration: number) => {
      if (Number.isFinite(duration) && duration > 0) {
        state.skyBuffTimer = Math.max(state.skyBuffTimer, duration);
      }
    },
    getSkyBuffRemaining: () => state.skyBuffTimer,
    isGrounded: () => state.grounded,
    rescueToPosition: (x: number, y: number, z: number) => {
      state.x = x;
      state.y = y;
      state.z = z;
      state.vy = 0;
      state.lungeVx = 0;
      state.lungeVz = 0;
      state.grounded = true;
      state.gliding = false;
      state.dodging = false;
      state.hasSoftLockTarget = false;
      state.hurtInvulnTimer = Math.max(state.hurtInvulnTimer, 0.9);
      root.position.set(x, y, z);
      spawnSkillBurst(x, y + 0.9, z, 0x38bdf8, 16, 5.4, 0.36);
      spawnImpactRing(x, z, 0x7dd3fc, 0.4, 2.6, 0.3, y + 0.08);
    },
    setPosition: (x: number, y: number, z: number, facingYaw = Math.PI) => {
      state.x = x;
      state.y = y;
      state.z = z;
      state.vy = 0;
      state.lungeVx = 0;
      state.lungeVz = 0;
      state.grounded = true;
      state.gliding = false;
      state.dodging = false;
      state.hasSoftLockTarget = false;
      state.facingYaw = facingYaw;
      root.position.set(x, y, z);
      root.rotation.y = facingYaw;
    },
    notifyCombatHit: (targetPos?: THREE.Vector3 | null) => {
      spirits.notifyAttackHit(targetPos);
    },
    heal,
    getHealthState,
    update,
    getSwordHitbox,
    getActiveHitboxes,
    isInvulnerable: () => state.invulnTimer > 0 || state.hurtInvulnTimer > 0,
    getDodgeCooldownRatio: () => state.dodgeCooldown / state.dodgeMaxCooldown,
    getPotionCooldownRatio: () => state.potionCooldown / state.potionMaxCooldown,
    getSkillCooldownRatio: () => 0,
    dispose,
  };
}
