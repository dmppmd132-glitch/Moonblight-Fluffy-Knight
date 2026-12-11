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
import {
  DEFAULT_EQUIPPED_COSMETICS,
  resolveCustomTrailPalette,
  type EquippedCosmetics,
} from './cosmeticCatalog';
import { createPlayerEffects, type BeamZoneHandle } from './playerEffects';
import { soundManager } from './sound';
import { createSpiritCompanions } from './spirits';
import {
  createNeutralResonanceBonuses,
  type FashionResonanceBonuses,
} from '../systems/fashionResonance';

export type { CloakId, EquippedCosmetics, SkinId, WeaponType, WeaponId };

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
  /** C2 挑空上升初速（>0 時將目標擊飛浮空） */
  knockup?: number;
  /** C3 末段震暈持續時間（秒，對非霸體敵人造成暈眩，對霸體怪／首領強化削韌） */
  stunDuration?: number;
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
  /** 【深淵・幽冥死神】4 件套對失衡／暈眩／背刺敵人的額外增傷倍率 */
  staggerOrBackstabMult?: number;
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

export interface HeavyDerivationHint {
  stepIndex: number;
  tag: string;
  primed: boolean;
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
  /** 取得當下重擊按鍵會觸發的 C1～C5 派生狀態提示（零分配重用物件） */
  getHeavyDerivationState: () => Readonly<HeavyDerivationHint>;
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
  /** 套用豪華版多部位外觀搭配（頭飾／背飾／毛色／刀光風格）並同步至戰鬥特效 */
  setCustomCosmetics: (loadout: EquippedCosmetics) => void;
  /** 套用月光鍛造台強化後的最大生命值（並補滿當前生命）、武器傷害倍率與覺醒等級 */
  applyUpgrades: (upgradedMaxHp: number, damageMultiplier: number, weaponLevel?: number) => void;
  /** 設定《凱娜》隨行星靈的外觀頭飾／光暈與輔助技能（二選一） */
  setSpiritLoadout: (cosmeticId: SpiritCosmeticId, skillId: SpiritSkillId) => void;
  /** 查詢當前武器已覺醒詞條彙整數值（供主迴圈計算擊殺／命中無雙回能） */
  getWeaponAwakeningBonuses: () => Readonly<Required<WeaponAwakeningEffect>>;
  /** 套用風格共鳴套裝增益與武器熔煉光效等階 */
  setFashionResonance: (bonuses: FashionResonanceBonuses, weaponRefinementTier?: number) => void;
  /** 取得當前啟用中的風格共鳴量化數值 */
  getFashionResonance: () => Readonly<FashionResonanceBonuses>;
  /** 查詢星穹天翼 4 件套自動星輝護盾是否就緒 */
  getStarShieldActive: () => boolean;
  /** 查詢緋紅鬼武龍骨 4 件套大招後月牙劍氣強化剩餘時間（秒） */
  getPostUltWaveRemaining: () => number;
  /** 若剛觸發賽博月兔 4 件套第 4 段連鎖閃電，消耗並回傳本次閃電傷害 */
  consumeChainLightningTrigger: () => { damage: number } | null;
  /** 渲染連鎖閃電 3D 電弧特效（零分配複用物件池） */
  spawnChainLightning: (points: readonly THREE.Vector3[], colorHex?: number) => void;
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
  /** Cut-in 演出前準備：清理連段、對齊目標面向並賦予無敵保護 */
  prepareUltimateCutin: (targets?: readonly THREE.Vector3[]) => void;
  /** 施放當前裝備武器的專屬無雙大招奧義（含無敵霸體與專屬 3D 爆發判定） */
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
  /** 取得「月蝕降臨」無雙覺醒進行狀態（零分配重用物件） */
  getEclipseState: () => Readonly<PlayerEclipseState>;
  /** 讀取並清零本幀無雙大招節奏重擊震動強度 */
  consumeUltBeatShake: () => number;
  /** 讀取並清零本幀無雙大招爆發頓幀時間（秒） */
  consumeUltBeatHitstop: () => number;
  /** 釋放幾何體與材質資源 */
  dispose: () => void;
}

export interface PlayerEclipseState {
  active: boolean;
  weapon: WeaponId;
  progress: number;
  remaining: number;
  duration: number;
}

type HeavyKind =
  | 'gs_c1'
  | 'gs_c2'
  | 'gs_c3'
  | 'gs_c4'
  | 'gs_c5'
  | 'tb_c1'
  | 'tb_c1_finisher'
  | 'tb_c2'
  | 'tb_c2_finisher'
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
  | 'kt_c1_flash'
  | 'kt_c2'
  | 'kt_c3'
  | 'kt_c4'
  | 'kt_c5';

function getWeaponLightMaxSteps(weapon: WeaponId): number {
  return weapon === 'twinblades' || weapon === 'katana' ? 3 : 4;
}

function getDefaultHeavyKindForWeapon(weapon: WeaponId): HeavyKind {
  switch (weapon) {
    case 'twinblades':
      return 'tb_c1';
    case 'katana':
      return 'kt_c1';
    case 'blood_scythe':
      return 'bs_c1';
    case 'moon_staff':
      return 'ms_c1';
    case 'starlight_bow':
      return 'sb_c1';
    default:
      return 'gs_c1';
  }
}

function isChainableHeavy(hk: HeavyKind, chainStep: number): boolean {
  return (
    (hk === 'gs_c1' && chainStep < 2) ||
    (hk.startsWith('gs_') && hk !== 'gs_c1' && chainStep < (hk === 'gs_c5' ? 4 : 3)) ||
    hk === 'tb_c1' ||
    hk === 'tb_c2' ||
    hk === 'tb_c3' ||
    hk === 'kt_c1' ||
    hk === 'kt_c4' ||
    hk === 'bs_c1' ||
    hk === 'ms_c1' ||
    hk === 'sb_c1' ||
    hk === 'sb_c2'
  );
}

// 模組層級重用向量（確保遊戲迴圈零 GC）
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeOutQuad(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) * (1 - c);
}

function easeOutQuart(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 4);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

/**
 * 非線性爆發揮砍曲線（Anticipation -> Snap Slash -> Follow-through）：
 * - 0.00 ~ 0.25：蓄力起手（25%）
 * - 0.25 ~ 0.45：極速掃過大弧度揮斬（20%）
 * - 0.45 ~ 1.00：慣性延伸收勢與回正（55%）
 */
function evalSlashCurve(t: number): {
  phase: 'windup' | 'snap' | 'follow';
  windupE: number;
  snapE: number;
  followHoldOvershoot: number;
  returnE: number;
} {
  if (t < 0.25) {
    return {
      phase: 'windup',
      windupE: easeOutQuad(t / 0.25),
      snapE: 0,
      followHoldOvershoot: 0,
      returnE: 0,
    };
  }
  if (t < 0.45) {
    return {
      phase: 'snap',
      windupE: 1,
      snapE: easeOutQuart((t - 0.25) / 0.2),
      followHoldOvershoot: 0,
      returnE: 0,
    };
  }
  const followT = Math.min(1, (t - 0.45) / 0.55);
  const holdPhase = 0.28;
  const followHoldOvershoot =
    followT < holdPhase ? Math.sin((followT / holdPhase) * Math.PI) * 0.065 : 0;
  const returnE = followT < holdPhase ? 0 : easeInOutQuad((followT - holdPhase) / (1 - holdPhase));
  return {
    phase: 'follow',
    windupE: 1,
    snapE: 1,
    followHoldOvershoot,
    returnE,
  };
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
    setWeaponRefinementTier,
    applySkin,
    applyCloak,
    applyCustomCosmetics,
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

  let currentWeapon: WeaponId = 'greatsword';
  let nextAttackId = 1;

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
    lightComboStep: 0,
    heavyKind: 'gs_c1' as HeavyKind,
    heavyChainStep: 1,
    queuedAction: null as 'light' | 'heavy' | null,
    heavyHeld: false,
    comboResetTimer: 0,
    comboLabel: '',
    comboLabelTimer: 0,

    attackTimer: 0,
    attackDuration: 0.44,
    attackId: 0,
    inHitWindow: false,
    snapFreezeTimer: 0,
    pendingLungeSpeed: 0,
    pendingLungePassThrough: false,
    currentDamage: 34,
    currentReach: 2.6,
    currentRadius: 0.55,
    currentIsRadial: false,
    currentKnockbackScale: 1.0,
    currentKnockup: 0,
    currentStunDuration: 0,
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
    beamZoneRef: null as BeamZoneHandle | null,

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
    dodgeAttackWindowTimer: 0,
    isDodgeLeapSlash: false,
    leapImpactPending: false,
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

    // 無雙大招「月蝕降臨」持續型動作狀態（六把武器專屬覺醒節奏）
    ultEclipseTimer: 0,
    ultEclipseDuration: 0,
    ultEclipseWeapon: 'greatsword' as WeaponId,
    ultBeatShake: 0,
    ultBeatHitstop: 0,
    ultTwinTimer: 0,
    ultTwinSlashCount: 0,
    ultTwinFinaleDone: false,
    ultTwinCenterX: 0,
    ultTwinCenterZ: 0,
    ultGreatswordTimer: 0,
    ultGreatswordStep: 0,
    ultGreatswordSlamX: 0,
    ultGreatswordSlamZ: 0,
    ultScytheTimer: 0,
    ultScytheStep: 0,
    ultScytheHealTotal: 0,
    ultStaffTimer: 0,
    ultStaffStep: 0,
    ultStaffCenterX: 0,
    ultStaffCenterZ: 0,
    ultBowTimer: 0,
    ultBowStep: 0,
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

    // 披風滑翔狀態與造型／披風／豪華版外觀搭配追蹤
    gliding: false,
    skinId: 'moonlight_knight' as SkinId,
    cloakId: 'moonlight_short_cape' as CloakId,
    customCosmetics: { ...DEFAULT_EQUIPPED_COSMETICS } as EquippedCosmetics,

    // 四大風格共鳴套裝與武器熔煉進階加成狀態
    fashionBonuses: createNeutralResonanceBonuses() as FashionResonanceBonuses,
    weaponRefinementTier: 0,
    postUltBladeWaveTimer: 0,
    postUltWaveFired: false,
    starShieldActive: false,
    starShieldCooldown: 0,
    eclipseSunBrandCooldown: 0,
    normalAttackChainCounter: 0,
    pendingChainLightningTrigger: false,

    // 最新移動方向（供連段鎖向、閃避與後空翻使用）
    lastInputX: 0,
    lastInputZ: 0,
    lastInputLenSq: 0,
  };

  // 披風滑翔尾跡、通用粒子與五把武器 3D 特效／投射物物件池由 playerEffects 模組統一管理
  const playerEffects = createPlayerEffects(scene, bodyPivot, root, {
    allocAttackId: () => allocAttackId(),
    scaleDamage: (baseDamage: number) => scaleDamage(baseDamage),
    rollExtraHitCrit: (alreadyCrit?: boolean) => rollExtraHitCrit(alreadyCrit),
    getCombatModifiers: () => ({
      poiseBreakMultBonus: state.awakeningBonuses.poiseBreakMultBonus,
      resonanceRadiusMult: state.spiritSkillParams.resonanceRadiusMult,
      spiritPoiseBreakMult: state.spiritSkillParams.spiritPoiseBreakMult,
      leapAndHeavyDamageMult: state.fashionBonuses.leapAndHeavyDamageMult,
    }),
    isHeavyOrLeapAction: () => state.actionMode === 'heavy' || state.isDodgeLeapSlash,
    isDodgeLeapSlash: () => state.actionMode === 'light' && state.isDodgeLeapSlash,
    onEclipseBrandHit: (hitX, hitZ, refDamage) => triggerEclipseSunBrand(hitX, hitZ, refDamage),
    emitRadialPulse: (
      x,
      z,
      reach,
      damage,
      knockbackScale,
      onHit,
      comboStep,
      y,
      slowDuration,
      poiseOverride,
      shieldBreakMult,
      isCrit,
      isUlt,
      isUltFinale,
      knockup,
      stunDuration
    ) =>
      emitRadialPulse(
        x,
        z,
        reach,
        damage,
        knockbackScale,
        onHit,
        comboStep,
        y,
        slowDuration,
        poiseOverride,
        shieldBreakMult,
        isCrit,
        isUlt,
        isUltFinale,
        knockup,
        stunDuration
      ),
    onBeamRemoved: (beam) => {
      if (state.beamZoneRef === beam) {
        state.beamZoneRef = null;
      }
    },
  });

  function getActiveTrailColors(): { trailColor: number; accentColor: number } {
    const customTrail = resolveCustomTrailPalette(state.customCosmetics.trailStyle);
    if (customTrail) {
      return {
        trailColor: customTrail.glideColor,
        accentColor: customTrail.accentColor,
      };
    }
    return resolveTrailColors(state.skinId, state.cloakId);
  }

  function syncTrailAndSlashVisuals(): void {
    const { trailColor, accentColor } = getActiveTrailColors();
    playerEffects.setTrailColors(trailColor, accentColor);
    const customTrail = resolveCustomTrailPalette(state.customCosmetics.trailStyle);
    if (customTrail) {
      playerEffects.setCustomSlashStyle(
        customTrail.primaryColor,
        customTrail.coreColor,
        Boolean(customTrail.iridescent)
      );
    } else {
      playerEffects.setCustomSlashStyle(null, null, false);
    }
    syncSlashColorForWeapon(currentWeapon);
  }

  {
    const { trailColor, accentColor } = getActiveTrailColors();
    playerEffects.setTrailColors(trailColor, accentColor);
  }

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
    const customTrail = resolveCustomTrailPalette(state.customCosmetics.trailStyle);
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

    if (customTrail) {
      if (customTrail.iridescent) {
        const h = (state.elapsed * 0.42) % 1;
        slashMat.color.setHSL(h, 0.9, 0.62);
        slashCoreMat.color.setHex(customTrail.coreColor);
      } else {
        slashMat.color.setHex(customTrail.primaryColor);
        slashCoreMat.color.setHex(customTrail.coreColor);
      }
      slamRingMat.color.setHex(customTrail.primaryColor);
      return;
    }

    if (overrideHex !== undefined) {
      slashMat.color.setHex(overrideHex);
      slashCoreMat.color.setHex(
        overrideHex === 0xf43f5e || overrideHex === 0xe11d48 ? 0xffe4e6 : 0xe0f2fe
      );
      slamRingMat.color.setHex(overrideHex);
      return;
    }
    if (weapon === 'blood_scythe') {
      slashMat.color.setHex(0xf43f5e);
      slashCoreMat.color.setHex(0xfda4af);
      slamRingMat.color.setHex(0xf43f5e);
    } else if (weapon === 'katana') {
      slashMat.color.setHex(0xe11d48);
      slashCoreMat.color.setHex(0xffe4e6);
      slamRingMat.color.setHex(0xe11d48);
    } else if (weapon === 'twinblades') {
      slashMat.color.setHex(0x2dd4bf);
      slashCoreMat.color.setHex(0xccfbf1);
      slamRingMat.color.setHex(0x2dd4bf);
    } else {
      slashMat.color.setHex(0x38bdf8);
      slashCoreMat.color.setHex(0xe0f2fe);
      slamRingMat.color.setHex(0x38bdf8);
    }
  }

  function rollKatanaCritDamage(
    baseDmg: number,
    critChance: number,
    critMult: number
  ): { damage: number; isCrit: boolean } {
    const bonusChance =
      (state.skyBuffTimer > 0 ? 0.25 : 0) +
      state.awakeningBonuses.critChanceBonus +
      state.fashionBonuses.critChanceBonus;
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
      (state.skyBuffTimer > 0 ? 0.28 : 0) +
      state.awakeningBonuses.critChanceBonus +
      state.fashionBonuses.critChanceBonus;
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
        if (currentWeapon === 'starlight_bow' || currentWeapon === 'moon_staff') {
          const fwdX = Math.sin(state.facingYaw);
          const fwdZ = Math.cos(state.facingYaw);
          state.lungeVx += fwdX * 5.2 * bonuses.perfectDodgeDashBoost;
          state.lungeVz += fwdZ * 5.2 * bonuses.perfectDodgeDashBoost;
        } else {
          state.pendingLungeSpeed += 5.2 * bonuses.perfectDodgeDashBoost;
        }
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

  const spawnSkillBurst = (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    life: number
  ): void => {
    const customTrail = resolveCustomTrailPalette(state.customCosmetics.trailStyle);
    let resolvedColor = colorHex;
    // 保留治療回血綠光（0x34d399），其餘連段、重劈與 9 種無雙爆發粒子同步套用自訂刀光色票
    if (customTrail && colorHex !== 0x34d399) {
      if (customTrail.iridescent) {
        resolvedColor = slashMat.color.getHex();
      } else {
        const useCoreTone =
          colorHex === 0xfacc15 ||
          colorHex === 0xfef08a ||
          colorHex === 0xffe4e6 ||
          colorHex === 0xfda4af ||
          colorHex === 0xe0f2fe ||
          colorHex === 0xc084fc;
        resolvedColor = useCoreTone ? customTrail.coreColor : customTrail.primaryColor;
      }
    }
    playerEffects.spawnBurstParticles(x, y, z, resolvedColor, count, speed, life);
  };

  function triggerEclipseSunBrand(hitX: number, hitZ: number, refDamage: number): void {
    const pct = state.fashionBonuses.eclipseSunBrandPct;
    if (pct <= 0 || state.eclipseSunBrandCooldown > 0 || refDamage <= 0) return;
    state.eclipseSunBrandCooldown = 0.28;
    const brandDamage = Math.max(8, Math.round(refDamage * pct));
    const attackId = allocAttackId();
    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;
    const backstabMult = state.fashionBonuses.staggerOrBackstabDamageMult;
    frameAoEPulses.push({
      active: true,
      comboStep: 3,
      attackId,
      damage: brandDamage,
      origin: new THREE.Vector3(hitX, state.currentGroundY, hitZ),
      forward: new THREE.Vector3(0, 0, 1),
      bladeBase: new THREE.Vector3(hitX, state.currentGroundY, hitZ),
      bladeTip: new THREE.Vector3(hitX, state.currentGroundY, hitZ),
      reach: 3.25,
      radius: 0,
      isRadial: true,
      knockbackScale: 0.75,
      poiseDamage: Math.round(24 * poiseBonusMult),
      shieldBreakMult: 1.35 + state.awakeningBonuses.poiseBreakMultBonus,
      isHeavyOrUlt: true,
      isCrit: false,
      isUlt: false,
      isUltFinale: false,
      staggerOrBackstabMult: backstabMult > 1 ? backstabMult : undefined,
    });
    playerEffects.spawnWeaponSlash({
      kind: 'impact_ring',
      x: hitX,
      z: hitZ,
      colorHex: 0xfbbf24,
      startScale: 0.4,
      endScale: 3.35,
      life: 0.34,
      y: state.currentGroundY + 0.085,
    });
    playerEffects.spawnWeaponSlash({
      kind: 'impact_ring',
      x: hitX,
      z: hitZ,
      colorHex: 0xfef08a,
      startScale: 0.25,
      endScale: 2.35,
      life: 0.28,
      y: state.currentGroundY + 0.115,
    });
    playerEffects.spawnBurstParticles(hitX, state.currentGroundY + 0.95, hitZ, 0xfbbf24, 14, 6.8, 0.34);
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
    isUltFinale = false,
    knockup?: number,
    stunDuration?: number
  ): void {
    const attackId = allocAttackId();
    const pulseCrit = damage > 0 ? rollExtraHitCrit(isCrit) : { isCrit: false, damageMult: 1.0 };
    const ultFinaleScale = isUltFinale ? state.fashionBonuses.ultFinaleDamageMult : 1;
    const isHeavyOrLeap = !isUlt && (state.actionMode === 'heavy' || state.isDodgeLeapSlash);
    const leapHeavyScale = isHeavyOrLeap ? state.fashionBonuses.leapAndHeavyDamageMult : 1;
    const effectiveDamage = Math.round(damage * pulseCrit.damageMult * ultFinaleScale * leapHeavyScale);
    const scaledFinalDamage = scaleDamage(effectiveDamage);
    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;
    const basePoise = poiseOverride ?? (comboStep >= 3 ? 52 : 24);
    const mergedShieldBreak =
      (shieldBreakMult ?? 1.0) + state.awakeningBonuses.poiseBreakMultBonus;
    const backstabMult = state.fashionBonuses.staggerOrBackstabDamageMult;
    const canTriggerBrand = (isUlt || state.isDodgeLeapSlash) && state.fashionBonuses.eclipseSunBrandPct > 0;
    frameAoEPulses.push({
      active: true,
      comboStep,
      attackId,
      damage: scaledFinalDamage,
      origin: new THREE.Vector3(x, y, z),
      forward: new THREE.Vector3(0, 0, 1),
      bladeBase: new THREE.Vector3(x, y, z),
      bladeTip: new THREE.Vector3(x, y, z),
      reach,
      radius: 0,
      isRadial: true,
      knockbackScale,
      knockup,
      stunDuration,
      slowDuration,
      poiseDamage: Math.round(basePoise * poiseBonusMult),
      shieldBreakMult: mergedShieldBreak > 1.0 ? mergedShieldBreak : undefined,
      isHeavyOrUlt: comboStep >= 3,
      isCrit: pulseCrit.isCrit,
      isUlt,
      isUltFinale,
      staggerOrBackstabMult: backstabMult > 1 ? backstabMult : undefined,
      onHit: canTriggerBrand
        ? (hx, hz) => {
            onHit?.(hx, hz);
            triggerEclipseSunBrand(hx, hz, scaledFinalDamage);
          }
        : onHit,
    });
  }

  function emitLinePulse(
    startX: number,
    startZ: number,
    dirX: number,
    dirZ: number,
    length: number,
    widthRadius: number,
    damage: number,
    knockbackScale: number,
    onHit?: (hitX: number, hitZ: number) => void,
    y = state.currentGroundY,
    poiseOverride = 140,
    shieldBreakMult = 2.4,
    isCrit = true,
    isUlt = true,
    isUltFinale = true
  ): void {
    const attackId = allocAttackId();
    const pulseCrit = damage > 0 ? rollExtraHitCrit(isCrit) : { isCrit: false, damageMult: 1.0 };
    const ultFinaleScale = isUltFinale ? state.fashionBonuses.ultFinaleDamageMult : 1;
    const effectiveDamage = Math.round(damage * pulseCrit.damageMult * ultFinaleScale);
    const scaledFinalDamage = scaleDamage(effectiveDamage);
    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;
    const mergedShieldBreak = shieldBreakMult + state.awakeningBonuses.poiseBreakMultBonus;
    const backstabMult = state.fashionBonuses.staggerOrBackstabDamageMult;
    const canTriggerBrand = isUlt && state.fashionBonuses.eclipseSunBrandPct > 0;
    frameAoEPulses.push({
      active: true,
      comboStep: 3,
      attackId,
      damage: scaledFinalDamage,
      origin: new THREE.Vector3(startX, y, startZ),
      forward: new THREE.Vector3(dirX, 0, dirZ),
      bladeBase: new THREE.Vector3(startX, y, startZ),
      bladeTip: new THREE.Vector3(startX + dirX * length, y, startZ + dirZ * length),
      reach: 0,
      radius: widthRadius,
      isRadial: true,
      knockbackScale,
      poiseDamage: Math.round(poiseOverride * poiseBonusMult),
      shieldBreakMult: mergedShieldBreak,
      isHeavyOrUlt: true,
      isCrit: pulseCrit.isCrit,
      isUlt,
      isUltFinale,
      staggerOrBackstabMult: backstabMult > 1 ? backstabMult : undefined,
      onHit: canTriggerBrand
        ? (hx, hz) => {
            onHit?.(hx, hz);
            triggerEclipseSunBrand(hx, hz, scaledFinalDamage);
          }
        : onHit,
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

  function refreshSoftLockFromFacing(): void {
    if (state.hasLockedTarget) {
      state.hasSoftLockTarget = false;
      return;
    }
    const opts = getAttackSoftLockOptions(false);
    const prevInputLenSq = state.lastInputLenSq;
    state.lastInputLenSq = 0;
    const softTarget = findBestSoftLockTarget(opts);
    state.lastInputLenSq = prevInputLenSq;
    if (softTarget) {
      const targetYaw = Math.atan2(softTarget.x - state.x, softTarget.z - state.z);
      const diff = wrapAngleDiff(state.facingYaw, targetYaw);
      if (Math.abs(diff) <= opts.maxTurnRad) {
        state.hasSoftLockTarget = true;
        state.softLockTarget.copy(softTarget);
        return;
      }
    }
    state.hasSoftLockTarget = false;
  }

  function getWeaponStandoffDistance(): number {
    if (currentWeapon === 'blood_scythe') return 1.65;
    if (currentWeapon === 'katana') return 1.25;
    if (currentWeapon === 'twinblades') return 1.08;
    return 1.38;
  }

  function triggerSlashReleaseLunge(
    baseSpeed = state.pendingLungeSpeed,
    isPassThrough = state.pendingLungePassThrough
  ): void {
    if (currentWeapon === 'starlight_bow') return;

    if (!state.hasLockedTarget) {
      refreshSoftLockFromFacing();
    }

    let finalSpeed = baseSpeed;
    const tgt = state.hasLockedTarget
      ? state.lockedTarget
      : state.hasSoftLockTarget
        ? state.softLockTarget
        : null;

    if (tgt && currentWeapon !== 'moon_staff') {
      const dx = tgt.x - state.x;
      const dz = tgt.z - state.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.05) {
        const targetYaw = Math.atan2(dx, dz);
        const diff = wrapAngleDiff(state.facingYaw, targetYaw);
        const maxPullTurn = state.hasLockedTarget ? Math.PI : Math.PI * 0.42;
        if (Math.abs(diff) <= maxPullTurn) {
          state.facingYaw += diff * (state.hasLockedTarget ? 1.0 : 0.86);
        }
        const standoff = getWeaponStandoffDistance();
        if (isPassThrough) {
          finalSpeed = Math.max(baseSpeed, Math.min(20.0, dist * 4.4));
        } else if (dist <= standoff) {
          finalSpeed = 0;
        } else {
          const gap = dist - standoff;
          const pullCap = Math.max(baseSpeed * 1.45, 13.5);
          finalSpeed = Math.min(pullCap, Math.max(baseSpeed, gap * 5.2));
        }
      }
    }

    if (finalSpeed > 0.05) {
      state.lungeVx = Math.sin(state.facingYaw) * finalSpeed;
      state.lungeVz = Math.cos(state.facingYaw) * finalSpeed;
    } else {
      state.lungeVx = 0;
      state.lungeVz = 0;
    }
  }

  function triggerSnapSlashEffects(
    colorHex: number,
    isFinisher = false,
    dualArc = false,
    snapFreezeSec = isFinisher ? 0.022 : 0.013
  ): void {
    const customTrail = resolveCustomTrailPalette(state.customCosmetics.trailStyle);
    const activeColorHex = customTrail
      ? customTrail.iridescent
        ? slashMat.color.getHex()
        : customTrail.primaryColor
      : colorHex;

    state.slashActive = true;
    state.slashFadeTimer = 0;
    state.slashFadeDuration = isFinisher ? 0.24 : 0.19;
    slashVfx.visible = true;
    if (dualArc) {
      slashVfx2.visible = true;
    }
    slashMat.opacity = 1.0;
    slashCoreMat.opacity = 1.0;
    state.snapFreezeTimer = Math.max(state.snapFreezeTimer, snapFreezeSec);

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);
    const sparkX = state.x + fwdX * (isFinisher ? 1.35 : 1.05);
    const sparkZ = state.z + fwdZ * (isFinisher ? 1.35 : 1.05);
    spawnSkillBurst(
      sparkX,
      state.y + 0.92,
      sparkZ,
      activeColorHex,
      isFinisher ? 11 : 6,
      isFinisher ? 6.2 : 4.6,
      isFinisher ? 0.26 : 0.18
    );

    if (isFinisher || currentWeapon === 'katana') {
      playerEffects.spawnWeaponSlash({
        kind: 'katana_flash',
        x: sparkX,
        y: state.y + 0.94,
        z: sparkZ,
        length: isFinisher ? 4.4 : 3.2,
        yaw: state.facingYaw + (isFinisher ? 0.18 : 0.08),
        pitch: isFinisher ? 0.12 : 0.05,
        roll: isFinisher ? 0.34 : 0.22,
        maxLife: isFinisher ? 0.22 : 0.17,
        colorHex: activeColorHex,
      });
    }
  }

  function startDodgeLeapSlash(): void {
    beginDodgeLeapSlashImpl();
    applyAwakeningToAction();
  }

  function beginDodgeLeapSlashImpl(): void {
    state.actionMode = 'light';
    state.isDodgeLeapSlash = true;
    state.leapImpactPending = true;
    state.dodgeAttackWindowTimer = 0;
    state.gliding = false;
    state.lightComboStep = 1;
    state.lastActionWasHeavy = false;
    state.queuedAction = null;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.attackId = allocAttackId();
    state.inHitWindow = false;
    state.snapFreezeTimer = 0;
    state.pendingLungeSpeed = 0;
    state.pendingLungePassThrough = false;
    state.stepBurstIndex = 0;
    state.stepEventFired = false;
    state.slamImpactDone = false;
    state.crimsonHealNotified = false;
    state.resonanceWaveFired = false;
    state.postUltWaveFired = false;
    state.normalAttackChainCounter += 1;
    if (
      state.fashionBonuses.chainLightningEvery4th &&
      state.normalAttackChainCounter % 4 === 0
    ) {
      state.pendingChainLightningTrigger = true;
    }
    state.bodyBackflipAngle = 0;
    state.currentIsCrit = false;
    state.currentKnockup = 0;
    state.currentStunDuration = 0;
    state.currentShieldBreakMult = 1.35;
    state.currentOnHit = undefined;
    slashVfx2.visible = false;
    syncSlashColorForWeapon(currentWeapon);

    alignAttackFacing(false);
    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    // 閃避騰躍起跳衝量：向前方／鎖定目標躍起，落地瞬間接續重劈打點
    state.grounded = false;
    state.vy = currentWeapon === 'greatsword' ? 6.9 : currentWeapon === 'blood_scythe' ? 6.7 : 6.4;
    state.squash = 1.24;
    state.earPitchVel += 5.5;
    state.lungeVx = fwdX * 5.6;
    state.lungeVz = fwdZ * 5.6;
    soundManager.playJump();

    if (currentWeapon === 'moon_staff') {
      setActiveComboLabel('閃避躍擊 · 星隕三連星彈');
      state.attackDuration = 0.36;
      state.currentDamage = 0;
      state.currentReach = 0;
      state.currentRadius = 0;
      state.currentIsRadial = false;
      state.currentPoiseDamage = 28;
      state.currentKnockbackScale = 1.0;
      soundManager.playMagicCast();
      return;
    }

    if (currentWeapon === 'starlight_bow') {
      setActiveComboLabel('閃避躍射 · 飛燕三連矢');
      state.attackDuration = 0.32;
      state.currentDamage = 0;
      state.currentReach = 0;
      state.currentRadius = 0;
      state.currentIsRadial = false;
      state.currentPoiseDamage = 26;
      state.currentKnockbackScale = 1.0;
      soundManager.playBowShoot(1.05);
      return;
    }

    if (currentWeapon === 'katana') {
      const crit = rollKatanaCritDamage(46, 0.58, 1.82);
      state.currentIsCrit = crit.isCrit;
      state.currentDamage = crit.damage;
      state.currentPoiseDamage = crit.isCrit ? 76 : 58;
      state.currentShieldBreakMult = 1.95;
      setActiveComboLabel(crit.isCrit ? '閃避躍斬 · 飛燕斷龍 ⚡會心' : '閃避躍斬 · 飛燕斷龍');
      state.attackDuration = 0.42;
      state.currentReach = 3.45;
      state.currentRadius = 0.82;
      state.currentIsRadial = false;
      state.currentKnockbackScale = 1.15;
      state.pendingLungeSpeed = 12.8;
      slashPivot.rotation.set(0.06, 0, Math.PI * 0.48);
      soundManager.playKatanaDraw();
      soundManager.playKatanaSlash(2);
      return;
    }

    if (currentWeapon === 'twinblades') {
      setActiveComboLabel('閃避躍斬 · 疾風十字墜斬');
      state.attackDuration = 0.42;
      state.currentDamage = 36;
      state.currentReach = 2.65;
      state.currentRadius = 0.72;
      state.currentIsRadial = true;
      state.currentPoiseDamage = 34;
      state.currentKnockbackScale = 1.15;
      state.pendingLungeSpeed = 11.4;
      slashPivot.rotation.set(0.08, 0, Math.PI * 0.46);
      slashPivot2.rotation.set(-0.08, 0, -Math.PI * 0.46);
      soundManager.playTwinSlash(3);
      return;
    }

    if (currentWeapon === 'blood_scythe') {
      setActiveComboLabel('閃避躍斬 · 血月斷頭鍘');
      state.attackDuration = 0.48;
      state.currentDamage = 48;
      state.currentReach = 4.1;
      state.currentRadius = 0.94;
      state.currentIsRadial = false;
      state.currentPoiseDamage = 40;
      state.currentKnockbackScale = 1.25;
      state.pendingLungeSpeed = 10.2;
      slashPivot.rotation.set(0.06, 0, Math.PI * 0.48);
      soundManager.playSlash(3);
      return;
    }

    // 黑暗符文大劍
    setActiveComboLabel('閃避躍斬 · 破空重劈');
    state.attackDuration = 0.5;
    state.currentDamage = 52;
    state.currentReach = 3.35;
    state.currentRadius = 0.88;
    state.currentIsRadial = false;
    state.currentPoiseDamage = 44;
    state.currentShieldBreakMult = 1.45;
    state.currentKnockbackScale = 1.35;
    state.pendingLungeSpeed = 10.6;
    slashPivot.rotation.set(0.06, 0, Math.PI * 0.5);
    soundManager.playSlash(3);
  }

  function startLightStep(step: number): void {
    beginLightStepImpl(step);
    applyAwakeningToAction();
  }

  function beginLightStepImpl(step: number): void {
    state.actionMode = 'light';
    state.isDodgeLeapSlash = false;
    state.leapImpactPending = false;
    state.dodgeAttackWindowTimer = 0;
    state.gliding = false;
    state.lightComboStep = step;
    state.lastActionWasHeavy = false;
    state.queuedAction = null;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.attackId = allocAttackId();
    state.inHitWindow = false;
    state.snapFreezeTimer = 0;
    state.pendingLungeSpeed = 0;
    state.pendingLungePassThrough = false;
    state.lungeVx *= 0.25;
    state.lungeVz *= 0.25;
    state.stepBurstIndex = 0;
    state.stepEventFired = false;
    state.slamImpactDone = false;
    state.crimsonHealNotified = false;
    state.resonanceWaveFired = false;
    state.postUltWaveFired = false;
    state.normalAttackChainCounter += 1;
    if (
      state.fashionBonuses.chainLightningEvery4th &&
      state.normalAttackChainCounter % 4 === 0
    ) {
      state.pendingChainLightningTrigger = true;
    }
    state.bodyBackflipAngle = 0;
    state.currentIsCrit = false;
    state.currentPoiseDamage = step === 4 ? 28 : 20;
    state.currentKnockup = 0;
    state.currentStunDuration = 0;
    state.currentShieldBreakMult = 1.0;
    state.currentOnHit = undefined;
    slashVfx2.visible = false;
    syncSlashColorForWeapon(currentWeapon);

    alignAttackFacing(false);

    if (currentWeapon === 'greatsword') {
      state.currentRadius = 0.6;
      state.currentIsRadial = false;
      if (step === 1) {
        setActiveComboLabel('L1 · 符文重橫掃');
        state.attackDuration = 0.45;
        state.currentDamage = 36;
        state.currentReach = 2.7;
        state.currentPoiseDamage = 26;
        state.currentKnockbackScale = 1.05;
        state.pendingLungeSpeed = 5.8;
        slashPivot.rotation.set(0, 0, 0);
      } else if (step === 2) {
        setActiveComboLabel('L2 · 反手重斜撩');
        state.attackDuration = 0.42;
        state.currentDamage = 40;
        state.currentReach = 2.75;
        state.currentPoiseDamage = 28;
        state.currentKnockbackScale = 1.1;
        state.pendingLungeSpeed = 7.2;
        slashPivot.rotation.set(0.14, 0, -0.44);
      } else if (step === 3) {
        setActiveComboLabel('L3 · 沉重旋身斬');
        state.attackDuration = 0.47;
        state.currentDamage = 48;
        state.currentReach = 2.9;
        state.currentPoiseDamage = 34;
        state.currentKnockbackScale = 1.2;
        state.pendingLungeSpeed = 8.6;
        slashPivot.rotation.set(0, 0, 0.14);
      } else {
        setActiveComboLabel('L4 · 跳躍碎地劈');
        state.attackDuration = 0.54;
        state.currentDamage = 58;
        state.currentReach = 3.05;
        state.currentPoiseDamage = 42;
        state.currentKnockbackScale = 1.4;
        state.pendingLungeSpeed = 11.4;
        slashPivot.rotation.set(0, 0, Math.PI * 0.5);
        if (state.grounded) {
          state.grounded = false;
          state.vy = 4.9;
          state.squash = 1.2;
        }
      }
      soundManager.playSlash(Math.min(3, step));
      return;
    }

    if (currentWeapon === 'twinblades') {
      state.currentRadius = 0.46;
      if (step === 1) {
        setActiveComboLabel('L1 · 月影閃斬');
        state.attackDuration = 0.22;
        state.currentDamage = 19;
        state.currentReach = 1.95;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.85;
        state.pendingLungeSpeed = 7.0;
        slashPivot.rotation.set(0.16, 0, 0.48);
      } else if (step === 2) {
        setActiveComboLabel('L2 · 雙星迴旋');
        state.attackDuration = 0.21;
        state.currentDamage = 22;
        state.currentReach = 2.05;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.88;
        state.pendingLungeSpeed = 8.2;
        slashPivot.rotation.set(0.14, 0, -0.46);
      } else {
        setActiveComboLabel('L3 · 疾風十字旋斬');
        state.attackDuration = 0.24;
        state.currentDamage = 27;
        state.currentReach = 2.25;
        state.currentIsRadial = true;
        state.currentPoiseDamage = 28;
        state.currentKnockbackScale = 1.0;
        state.pendingLungeSpeed = 11.2;
        slashPivot.rotation.set(0, 0, 0);
        slashPivot2.rotation.set(0.14, 0, -0.52);
        state.earRollVel += 7.5;
      }
      soundManager.playTwinSlash(Math.min(3, step));
      return;
    }

    if (currentWeapon === 'moon_staff') {
      const labels = ['L1 · 星輝魔彈', 'L2 · 月輪光矢', 'L3 · 紫星追蹤彈', 'L4 · 雙星聚法球'];
      setActiveComboLabel(labels[Math.min(3, step - 1)]);
      state.attackDuration = step === 4 ? 0.33 : 0.28;
      state.currentDamage = 0;
      const staffFwdX = Math.sin(state.facingYaw);
      const staffFwdZ = Math.cos(state.facingYaw);
      state.lungeVx = staffFwdX * 1.4;
      state.lungeVz = staffFwdZ * 1.4;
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
        state.pendingLungeSpeed = 8.8;
        slashPivot.rotation.set(0.1, 0, -0.24);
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
        state.pendingLungeSpeed = 5.8;
        slashPivot.rotation.set(0, 0, 0.08);
      } else if (step === 2) {
        setActiveComboLabel('L2 · 逆血回勾');
        state.attackDuration = 0.37;
        state.currentDamage = 38;
        state.currentReach = 3.75;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.1;
        state.pendingLungeSpeed = 7.0;
        slashPivot.rotation.set(0.12, 0, -0.28);
      } else if (step === 3) {
        setActiveComboLabel('L3 · 猩紅雙弧斬');
        state.attackDuration = 0.4;
        state.currentDamage = 42;
        state.currentReach = 3.85;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.15;
        state.pendingLungeSpeed = 8.4;
        slashPivot.rotation.set(-0.08, 0, 0.24);
      } else {
        setActiveComboLabel('L4 · 死神斷罪');
        state.attackDuration = 0.46;
        state.currentDamage = 48;
        state.currentReach = 4.0;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.25;
        state.pendingLungeSpeed = 11.0;
        slashPivot.rotation.set(0, 0, 0);
        state.earRollVel += 8.0;
      }
      soundManager.playSlash(Math.min(3, step));
      return;
    }

    if (currentWeapon === 'katana') {
      state.currentRadius = 0.62;
      state.currentShieldBreakMult = 1.9;
      if (step === 1) {
        const crit = rollKatanaCritDamage(36, 0.48, 1.78);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 66 : 50;
        setActiveComboLabel(crit.isCrit ? 'L1 · 居合踏前斬 ⚡會心破防' : 'L1 · 居合踏前斬');
        state.attackDuration = 0.27;
        state.currentReach = 2.9;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.95;
        state.pendingLungeSpeed = 16.8;
        slashPivot.rotation.set(0.1, 0, 0.26);
        soundManager.playKatanaDraw();
        soundManager.playKatanaSlash(1);
      } else if (step === 2) {
        const crit = rollKatanaCritDamage(40, 0.52, 1.8);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 70 : 54;
        setActiveComboLabel(crit.isCrit ? 'L2 · 緋紅逆袈裟 ⚡會心' : 'L2 · 緋紅逆袈裟');
        state.attackDuration = 0.25;
        state.currentReach = 2.9;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.95;
        state.pendingLungeSpeed = 10.0;
        slashPivot.rotation.set(0.14, 0, -0.44);
        soundManager.playKatanaSlash(2);
      } else {
        const crit = rollKatanaCritDamage(54, 0.6, 1.9);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 96 : 74;
        state.currentShieldBreakMult = 2.1;
        setActiveComboLabel(crit.isCrit ? 'L3 · 居合迅影穿身斬 ⚡極限會心' : 'L3 · 居合迅影穿身斬');
        state.attackDuration = 0.31;
        state.currentReach = 3.25;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.2;
        state.invulnTimer = Math.max(state.invulnTimer, 0.28);
        state.pendingLungeSpeed = 18.4;
        state.pendingLungePassThrough = true;
        slashPivot.rotation.set(0.06, 0, 0.14);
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
    state.isDodgeLeapSlash = false;
    state.leapImpactPending = false;
    state.dodgeAttackWindowTimer = 0;
    state.gliding = false;
    state.heavyKind = kind;
    state.heavyChainStep = chainStep;
    state.lastActionWasHeavy = true;
    state.queuedAction = null;
    state.comboResetTimer = 0;
    state.attackTimer = 0;
    state.attackId = allocAttackId();
    state.inHitWindow = false;
    state.snapFreezeTimer = 0;
    state.pendingLungeSpeed = 0;
    state.pendingLungePassThrough = false;
    state.lungeVx *= 0.25;
    state.lungeVz *= 0.25;
    state.stepBurstIndex = 0;
    state.stepEventFired = false;
    state.slamImpactDone = false;
    state.crimsonHealNotified = false;
    state.bodyBackflipAngle = 0;
    state.beamZoneRef = null;
    state.currentIsCrit = false;
    state.currentPoiseDamage = 48;
    state.currentKnockup = 0;
    state.currentStunDuration = 0;
    state.currentShieldBreakMult = 1.0;
    state.currentOnHit = undefined;
    slashVfx2.visible = false;
    syncSlashColorForWeapon(currentWeapon);

    alignAttackFacing(false);
    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    // -----------------------------------------------------------------
    // ① 黑暗符文大劍重擊連鎖 (C1 破防重斬 / C2 昇龍挑空 / C3 連斬破盾 / C4 360°橫掃轟飛)
    // -----------------------------------------------------------------
    if (kind === 'gs_c1') {
      const isSecond = chainStep === 2;
      setActiveComboLabel(isSecond ? 'C1-2 · 符文震地重擊' : 'C1-1 · 破防蓄力突斬');
      state.attackDuration = isSecond ? 0.5 : 0.44;
      state.currentDamage = isSecond ? 78 : 58;
      state.currentReach = isSecond ? 3.6 : 3.15;
      state.currentRadius = isSecond ? 0.85 : 0.72;
      state.currentIsRadial = isSecond;
      state.currentKnockbackScale = isSecond ? 1.65 : 1.45;
      state.currentPoiseDamage = isSecond ? 94 : 78;
      state.currentShieldBreakMult = isSecond ? 2.0 : 1.95;
      state.currentStunDuration = isSecond ? 1.35 : 0;
      state.pendingLungeSpeed = isSecond ? 8.2 : 10.8;
      slashPivot.rotation.set(0.08, 0, isSecond ? Math.PI * 0.5 : 0.2);
      soundManager.playSlash(3);
      if (isSecond) soundManager.playSkillBurst();
      return;
    }

    if (kind === 'gs_c2') {
      const labels = ['C2-1 · 符文昇龍挑', 'C2-2 · 旋風連斬', 'C2-3 · 斷岳重劈'];
      setActiveComboLabel(labels[Math.min(2, chainStep - 1)]);
      state.attackDuration = chainStep === 3 ? 0.48 : 0.36;
      state.currentDamage = chainStep === 1 ? 46 : chainStep === 2 ? 50 : 64;
      state.currentReach = chainStep === 3 ? 3.1 : 2.9;
      state.currentRadius = 0.68;
      state.currentIsRadial = chainStep === 2;
      state.currentKnockbackScale = chainStep === 1 ? 0.85 : chainStep === 3 ? 1.45 : 1.15;
      state.currentKnockup = chainStep === 1 ? 9.4 : 0;
      state.currentPoiseDamage = chainStep === 3 ? 58 : 44;
      state.pendingLungeSpeed = 7.8 + chainStep * 0.9;
      slashPivot.rotation.set(0, 0, chainStep === 1 ? -0.45 : chainStep === 2 ? 0.1 : Math.PI * 0.5);
      soundManager.playSlash(chainStep >= 3 ? 3 : 2);
      return;
    }

    if (kind === 'gs_c3') {
      const labels = ['C3-1 · 重劍突刺', 'C3-2 · 逆流狂斬', 'C3-3 · 月牙破盾震擊'];
      setActiveComboLabel(labels[Math.min(2, chainStep - 1)]);
      state.attackDuration = chainStep === 3 ? 0.44 : 0.34;
      state.currentDamage = chainStep === 1 ? 46 : chainStep === 2 ? 52 : 72;
      state.currentReach = chainStep === 3 ? 3.3 : 2.95;
      state.currentRadius = 0.7;
      state.currentIsRadial = chainStep === 3;
      state.currentKnockbackScale = chainStep === 3 ? 1.45 : 1.1;
      state.currentPoiseDamage = chainStep === 3 ? 88 : chainStep === 2 ? 54 : 46;
      state.currentShieldBreakMult = chainStep === 3 ? 2.15 : 1.25;
      state.currentStunDuration = chainStep === 3 ? 1.65 : 0;
      state.pendingLungeSpeed = chainStep === 1 ? 10.6 : 7.8 + chainStep * 0.9;
      slashPivot.rotation.set(0, 0, chainStep === 2 ? -0.4 : 0.12);
      soundManager.playSlash(chainStep === 3 ? 3 : 2);
      if (chainStep === 3) soundManager.playSkillBurst();
      return;
    }

    if (kind === 'gs_c4') {
      const labels = ['C4-1 · 破空迴旋', 'C4-2 · 裂地斜劈', 'C4-3 · 蒼穹橫掃崩擊'];
      setActiveComboLabel(labels[Math.min(2, chainStep - 1)]);
      state.attackDuration = chainStep === 3 ? 0.52 : 0.36;
      state.currentDamage = chainStep === 1 ? 50 : chainStep === 2 ? 58 : 80;
      state.currentReach = chainStep === 3 ? 3.7 : 3.35;
      state.currentRadius = 0.74;
      state.currentIsRadial = chainStep !== 2;
      state.currentKnockbackScale = chainStep === 3 ? 1.8 : 1.25;
      state.currentPoiseDamage = chainStep === 3 ? 74 : 52;
      state.currentShieldBreakMult = chainStep === 3 ? 1.75 : 1.25;
      state.pendingLungeSpeed = 8.4 + chainStep * 1.0;
      slashPivot.rotation.set(0, 0, chainStep === 3 ? Math.PI * 0.5 : 0.15);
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
      state.currentPoiseDamage = chainStep === 4 ? 86 : 56;
      state.currentShieldBreakMult = chainStep === 4 ? 1.85 : 1.3;
      state.pendingLungeSpeed = chainStep === 4 ? 12.6 : 8.4 + chainStep * 0.8;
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
      soundManager.playSlash(3);
      return;
    }

    // -----------------------------------------------------------------
    // ② 月光雙刀多段高速連斬 (C1 破防突刺 / C2 昇龍挑空 / C3 狂風連斬震暈 / C4 360°旋風轟飛)
    // -----------------------------------------------------------------
    if (kind === 'tb_c1') {
      setActiveComboLabel('C1 · 雙刃破防突刺 (2連斬)');
      state.attackDuration = 0.34;
      state.currentPoiseDamage = 62;
      state.currentShieldBreakMult = 1.85;
      state.pendingLungeSpeed = 11.2;
      soundManager.playTwinSlash(1);
      return;
    }
    if (kind === 'tb_c1_finisher') {
      setActiveComboLabel('C1連 · 雙星十字剪 (交錯氣刃)');
      state.attackDuration = 0.36;
      state.currentPoiseDamage = 68;
      state.currentShieldBreakMult = 1.9;
      state.pendingLungeSpeed = 9.4;
      soundManager.playTwinSlash(3);
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'tb_c2') {
      setActiveComboLabel('C2 · 翔月昇龍挑 (3連斬)');
      state.attackDuration = 0.42;
      state.currentKnockup = 9.2;
      state.currentPoiseDamage = 44;
      state.pendingLungeSpeed = 8.8;
      soundManager.playTwinSlash(2);
      return;
    }
    if (kind === 'tb_c2_finisher') {
      setActiveComboLabel('C2連 · 浮空雙刃亂斬 (4連爆裂)');
      state.attackDuration = 0.48;
      state.invulnTimer = Math.max(state.invulnTimer, 0.42);
      state.currentPoiseDamage = 74;
      state.currentShieldBreakMult = 1.75;
      state.pendingLungeSpeed = 10.2;
      soundManager.playTwinSlash(3);
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'tb_c3') {
      setActiveComboLabel('C3 · 狂風十字破盾斬 (4連斬)');
      state.attackDuration = 0.52;
      state.currentPoiseDamage = 78;
      state.currentShieldBreakMult = 2.15;
      state.currentStunDuration = 1.65;
      state.pendingLungeSpeed = 8.4;
      soundManager.playTwinSlash(3);
      return;
    }
    if (kind === 'tb_c4') {
      setActiveComboLabel('C3連 · 幻影旋風轟飛斬 (6連斬)');
      state.attackDuration = 0.68;
      state.invulnTimer = Math.max(state.invulnTimer, 0.72);
      state.currentPoiseDamage = 72;
      state.currentShieldBreakMult = 1.7;
      slashPivot.rotation.set(0.1, 0, 0.25);
      slashPivot2.rotation.set(-0.1, 0, -0.25);
      soundManager.playTwinSlash(3);
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'tb_c5') {
      setActiveComboLabel('C5 · 月蝕千刃 (8連斬)');
      state.attackDuration = 0.92;
      state.invulnTimer = Math.max(state.invulnTimer, 1.0);
      state.currentPoiseDamage = 84;
      state.currentShieldBreakMult = 1.8;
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
      setActiveComboLabel('C1 · 新月破防斥力場');
      state.attackDuration = 0.36;
      soundManager.playMagicCast();
      return;
    }
    if (kind === 'ms_c2') {
      setActiveComboLabel('C2 · 昇空星彈齊射');
      state.attackDuration = 0.4;
      soundManager.playMagicCast();
      return;
    }
    if (kind === 'ms_c3') {
      setActiveComboLabel('C3 · 星隕破盾審判光柱');
      state.attackDuration = 0.42;
      soundManager.playMagicCast();
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'ms_c4') {
      setActiveComboLabel('C4 · 迴旋極光轟擊射線');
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
      setActiveComboLabel('C1 · 血鎖聚怪鉤鐮');
      state.attackDuration = 0.44;
      state.currentDamage = 50;
      state.currentReach = 0;
      state.currentRadius = 1.28;
      state.currentIsRadial = true;
      state.currentKnockbackScale = -1.9; // 強力拉近周圍怪物
      state.currentPoiseDamage = 76;
      state.currentShieldBreakMult = 1.9;
      state.pendingLungeSpeed = 4.6;
      state.currentOnHit = (hitX, hitZ) => healRabbit(10, hitX, hitZ);
      slashPivot.rotation.set(0, 0, 0.06);
      soundManager.playSlash(2);
      return;
    }
    if (kind === 'bs_c2') {
      setActiveComboLabel('C2 · 猩紅昇龍上撩');
      state.attackDuration = 0.48;
      state.currentDamage = 58;
      state.currentReach = 4.25;
      state.currentRadius = 0.9;
      state.currentIsRadial = true;
      state.currentKnockbackScale = 0.85;
      state.currentKnockup = 9.0;
      state.currentPoiseDamage = 52;
      state.pendingLungeSpeed = 7.8;
      state.currentOnHit = (hitX, hitZ) => healRabbit(10, hitX, hitZ);
      slashPivot.rotation.set(0, 0, 0);
      slashPivot2.rotation.set(0, 0, 0.24);
      soundManager.playSlash(3);
      soundManager.playSkillBurst();
      return;
    }
    if (kind === 'bs_c3' || kind === 'bs_c4') {
      const isC3 = kind === 'bs_c3';
      setActiveComboLabel(isC3 ? 'C3 · 狂風血輪破盾連斬' : 'C4 · 嗜血360°狂嵐轟飛');
      state.attackDuration = 0.52;
      state.currentDamage = isC3 ? 52 : 76;
      state.currentReach = isC3 ? 4.45 : 4.95;
      state.currentRadius = 0.95;
      state.currentIsRadial = true;
      state.currentKnockbackScale = isC3 ? 1.35 : 1.85;
      state.currentKnockup = isC3 ? 0 : 4.4;
      state.currentPoiseDamage = isC3 ? 78 : 76;
      state.currentShieldBreakMult = isC3 ? 2.1 : 1.7;
      state.currentStunDuration = isC3 ? 1.6 : 0;
      state.pendingLungeSpeed = isC3 ? 8.6 : 9.8;
      state.currentOnHit = (hitX, hitZ) => healRabbit(isC3 ? 11 : 12, hitX, hitZ);
      slashPivot.rotation.set(0, 0, 0);
      slashPivot2.rotation.set(0, 0, -0.22);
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
      state.currentPoiseDamage = 64;
      state.currentShieldBreakMult = 1.6;
      state.pendingLungePassThrough = true;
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
      state.currentPoiseDamage = 84;
      state.currentShieldBreakMult = 1.8;
      state.pendingLungeSpeed = 10.2;
      state.currentOnHit = (hitX, hitZ) => healRabbit(15, hitX, hitZ);
      if (state.grounded) {
        state.grounded = false;
        state.vy = 6.9;
        state.squash = 1.24;
      }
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
        state.currentPoiseDamage = crit.isCrit ? 98 : 84;
        state.currentStunDuration = 0.85;
        setActiveComboLabel(crit.isCrit ? 'C1 · 納刀一閃 ⚡會心破防' : 'C1 · 納刀一閃');
        state.attackDuration = 0.34;
        state.currentReach = 3.35;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 1.25;
        state.pendingLungeSpeed = 16.5;
        slashPivot.rotation.set(0.06, 0, 0.16);
        soundManager.playKatanaDraw();
        return;
      }
      if (kind === 'kt_c1_flash') {
        const crit = rollKatanaCritDamage(72, 0.68, 1.95);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 110 : 94;
        state.currentShieldBreakMult = 2.2;
        state.currentStunDuration = 1.1;
        setActiveComboLabel(crit.isCrit ? 'C1連 · 殘心二連拔刀閃 ⚡極限會心' : 'C1連 · 殘心二連拔刀閃');
        state.attackDuration = 0.34;
        state.currentReach = 3.6;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.45;
        state.pendingLungeSpeed = 14.0;
        slashPivot.rotation.set(-0.08, 0, -0.3);
        soundManager.playKatanaDraw();
        soundManager.playSkillBurst();
        return;
      }
      if (kind === 'kt_c2') {
        const crit = rollKatanaCritDamage(56, 0.58, 1.88);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 88 : 74;
        state.currentKnockup = 8.8;
        setActiveComboLabel(crit.isCrit ? 'C2 · 緋紅昇龍居合波 ⚡會心' : 'C2 · 緋紅昇龍居合波');
        state.attackDuration = 0.37;
        state.currentReach = 3.15;
        state.currentIsRadial = false;
        state.currentKnockbackScale = 0.9;
        state.pendingLungeSpeed = 9.0;
        slashPivot.rotation.set(-0.08, 0, -0.28);
        soundManager.playKatanaDraw();
        return;
      }
      if (kind === 'kt_c3') {
        const crit = rollKatanaCritDamage(66, 0.64, 1.92);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = crit.isCrit ? 108 : 92;
        state.currentShieldBreakMult = 2.25;
        state.currentStunDuration = 1.75;
        setActiveComboLabel(crit.isCrit ? 'C3 · 櫻裂破盾震暈居合 ⚡會心破防' : 'C3 · 櫻裂破盾震暈居合');
        state.attackDuration = 0.41;
        state.currentReach = 3.5;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.45;
        state.pendingLungeSpeed = 10.6;
        slashPivot.rotation.set(0, 0, Math.PI * 0.5);
        soundManager.playKatanaDraw();
        return;
      }
      if (kind === 'kt_c4') {
        const crit = rollKatanaCritDamage(52, 0.66, 1.92);
        state.currentIsCrit = crit.isCrit;
        state.currentDamage = crit.damage;
        state.currentPoiseDamage = 76;
        setActiveComboLabel(crit.isCrit ? 'C4 · 疾風360°納刀轟飛 ⚡會心' : 'C4 · 疾風360°納刀轟飛');
        state.attackDuration = 0.5;
        state.invulnTimer = Math.max(state.invulnTimer, 0.46);
        state.currentReach = 3.75;
        state.currentIsRadial = true;
        state.currentKnockbackScale = 1.7;
        state.pendingLungeSpeed = 9.2;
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
      state.pendingLungeSpeed = 18.0;
      state.pendingLungePassThrough = true;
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
      setActiveComboLabel('C1 · 近身散射五連矢');
      state.attackDuration = 0.38;
      state.vy = 5.4;
      state.lungeVx = backX * 9.5;
      state.lungeVz = backZ * 9.5;
      soundManager.playBowShoot(1);
    } else if (kind === 'sb_c2') {
      setActiveComboLabel('C2 · 穿雲破甲狙擊');
      state.attackDuration = 0.42;
      state.vy = 4.2;
      state.lungeVx = backX * 5.2;
      state.lungeVz = backZ * 5.2;
      soundManager.playBowShoot(1);
      soundManager.playSkillBurst();
    } else if (kind === 'sb_c3') {
      setActiveComboLabel('C3 · 騰空流星破盾箭雨');
      state.attackDuration = 0.48;
      state.vy = 7.2;
      state.lungeVx = backX * 10.6;
      state.lungeVz = backZ * 10.6;
      soundManager.playBowShoot(1);
      soundManager.playSkillBurst();
    } else if (kind === 'sb_c4') {
      setActiveComboLabel('C4 · 迴旋360°星環爆風');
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

  function computeNextHeavySpec(mutateScytheAlt: boolean): { kind: HeavyKind; chainStep: number } {
    const step = state.lightComboStep;

    if (currentWeapon === 'greatsword') {
      if (state.actionMode === 'heavy') {
        if (state.heavyKind === 'gs_c1' && state.heavyChainStep < 2) {
          return { kind: 'gs_c1', chainStep: 2 };
        }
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
      if (state.actionMode === 'heavy') {
        if (state.heavyKind === 'tb_c1') return { kind: 'tb_c1_finisher', chainStep: 2 };
        if (state.heavyKind === 'tb_c2') return { kind: 'tb_c2_finisher', chainStep: 2 };
        if (state.heavyKind === 'tb_c3') return { kind: 'tb_c4', chainStep: 2 };
        return { kind: 'tb_c1', chainStep: 1 };
      }
      if (step === 1) return { kind: 'tb_c2', chainStep: 1 };
      if (step === 2) return { kind: 'tb_c3', chainStep: 1 };
      if (step >= 3) return { kind: 'tb_c5', chainStep: 1 };
      return { kind: 'tb_c1', chainStep: 1 };
    }

    if (currentWeapon === 'moon_staff') {
      if (state.actionMode === 'heavy') {
        if (state.heavyKind === 'ms_c1') return { kind: 'ms_c2', chainStep: 2 };
        return { kind: 'ms_c1', chainStep: 1 };
      }
      if (step === 1) return { kind: 'ms_c2', chainStep: 1 };
      if (step === 2) return { kind: 'ms_c3', chainStep: 1 };
      if (step === 3) return { kind: 'ms_c4', chainStep: 1 };
      if (step >= 4) return { kind: 'ms_c5', chainStep: 1 };
      return { kind: 'ms_c1', chainStep: 1 };
    }

    if (currentWeapon === 'blood_scythe') {
      if (state.actionMode === 'heavy') {
        if (state.heavyKind === 'bs_c1') return { kind: 'bs_c3', chainStep: 2 };
        return { kind: 'bs_c1', chainStep: 1 };
      }
      // 血月巨鐮：輕→重→輕→重 交替觸發「幽影瞬步處決」
      if (state.scytheAltCount > 0 && state.actionMode === 'light') {
        return { kind: 'bs_alt_cross', chainStep: 1 };
      }
      if (step === 1) {
        if (mutateScytheAlt) state.scytheAltCount = Math.max(1, state.scytheAltCount);
        return { kind: 'bs_c2', chainStep: 1 };
      }
      if (step === 2) {
        if (mutateScytheAlt) state.scytheAltCount = Math.max(1, state.scytheAltCount);
        return { kind: 'bs_c3', chainStep: 1 };
      }
      if (step === 3) {
        if (mutateScytheAlt) state.scytheAltCount = Math.max(1, state.scytheAltCount);
        return { kind: 'bs_c4', chainStep: 1 };
      }
      if (step >= 4) return { kind: 'bs_c5', chainStep: 1 };
      return { kind: 'bs_c1', chainStep: 1 };
    }

    if (currentWeapon === 'katana') {
      if (state.actionMode === 'heavy') {
        if (state.heavyKind === 'kt_c1') return { kind: 'kt_c1_flash', chainStep: 2 };
        if (state.heavyKind === 'kt_c4') return { kind: 'kt_c5', chainStep: 2 };
        return { kind: 'kt_c1', chainStep: 1 };
      }
      if (step === 1) return { kind: 'kt_c2', chainStep: 1 };
      if (step === 2) return { kind: 'kt_c3', chainStep: 1 };
      if (step >= 3) return { kind: 'kt_c4', chainStep: 1 };
      return { kind: 'kt_c1', chainStep: 1 };
    }

    // 星辰獵月弓
    if (state.actionMode === 'heavy') {
      if (state.heavyKind === 'sb_c1') return { kind: 'sb_c2', chainStep: 2 };
      if (state.heavyKind === 'sb_c2') return { kind: 'sb_c3', chainStep: 2 };
      return { kind: 'sb_c1', chainStep: 1 };
    }
    if (step === 1) return { kind: 'sb_c2', chainStep: 1 };
    if (step === 2) return { kind: 'sb_c3', chainStep: 1 };
    if (step === 3) return { kind: 'sb_c4', chainStep: 1 };
    if (step >= 4) return { kind: 'sb_c5', chainStep: 1 };
    return { kind: 'sb_c1', chainStep: 1 };
  }

  function resolveNextHeavyFromState(): { kind: HeavyKind; chainStep: number } | null {
    return computeNextHeavySpec(true);
  }

  function getWeaponBufferThreshold(): number {
    return currentWeapon === 'twinblades' ||
      currentWeapon === 'katana' ||
      currentWeapon === 'starlight_bow'
      ? 0.42
      : 0.48;
  }

  function isUltimateChanneling(): boolean {
    return state.ultEclipseTimer > 0;
  }

  function triggerLightAttack(): boolean {
    soundManager.unlock();
    if (state.hp <= 0 || isUltimateChanneling()) return false;
    if (state.dodging) {
      if (state.dodgeTimer >= 0.13) {
        state.dodging = false;
        state.dodgeAttackWindowTimer = 0;
        startDodgeLeapSlash();
        return true;
      }
      state.queuedAction = 'light';
      return true;
    }

    const maxLightSteps = getWeaponLightMaxSteps(currentWeapon);
    if (state.actionMode === 'idle') {
      if (state.dodgeAttackWindowTimer > 0) {
        state.dodgeAttackWindowTimer = 0;
        startDodgeLeapSlash();
        return true;
      }
      if (currentWeapon === 'blood_scythe' && state.comboResetTimer > 0 && state.lastActionWasHeavy) {
        state.scytheAltCount += 1;
        startLightStep(Math.min(maxLightSteps, Math.max(2, state.lightComboStep + 1)));
        return true;
      }
      const nextStep =
        state.comboResetTimer > 0 && state.lightComboStep < maxLightSteps
          ? state.lightComboStep + 1
          : 1;
      if (state.comboResetTimer <= 0) {
        state.scytheAltCount = 0;
      }
      startLightStep(nextStep);
      return true;
    }

    const progress = state.attackTimer / Math.max(0.01, state.attackDuration);
    if (progress >= getWeaponBufferThreshold()) {
      state.queuedAction = 'light';
      return true;
    }
    return false;
  }

  function triggerHeavyAttack(): boolean {
    soundManager.unlock();
    if (state.hp <= 0 || isUltimateChanneling()) return false;
    if (state.dodging) {
      state.queuedAction = 'heavy';
      return true;
    }

    if (state.actionMode === 'idle') {
      if (state.comboResetTimer <= 0 || state.lastActionWasHeavy) {
        state.lightComboStep = 0;
        state.scytheAltCount = 0;
      }
      const next = resolveNextHeavyFromState();
      if (!next) return false;
      startHeavyAction(next.kind, next.chainStep);
      return true;
    }

    const progress = state.attackTimer / Math.max(0.01, state.attackDuration);
    const heavyBufferThreshold =
      state.actionMode === 'heavy' && !isChainableHeavy(state.heavyKind, state.heavyChainStep)
        ? 0.74
        : getWeaponBufferThreshold();
    if (progress >= heavyBufferThreshold) {
      state.queuedAction = 'heavy';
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

  const heavyHintCache: HeavyDerivationHint = {
    stepIndex: 0,
    tag: 'C1 重劈',
    primed: false,
  };

  function getIdleHeavyHintTag(): string {
    switch (currentWeapon) {
      case 'twinblades':
        return 'C1 突刺';
      case 'katana':
        return 'C1 一閃';
      case 'blood_scythe':
        return 'C1 聚怪';
      case 'moon_staff':
        return 'C1 斥力';
      case 'starlight_bow':
        return 'C1 散射';
      default:
        return 'C1 重劈';
    }
  }

  function getHeavyTagForSpec(kind: HeavyKind, chainStep: number): { stepIndex: number; tag: string } {
    switch (kind) {
      case 'gs_c1':
        return { stepIndex: 1, tag: chainStep === 2 ? 'C1-2 震地' : 'C1 重劈' };
      case 'gs_c2':
        return {
          stepIndex: 2,
          tag: chainStep === 1 ? 'C2 挑空' : chainStep === 2 ? 'C2-2 旋風' : 'C2-3 斷岳',
        };
      case 'gs_c3':
        return {
          stepIndex: 3,
          tag: chainStep === 1 ? 'C3 突刺' : chainStep === 2 ? 'C3-2 狂斬' : 'C3-3 月牙',
        };
      case 'gs_c4':
        return {
          stepIndex: 4,
          tag: chainStep === 1 ? 'C4 迴旋' : chainStep === 2 ? 'C4-2 斜劈' : 'C4-3 橫掃',
        };
      case 'gs_c5':
        return {
          stepIndex: 5,
          tag:
            chainStep === 1
              ? 'C5 橫掃'
              : chainStep === 2
                ? 'C5-2 十字'
                : chainStep === 3
                  ? 'C5-3 騰躍'
                  : 'C5-4 隕星',
        };
      case 'tb_c1':
        return { stepIndex: 1, tag: 'C1 突刺' };
      case 'tb_c1_finisher':
        return { stepIndex: 1, tag: 'C1連 十字' };
      case 'tb_c2':
        return { stepIndex: 2, tag: 'C2 挑空' };
      case 'tb_c2_finisher':
        return { stepIndex: 2, tag: 'C2連 亂斬' };
      case 'tb_c3':
        return { stepIndex: 3, tag: 'C3 破盾' };
      case 'tb_c4':
        return { stepIndex: 4, tag: chainStep >= 2 ? 'C3連 旋風' : 'C4 旋風' };
      case 'tb_c5':
        return { stepIndex: 5, tag: 'C5 千刃' };
      case 'kt_c1':
        return { stepIndex: 1, tag: 'C1 一閃' };
      case 'kt_c1_flash':
        return { stepIndex: 1, tag: 'C1連 逆閃' };
      case 'kt_c2':
        return { stepIndex: 2, tag: 'C2 昇龍' };
      case 'kt_c3':
        return { stepIndex: 3, tag: 'C3 震暈' };
      case 'kt_c4':
        return { stepIndex: 4, tag: 'C4 旋風' };
      case 'kt_c5':
        return { stepIndex: 5, tag: 'C5 次元' };
      case 'bs_c1':
        return { stepIndex: 1, tag: 'C1 聚怪' };
      case 'bs_c2':
        return { stepIndex: 2, tag: 'C2 挑空' };
      case 'bs_c3':
        return { stepIndex: 3, tag: chainStep >= 2 ? 'C1連 血輪' : 'C3 血輪' };
      case 'bs_c4':
        return { stepIndex: 4, tag: 'C4 狂嵐' };
      case 'bs_alt_cross':
        return { stepIndex: 4, tag: '交替 處決' };
      case 'bs_c5':
        return { stepIndex: 5, tag: 'C5 血月' };
      case 'ms_c1':
        return { stepIndex: 1, tag: 'C1 斥力' };
      case 'ms_c2':
        return { stepIndex: 2, tag: chainStep >= 2 ? 'C1連 星彈' : 'C2 星彈' };
      case 'ms_c3':
        return { stepIndex: 3, tag: 'C3 光柱' };
      case 'ms_c4':
        return { stepIndex: 4, tag: 'C4 極光' };
      case 'ms_c5':
        return { stepIndex: 5, tag: 'C5 黑洞' };
      case 'sb_c1':
        return { stepIndex: 1, tag: 'C1 散射' };
      case 'sb_c2':
        return { stepIndex: 2, tag: chainStep >= 2 ? 'C1連 狙擊' : 'C2 狙擊' };
      case 'sb_c3':
        return { stepIndex: 3, tag: chainStep >= 2 ? 'C2連 箭雨' : 'C3 箭雨' };
      case 'sb_c4':
        return { stepIndex: 4, tag: 'C4 星環' };
      case 'sb_c5':
        return { stepIndex: 5, tag: 'C5 光砲' };
    }
  }

  function getHeavyDerivationState(): Readonly<HeavyDerivationHint> {
    const idleTag = getIdleHeavyHintTag();
    if (state.hp <= 0 || isUltimateChanneling()) {
      heavyHintCache.stepIndex = 0;
      heavyHintCache.tag = idleTag;
      heavyHintCache.primed = false;
      return heavyHintCache;
    }

    if (state.actionMode === 'heavy') {
      const next = computeNextHeavySpec(false);
      // 若下一次重攻能銜接變招／連鎖，則顯示下一步變招；否則顯示當前正在施放的重擊名稱
      const isChainable =
        next.chainStep > 1 ||
        next.kind !== `${currentWeapon === 'greatsword' ? 'gs' : currentWeapon === 'twinblades' ? 'tb' : currentWeapon === 'katana' ? 'kt' : currentWeapon === 'blood_scythe' ? 'bs' : currentWeapon === 'moon_staff' ? 'ms' : 'sb'}_c1`;
      const spec = isChainable
        ? getHeavyTagForSpec(next.kind, next.chainStep)
        : getHeavyTagForSpec(state.heavyKind, state.heavyChainStep);
      heavyHintCache.stepIndex = spec.stepIndex;
      heavyHintCache.tag = spec.tag;
      heavyHintCache.primed = true;
      return heavyHintCache;
    }

    const inLightWindow =
      state.lightComboStep > 0 &&
      (state.actionMode === 'light' || (state.comboResetTimer > 0 && !state.lastActionWasHeavy));
    if (inLightWindow) {
      const next = computeNextHeavySpec(false);
      const spec = getHeavyTagForSpec(next.kind, next.chainStep);
      heavyHintCache.stepIndex = spec.stepIndex;
      heavyHintCache.tag = spec.tag;
      heavyHintCache.primed = true;
      return heavyHintCache;
    }

    heavyHintCache.stepIndex = 0;
    heavyHintCache.tag = idleTag;
    heavyHintCache.primed = false;
    return heavyHintCache;
  }

  function triggerJump(): boolean {
    soundManager.unlock();
    if (state.hp <= 0 || isUltimateChanneling()) return false;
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
          playerEffects.resetGlideTrailTimer();
          const { trailColor } = getActiveTrailColors();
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

  function resetComboTransientState(clearEffects = false): void {
    state.actionMode = 'idle';
    state.isDodgeLeapSlash = false;
    state.leapImpactPending = false;
    state.hasSoftLockTarget = false;
    state.queuedAction = null;
    state.inHitWindow = false;
    state.snapFreezeTimer = 0;
    state.pendingLungeSpeed = 0;
    state.pendingLungePassThrough = false;
    state.lightComboStep = 0;
    state.heavyChainStep = 1;
    state.comboResetTimer = 0;
    state.lastActionWasHeavy = false;
    state.scytheAltCount = 0;
    state.heavyHeld = false;
    state.beamZoneRef = null;
    state.currentIsCrit = false;
    state.currentKnockup = 0;
    state.currentStunDuration = 0;
    state.currentShieldBreakMult = 1.0;
    state.currentPoiseDamage = 24;
    state.waistYaw = 0;
    state.waistLean = 0;
    state.bodyBackflipAngle = 0;
    state.slashActive = false;
    bodyPivot.rotation.x = 0;
    slashVfx.visible = false;
    slashVfx2.visible = false;
    swordGroup.rotation.set(0, 0, 0);
    if (clearEffects) {
      playerEffects.clear();
    }
  }

  function triggerDodge(bypassAttackLock = false): boolean {
    soundManager.unlock();
    if (state.hp <= 0 || isUltimateChanneling()) return false;
    if (state.dodging || state.dodgeCooldown > 0) {
      if (!state.dodging && state.dodgeCooldown <= 0.16) {
        state.dodgeBufferTimer = 0.16;
      }
      return false;
    }

    // 閃避即時取消：僅揮刀發力核心幀（25%～45%）不可中斷，其餘起手與收招階段可立即閃避取消
    if (!bypassAttackLock && state.actionMode !== 'idle') {
      const progress = state.attackTimer / Math.max(0.01, state.attackDuration);
      if (progress >= 0.25 && progress <= 0.45) {
        state.dodgeBufferTimer = 0.22;
        return false;
      }
    }

    state.dodgeBufferTimer = 0;
    state.dodgeAttackWindowTimer = 0;
    state.dodging = true;
    state.gliding = false;
    state.dodgeTimer = 0;
    state.dodgeCooldown = state.dodgeMaxCooldown;
    state.invulnTimer = Math.max(state.invulnTimer, 0.34 + state.fashionBonuses.dodgeInvulnBonus);
    state.lungeVx = 0;
    state.lungeVz = 0;
    state.comboLabelTimer = 0;
    resetComboTransientState(false);
    bodyPivot.visible = true;

    if (state.lastInputLenSq > 0.02) {
      const norm = Math.sqrt(state.lastInputLenSq);
      state.dodgeDirX = state.lastInputX / norm;
      state.dodgeDirZ = state.lastInputZ / norm;
      state.facingYaw = Math.atan2(state.dodgeDirX, state.dodgeDirZ);
    } else {
      state.dodgeDirX = Math.sin(state.facingYaw);
      state.dodgeDirZ = Math.cos(state.facingYaw);
    }

    const { trailColor } = getActiveTrailColors();
    spawnSkillBurst(state.x, state.y + 0.55, state.z, trailColor, 5, 3.2, 0.24);
    soundManager.playDodge();
    return true;
  }

  function triggerPerfectDodge(threatPos?: THREE.Vector3 | null): boolean {
    if (!triggerDodge(true)) return false;

    state.invulnTimer = Math.max(state.invulnTimer, 0.65 + state.fashionBonuses.dodgeInvulnBonus);
    soundManager.playPerfectDodge();
    if (state.awakeningBonuses.perfectDodgeGuaranteedCritCharges > 0) {
      state.perfectDodgeCritCharges = state.awakeningBonuses.perfectDodgeGuaranteedCritCharges;
      state.perfectDodgeCritTimer = 7.0;
      setActiveComboLabel('⚡ 極限閃避 · 緋雷極意蓄勢！');
    } else {
      setActiveComboLabel('⚡ 極限閃避 · 月光反擊');
    }
    spirits.notifyAttackHit(threatPos ?? null);

    // 閃現兩道對應造型／披風／刀光風格色系的月光殘影與月環爆發
    const { trailColor, accentColor } = getActiveTrailColors();
    playerEffects.spawnWeaponSlash({
      kind: 'afterimage',
      x: state.x,
      y: state.y,
      z: state.z,
      yaw: state.facingYaw,
      colorHex: trailColor,
    });
    playerEffects.spawnWeaponSlash({
      kind: 'afterimage',
      x: state.x + state.dodgeDirX * 0.65,
      y: state.y,
      z: state.z + state.dodgeDirZ * 0.65,
      yaw: state.facingYaw,
      colorHex: accentColor,
    });
    playerEffects.spawnWeaponSlash({
      kind: 'impact_ring',
      x: state.x,
      z: state.z,
      colorHex: trailColor,
      startScale: 0.4,
      endScale: 3.2,
      life: 0.34,
      y: state.currentGroundY + 0.07,
    });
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
    playerEffects.spawnProjectile({
      kind: 'crescent_wave',
      startPos: _vec3A,
      dirX: cDirX,
      dirZ: cDirZ,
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

  function clearUltimateState(): void {
    state.ultEclipseTimer = 0;
    state.ultEclipseDuration = 0;
    state.ultBeatShake = 0;
    state.ultBeatHitstop = 0;
    state.ultTwinTimer = 0;
    state.ultTwinSlashCount = 0;
    state.ultTwinFinaleDone = false;
    state.ultGreatswordTimer = 0;
    state.ultGreatswordStep = 0;
    state.ultScytheTimer = 0;
    state.ultScytheStep = 0;
    state.ultScytheHealTotal = 0;
    state.ultStaffTimer = 0;
    state.ultStaffStep = 0;
    state.ultBowTimer = 0;
    state.ultBowStep = 0;
    state.ultKatanaTimer = 0;
    state.ultKatanaFlashCount = 0;
    state.ultKatanaFinaleDone = false;
    ultKatanaTargets.length = 0;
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

    clearUltimateState();
    resetComboTransientState(true);
    state.heavyKind = getDefaultHeavyKindForWeapon(weapon);
    state.dodging = false;
    state.dodgeBufferTimer = 0;
    state.gliding = false;
    state.lungeVx = 0;
    state.lungeVz = 0;
    state.comboLabel = '';
    state.comboLabelTimer = 0;
    state.attackTimer = 0;
    state.moonOrbs = 0;
    bodyPivot.visible = true;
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

    let dmg = Math.max(0, amount);
    if (dmg <= 0) return false;

    if (state.starShieldActive) {
      state.starShieldActive = false;
      state.starShieldCooldown = Math.max(0.5, state.fashionBonuses.starShieldIntervalSec);
      playerEffects.setStarShieldVisual(false);
      dmg = Math.max(1, Math.round(dmg * 0.45));
      spawnSkillBurst(state.x, state.y + 0.95, state.z, 0xfde047, 14, 5.8, 0.34);
      playerEffects.spawnWeaponSlash({
        kind: 'impact_ring',
        x: state.x,
        z: state.z,
        colorHex: 0xfde047,
        startScale: 0.45,
        endScale: 3.1,
        life: 0.3,
        y: state.currentGroundY + 0.1,
      });
    }

    state.hp = Math.max(0, state.hp - dmg);
    state.hurtInvulnTimer = 1.1;
    resetComboTransientState(false);
    if (state.hp <= 0) {
      clearUltimateState();
    }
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

  function prepareUltimateCutin(targets?: readonly THREE.Vector3[]): void {
    if (state.hp <= 0) return;
    soundManager.unlock();
    clearUltimateState();
    resetComboTransientState(false);
    syncCachedTargets(targets);
    state.gliding = false;
    state.dodging = false;
    state.lungeVx = 0;
    state.lungeVz = 0;
    alignAttackFacing(true);
    root.rotation.y = state.facingYaw;
    grantSuperArmor(2.4);
  }

  function triggerUltimate(targets?: readonly THREE.Vector3[]): void {
    if (state.hp <= 0) return;
    soundManager.unlock();
    clearUltimateState();
    resetComboTransientState(false);
    syncCachedTargets(targets);
    state.gliding = false;
    state.dodging = false;
    alignAttackFacing(true);
    _vec3A.set(state.x, state.y, state.z);
    spirits.onResonancePulse(_vec3A, targets, state.hasLockedTarget ? state.lockedTarget : null);

    const fwdX = Math.sin(state.facingYaw);
    const fwdZ = Math.cos(state.facingYaw);

    const ultDurations: Record<WeaponId, number> = {
      greatsword: 1.25,
      twinblades: 1.15,
      moon_staff: 1.48,
      blood_scythe: 1.32,
      katana: 0.96,
      starlight_bow: 1.38,
    };
    const totalDur = ultDurations[currentWeapon];
    state.ultEclipseWeapon = currentWeapon;
    state.ultEclipseDuration = totalDur;
    state.ultEclipseTimer = totalDur;
    state.ultBeatShake = 0.44;
    if (state.fashionBonuses.postUltBladeWaveDuration > 0) {
      state.postUltBladeWaveTimer = state.fashionBonuses.postUltBladeWaveDuration;
    }
    grantSuperArmor(totalDur + 0.3);

    // 月蝕降臨共用起手震盪波（+0.06 與 +0.088 錯開地面防閃爍）
    playerEffects.spawnWeaponSlash({
      kind: 'impact_ring',
      x: state.x,
      z: state.z,
      colorHex: 0xe11d48,
      startScale: 0.65,
      endScale: 5.8,
      life: 0.36,
      y: state.currentGroundY + 0.06,
    });
    playerEffects.spawnWeaponSlash({
      kind: 'impact_ring',
      x: state.x,
      z: state.z,
      colorHex: 0xfacc15,
      startScale: 0.45,
      endScale: 4.4,
      life: 0.28,
      y: state.currentGroundY + 0.088,
    });

    if (currentWeapon === 'greatsword') {
      setActiveComboLabel('🌙 奧義 · 星隕・崩界裂地斬');
      const pt = findNearestForwardPoint(4.8, targets);
      state.ultGreatswordTimer = totalDur;
      state.ultGreatswordStep = 0;
      state.ultGreatswordSlamX = pt.x;
      state.ultGreatswordSlamZ = pt.z;
      if (state.grounded) {
        state.grounded = false;
        state.vy = 8.4;
        state.squash = 1.26;
      }
      const dx = pt.x - state.x;
      const dz = pt.z - state.z;
      const dist = Math.hypot(dx, dz);
      const jumpSpd = dist > 0.4 ? Math.min(11.5, dist / 0.36) : 5.0;
      state.lungeVx = (dist > 0.4 ? dx / dist : fwdX) * jumpSpd;
      state.lungeVz = (dist > 0.4 ? dz / dist : fwdZ) * jumpSpd;
      // 躍起重力微吸牽引周圍敵人向落點靠攏
      playerEffects.spawnWeaponSlash({
        kind: 'vortex_pull',
        x: pt.x,
        y: state.currentGroundY,
        z: pt.z,
        groundY: state.currentGroundY,
        colorHex: 0xa855f7,
        radius: 8.8,
      });
      emitRadialPulse(
        pt.x,
        pt.z,
        8.8,
        45,
        -1.95,
        undefined,
        3,
        state.currentGroundY,
        undefined,
        36,
        1.2,
        false,
        true,
        false
      );
      playerEffects.spawnUltEffect({
        kind: 'meteor',
        x: pt.x,
        z: pt.z,
        groundY: state.currentGroundY,
        facingYaw: state.facingYaw,
        damage: 135,
        radius: 7.4,
      });
      spawnSkillBurst(state.x, state.y + 1.0, state.z, 0xa855f7, 18, 6.4, 0.42);
      soundManager.playSkillBurst();
      return;
    }

    if (currentWeapon === 'twinblades') {
      setActiveComboLabel('🌙 奧義 · 幻影・千刃血月舞');
      const pt = findNearestForwardPoint(3.4, targets);
      state.ultTwinTimer = totalDur;
      state.ultTwinSlashCount = 0;
      state.ultTwinFinaleDone = false;
      state.ultTwinCenterX = pt.x;
      state.ultTwinCenterZ = pt.z;
      state.lungeVx = fwdX * 14.5;
      state.lungeVz = fwdZ * 14.5;
      soundManager.playSkillBurst();
      return;
    }

    if (currentWeapon === 'moon_staff') {
      setActiveComboLabel('🌙 奧義 · 終焉・黑洞星殞湮滅');
      state.moonOrbs = 4;
      const pt = findNearestForwardPoint(4.8, targets);
      state.ultStaffTimer = totalDur;
      state.ultStaffStep = 0;
      state.ultStaffCenterX = pt.x;
      state.ultStaffCenterZ = pt.z;
      playerEffects.spawnUltEffect({
        kind: 'staff_eclipse_circle',
        x: pt.x,
        z: pt.z,
        groundY: state.currentGroundY,
        radius: 9.0,
        duration: 1.46,
      });
      playerEffects.spawnZoneEffect({
        kind: 'black_hole',
        x: pt.x,
        z: pt.z,
        groundY: state.currentGroundY,
        bonusDamage: 65,
      });
      spawnSkillBurst(pt.x, state.currentGroundY + 1.1, pt.z, 0xfacc15, 18, 6.4, 0.4);
      soundManager.playMagicCast();
      soundManager.playSkillBurst();
      return;
    }

    if (currentWeapon === 'blood_scythe') {
      setActiveComboLabel('🌙 奧義 · 月蝕・黃泉刈魂陣');
      state.ultScytheTimer = totalDur;
      state.ultScytheStep = 1;
      state.ultScytheHealTotal = 0;
      const healPerEnemy = Math.ceil(state.maxHp * 0.06);
      const maxHeal = Math.ceil(state.maxHp * 0.5);
      playerEffects.spawnUltEffect({
        kind: 'scythe_ring',
        x: state.x,
        z: state.z,
        groundY: state.currentGroundY,
        scale: 1.12,
      });
      playerEffects.spawnWeaponSlash({
        kind: 'vortex_pull',
        x: state.x,
        y: state.y,
        z: state.z,
        groundY: state.currentGroundY,
        colorHex: 0xe11d48,
        radius: 8.2,
      });
      emitRadialPulse(state.x, state.z, 8.2, 82, -1.85, (hx, hz) => {
        spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xf43f5e, 10, 6.2, 0.34);
        if (state.ultScytheHealTotal < maxHeal && state.hp > 0) {
          const add = Math.min(healPerEnemy, maxHeal - state.ultScytheHealTotal);
          state.ultScytheHealTotal += add;
          state.hp = Math.min(state.maxHp, state.hp + add);
          spawnSkillBurst(state.x, state.y + 1.0, state.z, 0x34d399, 6, 3.8, 0.3);
          soundManager.playHeal();
        }
      }, 3, state.currentGroundY, undefined, 50, 1.5, false, true, false);
      soundManager.playSlash(2);
      soundManager.playSkillBurst();
      return;
    }

    if (currentWeapon === 'katana') {
      setActiveComboLabel('🌙 奧義 · 秘劍・緋雷龍驤');
      state.actionMode = 'idle';
      state.queuedAction = null;
      state.inHitWindow = false;
      state.snapFreezeTimer = 0;
      state.slashActive = false;
      state.lungeVx = 0;
      state.lungeVz = 0;
      slashVfx.visible = false;
      slashVfx2.visible = false;

      state.ultKatanaTimer = totalDur;
      state.ultKatanaFlashCount = 0;
      state.ultKatanaOriginX = state.x;
      state.ultKatanaOriginZ = state.z;
      state.ultKatanaBaseYaw = state.facingYaw;
      state.ultKatanaFinaleDone = false;
      ultKatanaTargets.length = 0;

      // 原地納刀蓄勢，伴隨緋金天雷匯聚刀鋒
      playerEffects.spawnUltEffect({
        kind: 'katana_thunder',
        x: state.x,
        y: state.currentGroundY,
        z: state.z,
        isVertical: true,
        scale: 1.15,
        colorHex: 0xe11d48,
      });
      spawnSkillBurst(state.x, state.y + 0.72, state.z, 0xfb7185, 18, 6.2, 0.36);
      soundManager.playKatanaDraw();
      return;
    }

    // starlight_bow — 【月蝕・天穹流星矢雨】
    setActiveComboLabel('🌙 奧義 · 月蝕・天穹流星矢雨');
    state.ultBowTimer = totalDur;
    state.ultBowStep = 0;
    if (state.grounded) {
      state.grounded = false;
      state.vy = 8.8;
      state.squash = 1.28;
    }
    state.lungeVx = -fwdX * 5.2;
    state.lungeVz = -fwdZ * 5.2;
    const muzzle = new THREE.Vector3(state.x, state.y + 1.15, state.z);
    for (let s = -1; s <= 1; s++) {
      playerEffects.spawnProjectile({
        kind: 'signal_arrow',
        startPos: new THREE.Vector3(muzzle.x + s * 0.25, muzzle.y, muzzle.z),
      });
    }
    const pt = findNearestForwardPoint(6.4, targets);
    playerEffects.spawnUltEffect({
      kind: 'starlight_rain',
      x: pt.x,
      z: pt.z,
      groundY: state.currentGroundY,
      radius: 9.2,
      totalArrows: 36,
      eclipsePalette: true,
    });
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

  // （武器投射物、法陣、粒與無雙大招 3D 特效更新已抽離至 playerEffects.ts）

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
        (state.actionMode === 'idle' && !isUltimateChanneling())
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
    if (!state.dodging && state.dodgeAttackWindowTimer > 0) {
      state.dodgeAttackWindowTimer = Math.max(0, state.dodgeAttackWindowTimer - dt);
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
    if (state.postUltBladeWaveTimer > 0) {
      state.postUltBladeWaveTimer = Math.max(0, state.postUltBladeWaveTimer - dt);
    }
    if (state.eclipseSunBrandCooldown > 0) {
      state.eclipseSunBrandCooldown = Math.max(0, state.eclipseSunBrandCooldown - dt);
    }
    if (state.fashionBonuses.starShieldIntervalSec > 0 && !state.starShieldActive && state.hp > 0) {
      state.starShieldCooldown = Math.max(0, state.starShieldCooldown - dt);
      if (state.starShieldCooldown <= 0) {
        state.starShieldActive = true;
        playerEffects.setStarShieldVisual(true);
        spawnSkillBurst(state.x, state.y + 0.9, state.z, 0xfde047, 10, 4.2, 0.28);
      }
    }
    if (state.perfectDodgeCritTimer > 0) {
      state.perfectDodgeCritTimer = Math.max(0, state.perfectDodgeCritTimer - dt);
      if (state.perfectDodgeCritTimer <= 0) {
        state.perfectDodgeCritCharges = 0;
      }
    }

    if (state.ultEclipseTimer > 0) {
      state.ultEclipseTimer = Math.max(0, state.ultEclipseTimer - dt);
    }

    // ① 雙刀無雙：【幻影・千刃血月舞】（多道發光殘身穿梭織出密集十字星芒刀網 -> 本體收刀引爆全場刀線）
    if (state.ultTwinTimer > 0) {
      const twinTotal = 1.15;
      const prevElapsed = twinTotal - state.ultTwinTimer;
      state.ultTwinTimer = Math.max(0, state.ultTwinTimer - dt);
      const ultElapsed = twinTotal - state.ultTwinTimer;

      // 環繞目標區域中心穿梭，確保貼身織出星芒刀網而不衝離目標
      const toCx = state.ultTwinCenterX - state.x;
      const toCz = state.ultTwinCenterZ - state.z;
      const distCenter = Math.hypot(toCx, toCz);
      if (ultElapsed < 0.78) {
        const orbitAngle = ultElapsed * 15.5;
        const desiredX = state.ultTwinCenterX + Math.cos(orbitAngle) * 2.4;
        const desiredZ = state.ultTwinCenterZ + Math.sin(orbitAngle) * 2.4;
        const moveDx = desiredX - state.x;
        const moveDz = desiredZ - state.z;
        const moveDist = Math.hypot(moveDx, moveDz);
        if (moveDist > 0.05) {
          const stepSpd = Math.min(20, Math.max(12, distCenter * 4));
          state.x += (moveDx / moveDist) * Math.min(moveDist, stepSpd * dt);
          state.z += (moveDz / moveDist) * Math.min(moveDist, stepSpd * dt);
          state.facingYaw = Math.atan2(state.ultTwinCenterX - state.x, state.ultTwinCenterZ - state.z);
        }
      }

      const slashTimes = [0.02, 0.125, 0.23, 0.335, 0.44, 0.545, 0.65, 0.755];
      while (
        state.ultTwinSlashCount < slashTimes.length &&
        ultElapsed >= slashTimes[state.ultTwinSlashCount]
      ) {
        const idx = state.ultTwinSlashCount;
        state.ultTwinSlashCount += 1;
        emitRadialPulse(state.ultTwinCenterX, state.ultTwinCenterZ, 6.0, 48, 0.2, (hx, hz) => {
          spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, idx % 2 === 0 ? 0x2dd4bf : 0xf43f5e, 6, 5.2, 0.24);
        }, 3, state.currentGroundY, undefined, 36, 1.35, true, true, false);
        playerEffects.spawnUltEffect({
          kind: 'twin_slash_arcs',
          x: state.x,
          y: state.y,
          z: state.z,
          facingYaw: state.facingYaw,
          crimsonAccent: idx % 2 === 1,
        });
        playerEffects.spawnWeaponSlash({
          kind: 'afterimage',
          x: state.x,
          y: state.y,
          z: state.z,
          yaw: state.facingYaw,
          colorHex: idx % 2 === 0 ? 0x2dd4bf : 0xf43f5e,
        });
        // 交織星芒刀網長光線
        const webYaw = (idx / slashTimes.length) * Math.PI + (idx % 2 === 0 ? 0.35 : -0.35);
        playerEffects.spawnWeaponSlash({
          kind: 'katana_flash',
          x: state.ultTwinCenterX + Math.cos(webYaw) * 0.6,
          y: state.currentGroundY + 1.05 + (idx % 3) * 0.14,
          z: state.ultTwinCenterZ + Math.sin(webYaw) * 0.6,
          length: 9.8,
          yaw: webYaw,
          pitch: (idx % 2 === 0 ? 1 : -1) * 0.22,
          roll: (idx % 2 === 0 ? 1 : -1) * 0.32,
          maxLife: 0.68,
          colorHex: idx % 2 === 0 ? 0x2dd4bf : 0xf43f5e,
        });
        soundManager.playTwinSlash((idx % 3) + 1);
      }

      if (!state.ultTwinFinaleDone && ultElapsed >= 0.88) {
        state.ultTwinFinaleDone = true;
        setActiveComboLabel('🌙 終結引爆 · 千刃血月收刀！');
        state.ultBeatShake = Math.max(state.ultBeatShake, 0.5);
        state.ultBeatHitstop = Math.max(state.ultBeatHitstop, 0.068);
        const fx = state.ultTwinCenterX;
        const fz = state.ultTwinCenterZ;
        emitRadialPulse(fx, fz, 8.0, 225, 1.85, (hx, hz) => {
          spawnSkillBurst(hx, state.currentGroundY + 1.0, hz, 0xfef08a, 14, 7.6, 0.36);
        }, 3, state.currentGroundY, undefined, 118, 2.1, true, true, true);
        playerEffects.spawnUltEffect({
          kind: 'twin_eclipse_cross',
          x: state.x,
          y: state.y,
          z: state.z,
          groundY: state.currentGroundY,
          facingYaw: state.facingYaw,
        });
        for (let w = 0; w < 3; w++) {
          const rayYaw = state.facingYaw + (w - 1) * 0.78;
          playerEffects.spawnWeaponSlash({
            kind: 'katana_flash',
            x: fx,
            y: state.currentGroundY + 1.08,
            z: fz,
            length: 11.4,
            yaw: rayYaw,
            pitch: (w % 2 === 0 ? 1 : -1) * 0.2,
            roll: 0.35,
            maxLife: 0.45,
            colorHex: w === 1 ? 0xfacc15 : 0xf43f5e,
          });
        }
        soundManager.playTwinSlash(3);
        soundManager.playSkillBurst();
      }
      if (prevElapsed < twinTotal && state.ultTwinTimer <= 0) {
        state.waistYaw = 0;
      }
    }

    // ② 黑暗符文大劍無雙：【星隕・崩界裂地斬】（躍起重力微吸 -> 重砸地面炸裂放射裂紋與衝天光柱 -> 崩界餘波）
    if (state.ultGreatswordTimer > 0) {
      const gsTotal = 1.25;
      state.ultGreatswordTimer = Math.max(0, state.ultGreatswordTimer - dt);
      const gsElapsed = gsTotal - state.ultGreatswordTimer;
      const stepTimes = [0.38, 0.78];
      while (state.ultGreatswordStep < stepTimes.length && gsElapsed >= stepTimes[state.ultGreatswordStep]) {
        const sIdx = state.ultGreatswordStep;
        state.ultGreatswordStep += 1;
        alignAttackFacing(true);
        const slamX = state.ultGreatswordSlamX;
        const slamZ = state.ultGreatswordSlamZ;
        const isFirstSlam = sIdx === 0;

        if (isFirstSlam) {
          // 強制重砸落地
          state.vy = -12;
          state.y = Math.max(state.currentGroundY, state.y);
          state.lungeVx = 0;
          state.lungeVz = 0;
          setActiveComboLabel('🌙 星隕重砸 · 崩界裂地斬！');
          state.ultBeatShake = Math.max(state.ultBeatShake, 0.58);
          state.ultBeatHitstop = Math.max(state.ultBeatHitstop, 0.075);

          emitRadialPulse(
            slamX,
            slamZ,
            9.2,
            325,
            2.25,
            (hx, hz) => {
              spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xfacc15, 12, 7.6, 0.38);
            },
            3,
            state.currentGroundY,
            undefined,
            160,
            2.6,
            true,
            true,
            true,
            6.4,
            1.35
          );
          playerEffects.spawnUltEffect({
            kind: 'gs_eclipse_cleave',
            x: slamX,
            z: slamZ,
            groundY: state.currentGroundY,
            facingYaw: state.facingYaw,
            isFinale: true,
          });
          playerEffects.spawnWeaponSlash({
            kind: 'impact_ring',
            x: slamX,
            z: slamZ,
            colorHex: 0xa855f7,
            startScale: 0.7,
            endScale: 9.2,
            life: 0.48,
            y: state.currentGroundY + 0.085,
          });
          soundManager.playBossSlam();
          soundManager.playSkillBurst();
        } else {
          setActiveComboLabel('🌙 崩界餘波 · 三重裂隙月牙！');
          state.ultBeatShake = Math.max(state.ultBeatShake, 0.38);
          emitRadialPulse(
            slamX,
            slamZ,
            7.8,
            125,
            1.65,
            (hx, hz) => {
              spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xa855f7, 8, 6.2, 0.32);
            },
            3,
            state.currentGroundY,
            undefined,
            90,
            1.8,
            false,
            true,
            false
          );
          for (const spread of [-0.28, 0, 0.28]) {
            const wy = state.facingYaw + spread;
            _vec3A.set(slamX + Math.sin(wy) * 0.8, state.currentGroundY + 0.95, slamZ + Math.cos(wy) * 0.8);
            playerEffects.spawnProjectile({
              kind: 'crescent_wave',
              startPos: _vec3A,
              dirX: Math.sin(wy),
              dirZ: Math.cos(wy),
              damage: 98,
              speed: 24,
              life: 0.72,
              scale: 1.72,
              colorHex: spread === 0 ? 0xfacc15 : 0xa855f7,
              poiseDamage: 74,
              shieldBreakMult: 1.9,
              isHeavyOrUlt: true,
              isUlt: true,
            });
          }
          soundManager.playSlash(3);
        }
      }
      if (state.ultGreatswordTimer <= 0) {
        state.waistYaw = 0;
        state.waistLean = 0;
      }
    }

    // ③ 血月巨鐮無雙：【月蝕・黃泉刈魂陣】（黑月領域聚怪旋轉收割 -> 巨型彎月十字斬引爆吸血）
    if (state.ultScytheTimer > 0) {
      const scytheTotal = 1.32;
      state.ultScytheTimer = Math.max(0, state.ultScytheTimer - dt);
      const scytheElapsed = scytheTotal - state.ultScytheTimer;
      const scytheTimes = [0.36, 0.68, 0.96];
      const healPerEnemy = Math.ceil(state.maxHp * 0.06);
      const maxHeal = Math.ceil(state.maxHp * 0.5);

      while (state.ultScytheStep <= scytheTimes.length && scytheElapsed >= scytheTimes[state.ultScytheStep - 1]) {
        const sIdx = state.ultScytheStep;
        state.ultScytheStep += 1;
        const isFinale = sIdx === 3;
        const reach = isFinale ? 9.0 : sIdx === 2 ? 8.4 : 8.0;
        state.ultBeatShake = Math.max(state.ultBeatShake, isFinale ? 0.52 : 0.34);

        if (isFinale) {
          setActiveComboLabel('🌙 終結引爆 · 黃泉彎月十字斬！');
          state.ultBeatHitstop = Math.max(state.ultBeatHitstop, 0.072);
        } else {
          setActiveComboLabel('🌙 黑月領域 · 黃泉輪舞收割');
        }

        playerEffects.spawnUltEffect({
          kind: 'scythe_ring',
          x: state.x,
          z: state.z,
          groundY: state.currentGroundY,
          scale: isFinale ? 1.58 : sIdx === 2 ? 1.38 : 1.2,
          isFinale,
        });
        if (!isFinale) {
          playerEffects.spawnWeaponSlash({
            kind: 'vortex_pull',
            x: state.x,
            y: state.y,
            z: state.z,
            groundY: state.currentGroundY,
            colorHex: 0xf43f5e,
            radius: reach,
          });
        } else {
          for (const sign of [-1, 1]) {
            playerEffects.spawnWeaponSlash({
              kind: 'katana_flash',
              x: state.x,
              y: state.y + 1.15,
              z: state.z,
              length: 13.5,
              yaw: state.facingYaw + sign * 0.68,
              pitch: sign * 0.24,
              roll: sign * 0.32,
              maxLife: 0.48,
              colorHex: sign > 0 ? 0xf43f5e : 0xfde047,
            });
          }
          playerEffects.spawnWeaponSlash({
            kind: 'impact_ring',
            x: state.x,
            z: state.z,
            colorHex: 0xfde047,
            startScale: 0.7,
            endScale: 9.0,
            life: 0.46,
            y: state.currentGroundY + 0.095,
          });
        }

        emitRadialPulse(
          state.x,
          state.z,
          reach,
          isFinale ? 245 : sIdx === 2 ? 105 : 88,
          isFinale ? 1.9 : -1.85,
          (hx, hz) => {
            spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xf43f5e, isFinale ? 12 : 8, 6.4, 0.36);
            if (state.ultScytheHealTotal < maxHeal && state.hp > 0) {
              const add = Math.min(healPerEnemy, maxHeal - state.ultScytheHealTotal);
              state.ultScytheHealTotal += add;
              state.hp = Math.min(state.maxHp, state.hp + add);
              spawnSkillBurst(state.x, state.y + 1.0, state.z, 0x34d399, 6, 3.8, 0.32);
              soundManager.playHeal();
            }
          },
          3,
          state.currentGroundY,
          undefined,
          isFinale ? 125 : 52,
          isFinale ? 2.25 : 1.45,
          isFinale,
          true,
          isFinale
        );
        soundManager.playSlash(3);
        if (isFinale) soundManager.playBossSlam();
      }
      if (state.ultScytheTimer <= 0) {
        state.waistYaw = 0;
      }
    }

    // ④ 聖光月輪法杖無雙：【終焉・黑洞星殞湮滅】（雙層星象法陣＋黑洞強行聚怪 -> 巨型星隕砸入黑洞核爆）
    if (state.ultStaffTimer > 0) {
      const staffTotal = 1.48;
      state.ultStaffTimer = Math.max(0, state.ultStaffTimer - dt);
      const staffElapsed = staffTotal - state.ultStaffTimer;
      const staffTimes = [0.24, 0.56, 0.94, 1.16];

      while (state.ultStaffStep < staffTimes.length && staffElapsed >= staffTimes[state.ultStaffStep]) {
        const sIdx = state.ultStaffStep;
        state.ultStaffStep += 1;

        if (sIdx < 2) {
          for (let k = 0; k < 4; k++) {
            const ang = (k / 4) * Math.PI * 2 + sIdx * 0.65;
            _vec3A.set(state.x + Math.cos(ang) * 0.85, state.y + 1.15, state.z + Math.sin(ang) * 0.85);
            playerEffects.spawnProjectile({
              kind: 'magic_orb',
              startPos: _vec3A,
              dirX: Math.cos(ang),
              dirZ: Math.sin(ang),
              damage: 46,
              speed: 16.5,
              isUlt: true,
            });
          }
          playerEffects.spawnZoneEffect({
            kind: 'starfall',
            x: state.ultStaffCenterX + Math.cos(sIdx * 2.4) * 2.2,
            z: state.ultStaffCenterZ + Math.sin(sIdx * 2.4) * 2.2,
            groundY: state.currentGroundY,
            bonusDamage: 28,
          });
          soundManager.playMagicCast();
        } else if (sIdx === 2) {
          // 巨型星隕砸向黑洞中心
          setActiveComboLabel('🌙 星隕墜落 · 黑洞星爆臨界！');
          playerEffects.spawnUltEffect({
            kind: 'meteor',
            x: state.ultStaffCenterX,
            z: state.ultStaffCenterZ,
            groundY: state.currentGroundY,
            facingYaw: state.facingYaw,
            damage: 210,
            radius: 8.6,
          });
          soundManager.playMagicCast();
        } else {
          setActiveComboLabel('🌙 終焉核爆 · 黑洞星殞湮滅！');
          state.ultBeatShake = Math.max(state.ultBeatShake, 0.56);
          state.ultBeatHitstop = Math.max(state.ultBeatHitstop, 0.075);
          const cx = state.ultStaffCenterX;
          const cz = state.ultStaffCenterZ;
          playerEffects.spawnUltEffect({
            kind: 'corona',
            x: cx,
            z: cz,
            groundY: state.currentGroundY,
          });
          emitRadialPulse(cx, cz, 9.2, 245, 1.7, (hx, hz) => {
            spawnSkillBurst(hx, state.currentGroundY + 1.0, hz, 0xfef08a, 12, 6.8, 0.36);
          }, 3, state.currentGroundY, 4.0, 140, 2.2, true, true, true, 8.2);
          playerEffects.spawnWeaponSlash({
            kind: 'impact_ring',
            x: cx,
            z: cz,
            colorHex: 0xfacc15,
            startScale: 0.9,
            endScale: 9.2,
            life: 0.48,
            y: state.currentGroundY + 0.068,
          });
          playerEffects.spawnWeaponSlash({
            kind: 'impact_ring',
            x: cx,
            z: cz,
            colorHex: 0xa855f7,
            startScale: 0.6,
            endScale: 8.0,
            life: 0.42,
            y: state.currentGroundY + 0.092,
          });
          soundManager.playBossSlam();
          soundManager.playMagicCast();
        }
      }
      if (state.ultStaffTimer <= 0) {
        state.waistYaw = 0;
      }
    }

    // ⑤ 星辰獵月弓無雙：【月蝕・天穹流星矢雨】（升空光箭炸出滿月幻影 -> 密集光束箭雨覆蓋前方扇形 -> 貫穿狙擊光束）
    if (state.ultBowTimer > 0) {
      const bowTotal = 1.38;
      state.ultBowTimer = Math.max(0, state.ultBowTimer - dt);
      const bowElapsed = bowTotal - state.ultBowTimer;
      if (bowElapsed < 0.92 && !state.grounded) {
        state.vy = Math.max(state.vy, 1.15);
      }
      const bowTimes = [0.22, 0.48, 0.74, 0.98];
      while (state.ultBowStep < bowTimes.length && bowElapsed >= bowTimes[state.ultBowStep]) {
        const sIdx = state.ultBowStep;
        state.ultBowStep += 1;
        alignAttackFacing(true);
        const aimYaw = getAimYawFrom(state.x, state.z, state.facingYaw);

        if (sIdx < 3) {
          _vec3A.set(state.x + Math.sin(aimYaw) * 0.65, Math.max(state.y + 1.05, state.currentGroundY + 1.1), state.z + Math.cos(aimYaw) * 0.65);
          for (let s = -2; s <= 2; s++) {
            const yaw = aimYaw + s * 0.16;
            playerEffects.spawnProjectile({
              kind: 'starlight_arrow',
              startPos: _vec3A,
              dirX: Math.sin(yaw),
              dirZ: Math.cos(yaw),
              damage: 38,
              speed: 32,
              homing: true,
              range: 19,
              colorHex: s % 2 === 0 ? 0xfacc15 : 0xf43f5e,
              isUlt: true,
            });
          }
          soundManager.playBowShoot(0.92);
        } else {
          setActiveComboLabel('🌙 終結狙擊 · 滿月天穹貫穿光束！');
          state.ultBeatShake = Math.max(state.ultBeatShake, 0.5);
          state.ultBeatHitstop = Math.max(state.ultBeatHitstop, 0.065);
          const dirX = Math.sin(aimYaw);
          const dirZ = Math.cos(aimYaw);
          const ox = state.x + dirX * 0.95;
          const oy = Math.max(state.y + 1.0, state.currentGroundY + 1.0);
          const oz = state.z + dirZ * 0.95;
          playerEffects.spawnBeamZone('orbital_cannon', ox, oy, oz, dirX, dirZ, 0.72, 72);
          _vec3A.set(ox, oy, oz);
          playerEffects.spawnProjectile({
            kind: 'starlight_arrow',
            startPos: _vec3A,
            dirX,
            dirZ,
            damage: 215,
            speed: 52,
            piercing: true,
            range: 26,
            scale: 1.95,
            radius: 0.95,
            poiseDamage: 120,
            shieldBreakMult: 2.3,
            colorHex: 0xfef08a,
            isUlt: true,
          });
          const pt = findNearestForwardPoint(6.4, targets);
          emitRadialPulse(pt.x, pt.z, 6.8, 95, 1.45, (hx, hz) => {
            spawnSkillBurst(hx, state.currentGroundY + 0.9, hz, 0xfef08a, 10, 6.4, 0.34);
          }, 3, state.currentGroundY, undefined, 82, 1.9, true, true, true);
          soundManager.playSaintessBeam();
          soundManager.playBowShoot(1.0);
        }
      }
      if (state.ultBowTimer <= 0) {
        state.waistYaw = 0;
      }
    }

    // ⑥ 緋紅太刀無雙：【秘劍・緋雷龍驤】（原地拔刀揮斬 -> 單發毀滅級超長直線高壓裂光貫穿全場）
    if (state.ultKatanaTimer > 0) {
      const katanaTotal = 0.96;
      state.ultKatanaTimer = Math.max(0, state.ultKatanaTimer - dt);
      const ultElapsed = katanaTotal - state.ultKatanaTimer;
      state.lungeVx = 0;
      state.lungeVz = 0;

      if (!state.ultKatanaFinaleDone && ultElapsed >= 0.14) {
        state.ultKatanaFinaleDone = true;
        alignAttackFacing(true);
        const dirX = Math.sin(state.facingYaw);
        const dirZ = Math.cos(state.facingYaw);
        const slashLen = 26;

        setActiveComboLabel('🌙 秘劍・緋雷龍驤！！');
        state.ultBeatShake = Math.max(state.ultBeatShake, 0.56);
        state.ultBeatHitstop = Math.max(state.ultBeatHitstop, 0.085);

        // 單發毀滅級超長直線高壓刀氣貫穿所有敵人與首領
        const crit = rollKatanaCritDamage(365, 1.0, 1.85);
        emitLinePulse(
          state.x - dirX * 0.6,
          state.z - dirZ * 0.6,
          dirX,
          dirZ,
          slashLen,
          2.3,
          crit.damage,
          2.0,
          (hx, hz) => {
            spawnSkillBurst(hx, state.currentGroundY + 1.0, hz, 0xfef08a, 14, 8.4, 0.38);
          },
          state.currentGroundY,
          165,
          2.6,
          true,
          true,
          true
        );

        playerEffects.spawnUltEffect({
          kind: 'katana_dragon_rift',
          x: state.x,
          y: state.y,
          z: state.z,
          groundY: state.currentGroundY,
          facingYaw: state.facingYaw,
          length: slashLen,
        });

        // 沿超長刀氣路徑綻放緋金龍驤雷電與拔刀寒光
        for (let seg = 0; seg < 4; seg++) {
          const dist = 2.5 + seg * 5.8;
          const lx = state.x + dirX * dist;
          const lz = state.z + dirZ * dist;
          playerEffects.spawnUltEffect({
            kind: 'katana_thunder',
            x: lx,
            y: state.currentGroundY,
            z: lz,
            isVertical: true,
            scale: seg === 0 ? 1.5 : 1.15,
            colorHex: seg % 2 === 0 ? 0xe11d48 : 0xfacc15,
          });
        }
        playerEffects.spawnWeaponSlash({
          kind: 'katana_flash',
          x: state.x + dirX * 4.5,
          y: state.y + 1.06,
          z: state.z + dirZ * 4.5,
          length: 16.0,
          yaw: state.facingYaw,
          pitch: 0.05,
          roll: 0.14,
          maxLife: 0.52,
          colorHex: 0xe11d48,
        });
        playerEffects.spawnWeaponSlash({
          kind: 'katana_flash',
          x: state.x + dirX * 2.2,
          y: state.y + 1.0,
          z: state.z + dirZ * 2.2,
          length: 8.5,
          yaw: state.facingYaw + Math.PI * 0.5,
          pitch: 0.12,
          roll: 0.25,
          maxLife: 0.42,
          colorHex: 0xfacc15,
        });
        playerEffects.spawnWeaponSlash({
          kind: 'impact_ring',
          x: state.x + dirX * 1.4,
          z: state.z + dirZ * 1.4,
          colorHex: 0xe11d48,
          startScale: 0.8,
          endScale: 6.8,
          life: 0.4,
          y: state.currentGroundY + 0.068,
        });
        spawnSkillBurst(state.x + dirX * 1.6, state.y + 1.0, state.z + dirZ * 1.6, 0xffe4e6, 28, 10.5, 0.44);
        soundManager.playKatanaUltFlash(7);
        soundManager.playBossSlam();
        soundManager.playKatanaDraw();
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
          state.lightComboStep = 0;
          state.heavyChainStep = 1;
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

    // 移動控制（雙刀常駐 +15% 移速；弓箭弱攻 100% 全速奔跑不減速；起手前 20% 允許搖桿微調朝向）
    const attackProgress =
      state.actionMode !== 'idle' ? state.attackTimer / Math.max(0.01, state.attackDuration) : 0;
    const inEarlyAimWindow = state.actionMode !== 'idle' && attackProgress <= 0.2;

    if (state.dodging) {
      state.dodgeTimer += dt;
      const dashSpeed = 14.5;
      state.x += state.dodgeDirX * dashSpeed * dt;
      state.z += state.dodgeDirZ * dashSpeed * dt;
      speedRatio = 1.4;
      if (state.queuedAction === 'light' && state.dodgeTimer >= 0.13) {
        state.dodging = false;
        state.queuedAction = null;
        state.dodgeAttackWindowTimer = 0;
        startDodgeLeapSlash();
      } else if (state.dodgeTimer >= state.dodgeDuration) {
        state.dodging = false;
        state.dodgeAttackWindowTimer = 0.36;
        if (state.queuedAction) {
          const queued = state.queuedAction;
          state.queuedAction = null;
          if (queued === 'heavy') {
            const next = resolveNextHeavyFromState();
            if (next) {
              startHeavyAction(next.kind, next.chainStep);
            }
          } else if (queued === 'light') {
            state.dodgeAttackWindowTimer = 0;
            startDodgeLeapSlash();
          }
        }
      }
    } else if (
      state.actionMode === 'heavy' &&
      (state.heavyKind === 'tb_c4' ||
        state.heavyKind === 'tb_c5' ||
        state.heavyKind === 'tb_c2_finisher')
    ) {
      if (hasLockDir) {
        state.facingYaw = lerpAngle(state.facingYaw, lockYaw, 1 - Math.exp(-12 * dt));
      } else if (inEarlyAimWindow && input.lenSq > 0.02) {
        const targetYaw = Math.atan2(input.x, input.z);
        state.facingYaw = lerpAngle(state.facingYaw, targetYaw, 1 - Math.exp(-16 * dt));
      } else if (hasSoftDir) {
        state.facingYaw = lerpAngle(state.facingYaw, softYaw, 1 - Math.exp(-10 * dt));
      } else if (input.lenSq > 0.02) {
        const targetYaw = Math.atan2(input.x, input.z);
        state.facingYaw = lerpAngle(state.facingYaw, targetYaw, 1 - Math.exp(-7 * dt));
      }
      const rushSpeed =
        state.heavyKind === 'tb_c5' ? 13.0 : state.heavyKind === 'tb_c2_finisher' ? 9.4 : 11.4;
      const isFlipEnd = state.heavyKind === 'tb_c5' && state.attackTimer / state.attackDuration > 0.76;
      const dirSign = isFlipEnd ? -1 : 1;
      state.x += Math.sin(state.facingYaw) * rushSpeed * dirSign * dt;
      state.z += Math.cos(state.facingYaw) * rushSpeed * dirSign * dt;
      speedRatio = 1.25;
    } else if (state.ultKatanaTimer > 0) {
      speedRatio = 0;
    } else if (state.ultTwinTimer > 0) {
      speedRatio = 1.45;
    } else if (state.ultGreatswordTimer > 0 || state.ultScytheTimer > 0) {
      speedRatio = 0.6;
    } else if (input.lenSq > 0.001) {
      const baseSpeed =
        (currentWeapon === 'twinblades' ? 6.1 * 1.15 : currentWeapon === 'katana' ? 6.1 * 1.1 : 6.1) *
        state.fashionBonuses.moveSpeedMult;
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
        const targetYaw = Math.atan2(nx, nz);
        if (inEarlyAimWindow && !isBowMobileFire) {
          // 攻擊起手前 20% 允許左搖桿順暢微調揮砍朝向
          state.facingYaw = lerpAngle(state.facingYaw, targetYaw, 1 - Math.exp(-18 * dt));
          if (state.hasSoftLockTarget && !hasSoftDir) {
            state.hasSoftLockTarget = false;
          }
        } else if (hasSoftDir && state.actionMode !== 'idle' && !isBowMobileFire) {
          state.facingYaw = lerpAngle(state.facingYaw, softYaw, 1 - Math.exp(-13 * dt));
        } else {
          const turnRate = state.actionMode !== 'idle' && !isBowMobileFire ? 4.2 : 16;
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

    // 揮砍前衝或後躍動量衰減（鎖定或軟鎖定期間微調前衝方向朝向目標，並保留安全距離防止穿模滑過頭）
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
      const isPassThrough =
        state.pendingLungePassThrough ||
        (currentWeapon === 'katana' && state.actionMode === 'light' && state.lightComboStep === 4) ||
        (state.actionMode === 'heavy' &&
          (state.heavyKind === 'kt_c5' || state.heavyKind === 'bs_alt_cross'));
      const activeTargetDistSq = hasLockDir
        ? lockDx * lockDx + lockDz * lockDz
        : hasSoftDir
          ? softDistSq
          : Infinity;
      const standoff = getWeaponStandoffDistance();
      const withinSafeStandoff =
        isForwardLunge && !isPassThrough && activeTargetDistSq <= standoff * standoff;

      if (!withinSafeStandoff) {
        state.x += state.lungeVx * dt;
        state.z += state.lungeVz * dt;
      }
      const lungeDecayRate = withinSafeStandoff ? 36 : 11.5;
      const lungeDamp = Math.exp(-lungeDecayRate * dt);
      state.lungeVx *= lungeDamp;
      state.lungeVz *= lungeDamp;
    }

    // 重力、披風滑翔氣流緩降、斜坡貼合與落地彈壓
    const wasGrounded = state.grounded;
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
        if (!wasGrounded && state.leapImpactPending) {
          state.leapImpactPending = false;
          const { trailColor, accentColor } = getActiveTrailColors();
          const impactFwdX = Math.sin(state.facingYaw);
          const impactFwdZ = Math.cos(state.facingYaw);
          const impactX = state.x + impactFwdX * 0.85;
          const impactZ = state.z + impactFwdZ * 0.85;
          playerEffects.spawnWeaponSlash({
            kind: 'impact_ring',
            x: impactX,
            z: impactZ,
            colorHex: trailColor,
            startScale: 0.45,
            endScale: 3.1,
            life: 0.28,
            y: resolvedGroundY + 0.12,
          });
          playerEffects.spawnWeaponSlash({
            kind: 'impact_ring',
            x: impactX,
            z: impactZ,
            colorHex: accentColor,
            startScale: 0.3,
            endScale: 2.1,
            life: 0.22,
            y: resolvedGroundY + 0.14,
          });
          spawnSkillBurst(impactX, resolvedGroundY + 0.45, impactZ, trailColor, 14, 5.8, 0.32);
          emitRadialPulse(
            impactX,
            impactZ,
            2.55,
            16,
            0.78,
            undefined,
            3,
            resolvedGroundY,
            undefined,
            28,
            1.35
          );
          state.slamRingTimer = Math.max(state.slamRingTimer, 0.22);
          soundManager.playSkillBurst();
        }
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
    contactShadow.position.y = -(state.y - resolvedGroundY) + 0.082;
    (contactShadow.material as THREE.MeshBasicMaterial).opacity =
      0.64 * Math.max(0.28, 1 - heightAboveGround * 0.26);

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
      const isGliding = state.gliding && !state.grounded;
      playerEffects.spawnGlideTrail(
        dt,
        elapsed,
        isGliding,
        state.x,
        state.y,
        state.z,
        state.facingYaw
      );
      if (isGliding) {
        cape.rotation.x = THREE.MathUtils.damp(cape.rotation.x, 1.14 + Math.sin(elapsed * 10) * 0.07, 14, dt);
        cape.scale.set(1.36, 1.06, 1.15);
      } else {
        cape.rotation.x = THREE.MathUtils.damp(cape.rotation.x, 0.24 + breath * 0.04, 14, dt);
        cape.scale.set(1, 1, 1);
      }
    }

    // 更新法杖周身 0~4 顆漂浮月光法球位置與旋轉
    playerEffects.updateFloatingOrbs(elapsed, dt, currentWeapon === 'moon_staff', state.moonOrbs);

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
      let actionDt = dt;
      if (state.snapFreezeTimer > 0) {
        state.snapFreezeTimer = Math.max(0, state.snapFreezeTimer - dt);
        actionDt = dt * 0.14;
      }
      state.attackTimer +=
        actionDt *
        (1 + state.awakeningBonuses.attackSpeedBonus + state.fashionBonuses.attackSpeedBonus);
      const t = Math.min(1, state.attackTimer / state.attackDuration);
      const step = state.lightComboStep;
      const curve = evalSlashCurve(t);
      let slashProgress = 0;

      if (state.isDodgeLeapSlash) {
        if (isStaff) {
          useLeftGrip = false;
          const castSwing = Math.sin(Math.min(1, t / 0.7) * Math.PI);
          targetPivotPosX = -0.34;
          targetPivotPosY = 0.78 + castSwing * 0.24;
          targetPivotPosZ = 0.34 + castSwing * 0.22;
          wpX = THREE.MathUtils.lerp(idleWpX, 1.05, castSwing);
          wpY = castSwing * 0.28;
          wpZ = THREE.MathUtils.lerp(idleWpZ, 0.08, castSwing);
          targetWaistLean = castSwing * 0.2;

          if (!state.stepEventFired && t >= 0.22) {
            state.stepEventFired = true;
            bodyPivot.updateMatrixWorld(true);
            staffCastAnchor.getWorldPosition(_vec3A);
            _vec3A.y = state.y + 1.04;
            const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
            for (let s = -1; s <= 1; s++) {
              const orbYaw = aimYaw + s * 0.16;
              playerEffects.spawnProjectile({
                kind: 'magic_orb',
                startPos: _vec3A,
                dirX: Math.sin(orbYaw),
                dirZ: Math.cos(orbYaw),
                damage: 24,
              });
            }
            state.moonOrbs = Math.min(4, state.moonOrbs + 1);
            spawnSkillBurst(_vec3A.x, _vec3A.y, _vec3A.z, 0xa855f7, 10, 4.8, 0.26);
          }
        } else if (isBow) {
          useLeftGrip = false;
          targetWaistYaw = -0.58;
          headYawCompensationRatio = 0.92;
          freeLeftTargetX = 0.14;
          freeLeftTargetY = 0.78;
          freeLeftTargetZ = 0.52;
          targetLeftRotX = 0.06;
          targetLeftRotY = 0.58;
          targetLeftRotZ = 0.04;

          const pullBack = t < 0.24 ? easeInOutQuad(t / 0.24) : Math.max(0, 1 - (t - 0.24) / 0.32);
          targetPivotPosX = -0.14;
          targetPivotPosY = 0.78;
          targetPivotPosZ = THREE.MathUtils.lerp(0.32, 0.06, pullBack);
          wpX = 0.18;
          wpY = -0.3;
          wpZ = 0.45;

          if (!state.stepEventFired && t >= 0.22) {
            state.stepEventFired = true;
            bodyPivot.updateMatrixWorld(true);
            bowMuzzleAnchor.getWorldPosition(_vec3A);
            _vec3A.y = state.y + 1.02;
            const baseAimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
            for (let s = -1; s <= 1; s++) {
              const yaw = baseAimYaw + s * 0.14;
              playerEffects.spawnProjectile({
                kind: 'starlight_arrow',
                startPos: _vec3A,
                dirX: Math.sin(yaw),
                dirZ: Math.cos(yaw),
                damage: 24,
              });
            }
            spawnSkillBurst(_vec3A.x, _vec3A.y, _vec3A.z, 0xfacc15, 8, 4.4, 0.22);
          }
        } else {
          const basePivotY = isTwin ? idleTwinRPosY : weaponPivotBasePos.y;
          useLeftGrip = !isTwin;
          leftHandBlendRate = 34;
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            wpX = THREE.MathUtils.lerp(idleWpX, -0.94, e);
            wpY = THREE.MathUtils.lerp(idleWpY, 0.58, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 0.18, e);
            targetPivotPosY = THREE.MathUtils.lerp(basePivotY, 0.94, e);
            targetWaistLean = THREE.MathUtils.lerp(0, -0.24, e);
            if (isTwin) {
              freeLeftTargetX = THREE.MathUtils.lerp(0.42, 0.38, e);
              freeLeftTargetY = THREE.MathUtils.lerp(0.64, 0.94, e);
              freeLeftTargetZ = THREE.MathUtils.lerp(0.28, 0.24, e);
              targetLeftRotX = THREE.MathUtils.lerp(0.48, -0.82, e);
              targetLeftRotZ = THREE.MathUtils.lerp(-0.42, -0.28, e);
            }
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              state.vy = Math.min(state.vy, -10.5);
              triggerSlashReleaseLunge();
              const snapColor = isKatana
                ? 0xe11d48
                : isScythe
                  ? 0xf43f5e
                  : isTwin
                    ? 0x2dd4bf
                    : 0x38bdf8;
              triggerSnapSlashEffects(snapColor, true, isTwin, 0.022);
              state.earPitchVel -= 8.4;
            }
            targetPivotPosY = THREE.MathUtils.lerp(0.94, basePivotY, e);
            wpX = THREE.MathUtils.lerp(-0.94, 1.88, e);
            wpY = THREE.MathUtils.lerp(0.58, 0.2, e);
            wpZ = THREE.MathUtils.lerp(0.18, 0.1, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.24, 0.44, e);
            if (isTwin) {
              freeLeftTargetX = THREE.MathUtils.lerp(0.38, 0.16, e);
              freeLeftTargetY = THREE.MathUtils.lerp(0.94, 0.48, e);
              freeLeftTargetZ = THREE.MathUtils.lerp(0.24, 0.48, e);
              targetLeftRotX = THREE.MathUtils.lerp(-0.82, 1.38, e);
              targetLeftRotZ = THREE.MathUtils.lerp(-0.28, -0.46, e);
            }
            state.inHitWindow = true;
            slashProgress = e;

            if (e > 0.72 && !state.slamImpactDone) {
              state.slamImpactDone = true;
              state.squash = 0.72;
              state.slamRingTimer = 0.26;
              slamRing.position.set(
                state.x + fwdX * 1.15,
                resolvedGroundY + 0.12,
                state.z + fwdZ * 1.15
              );
              slamRing.scale.setScalar(0.55);
              slamRing.visible = true;
              playerEffects.spawnWeaponSlash({
                kind: 'impact_ring',
                x: state.x + fwdX * 1.15,
                z: state.z + fwdZ * 1.15,
                colorHex: isKatana ? 0xe11d48 : isScythe ? 0xf43f5e : isTwin ? 0x2dd4bf : 0x38bdf8,
                startScale: 0.4,
                endScale: 2.8,
                life: 0.22,
                y: resolvedGroundY + 0.085,
              });
            }
          } else {
            if (!state.slamImpactDone) {
              state.slamImpactDone = true;
              state.squash = 0.72;
              state.slamRingTimer = 0.26;
              slamRing.position.set(
                state.x + fwdX * 1.15,
                resolvedGroundY + 0.12,
                state.z + fwdZ * 1.15
              );
              slamRing.scale.setScalar(0.55);
              slamRing.visible = true;
            }
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            wpX = THREE.MathUtils.lerp(1.88 + over * 0.42, idleWpX, e);
            wpY = THREE.MathUtils.lerp(0.2, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.1, idleWpZ, e);
            targetWaistLean = THREE.MathUtils.lerp(0.44, 0, e);
            if (isTwin) {
              freeLeftTargetX = THREE.MathUtils.lerp(0.16, 0.42, e);
              freeLeftTargetY = THREE.MathUtils.lerp(0.48, 0.64, e);
              freeLeftTargetZ = THREE.MathUtils.lerp(0.48, 0.28, e);
              targetLeftRotX = THREE.MathUtils.lerp(1.38, 0.48, e);
              targetLeftRotZ = THREE.MathUtils.lerp(-0.46, -0.42, e);
            }
            state.inHitWindow = t < 0.72;
            slashProgress = Math.min(1.06, 1 + over);
          }
        }
      } else if (isTwin) {
        useLeftGrip = false;
        leftHandBlendRate = 34;
        if (step === 1) {
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            wpX = THREE.MathUtils.lerp(idleWpX, -0.35, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.5, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.05, e);
            targetPivotPosX = THREE.MathUtils.lerp(idleTwinRPosX, -0.48, e);
            targetPivotPosY = THREE.MathUtils.lerp(idleTwinRPosY, 0.84, e);
            targetPivotPosZ = THREE.MathUtils.lerp(idleTwinRPosZ, 0.18, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.36, e);
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0x2dd4bf, false, false);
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
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            wpX = THREE.MathUtils.lerp(1.15 + over * 0.6, idleWpX, e);
            wpY = THREE.MathUtils.lerp(1.95 + over * 1.1, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.68 - over * 0.25, idleWpZ, e);
            targetPivotPosX = THREE.MathUtils.lerp(0.15, idleTwinRPosX, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.56, idleTwinRPosY, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.48, idleTwinRPosZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.48 + over * 0.45, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.24, 0, e);
            state.inHitWindow = t < 0.58;
            slashProgress = Math.min(1.06, 1 + over);
          }
        } else if (step === 2) {
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            freeLeftTargetX = THREE.MathUtils.lerp(0.42, 0.48, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.64, 0.84, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.28, 0.24, e);
            targetLeftRotX = THREE.MathUtils.lerp(0.48, -0.24, e);
            targetLeftRotY = THREE.MathUtils.lerp(0.25, 0.48, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.42, -0.96, e);
            targetPivotPosX = -0.44;
            targetPivotPosY = 0.64;
            targetPivotPosZ = THREE.MathUtils.lerp(0.28, 0.08, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, 0.45, e);
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0x2dd4bf, false, false);
              state.earPitchVel -= 3.6;
            }
            freeLeftTargetX = THREE.MathUtils.lerp(0.48, -0.18, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.84, 0.56, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.24, 0.48, e);
            targetLeftRotX = THREE.MathUtils.lerp(-0.24, 1.25, e);
            targetLeftRotY = THREE.MathUtils.lerp(0.48, -1.85, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.96, -0.52, e);
            targetPivotPosX = -0.44;
            targetPivotPosY = 0.64;
            targetPivotPosZ = 0.06;
            targetWaistYaw = THREE.MathUtils.lerp(0.45, -0.52, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.22, e);
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            freeLeftTargetX = THREE.MathUtils.lerp(-0.18 - over * 0.25, 0.42, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.56, 0.64, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.48, 0.28, e);
            targetLeftRotX = THREE.MathUtils.lerp(1.25, 0.48, e);
            targetLeftRotY = THREE.MathUtils.lerp(-1.85 - over * 0.9, 0.25, e);
            targetLeftRotZ = THREE.MathUtils.lerp(-0.52, -0.42, e);
            targetPivotPosX = -0.44;
            targetPivotPosY = 0.64;
            targetPivotPosZ = THREE.MathUtils.lerp(0.06, 0.28, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.52 - over * 0.45, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.22, 0, e);
            state.inHitWindow = t < 0.58;
            slashProgress = Math.min(1.06, 1 + over);
          }
        } else {
          // 雙刀 L3 終結：疾風十字 360° 旋斬
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.55, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.18, e);
            targetPivotPosX = THREE.MathUtils.lerp(idleTwinRPosX, -0.34, e);
            targetPivotPosY = THREE.MathUtils.lerp(idleTwinRPosY, 0.72, e);
            targetPivotPosZ = THREE.MathUtils.lerp(idleTwinRPosZ, 0.34, e);
            wpX = THREE.MathUtils.lerp(idleWpX, -0.1, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.35, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.25, e);
            freeLeftTargetX = THREE.MathUtils.lerp(0.42, 0.34, e);
            freeLeftTargetY = THREE.MathUtils.lerp(0.64, 0.72, e);
            freeLeftTargetZ = THREE.MathUtils.lerp(0.28, 0.34, e);
            targetLeftRotX = -0.1;
            targetLeftRotY = 0.35;
            targetLeftRotZ = -1.25;
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0x2dd4bf, true, true);
              state.earPitchVel -= 6.8;
            }
            forceImmediateWaistSpin = true;
            targetWaistYaw = -0.55 + e * (Math.PI * 2 + 0.55);
            targetWaistLean = 0.28;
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
            slashProgress = e;
          } else {
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            forceImmediateWaistSpin = true;
            targetWaistYaw = THREE.MathUtils.lerp(Math.PI * 2 + over * 0.85, Math.PI * 2, e);
            targetWaistLean = THREE.MathUtils.lerp(0.28, 0, e);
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
            state.inHitWindow = t < 0.7;
            slashProgress = Math.min(1.06, 1 + over);
          }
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
          if (step === 4) {
            for (let s = -1; s <= 1; s += 2) {
              const orbYaw = aimYaw + s * 0.18;
              playerEffects.spawnProjectile({
                kind: 'magic_orb',
                startPos: _vec3A,
                dirX: Math.sin(orbYaw),
                dirZ: Math.cos(orbYaw),
                damage: 24,
              });
            }
          } else {
            playerEffects.spawnProjectile({
              kind: 'magic_orb',
              startPos: _vec3A,
              dirX: Math.sin(aimYaw),
              dirZ: Math.cos(aimYaw),
              damage: 28,
            });
          }
          if (state.moonlightResonance) {
            playerEffects.spawnProjectile({
              kind: 'twin_wave',
              startPos: _vec3A,
              dirX: Math.sin(aimYaw),
              dirZ: Math.cos(aimYaw),
              damage: 18,
              speed: 22,
              life: 0.4,
              scale: 0.56,
              colorHex: 0x7dd3fc,
              isResonanceWave: true,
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
          if (step >= 3 && input.x * fwdX + input.z * fwdZ < -0.25) {
            // 拉距風箏微退步
            state.lungeVx = -fwdX * 3.6;
            state.lungeVz = -fwdZ * 3.6;
          }
          if (step === 2 || step === 4) {
            const spread = step === 4 ? 0.12 : 0.08;
            for (let s = -1; s <= 1; s += 2) {
              const yaw = baseAimYaw + s * spread;
              playerEffects.spawnProjectile({
                kind: 'starlight_arrow',
                startPos: _vec3A,
                dirX: Math.sin(yaw),
                dirZ: Math.cos(yaw),
                damage: step === 4 ? 22 : 18,
              });
            }
          } else {
            playerEffects.spawnProjectile({
              kind: 'starlight_arrow',
              startPos: _vec3A,
              dirX: Math.sin(baseAimYaw),
              dirZ: Math.cos(baseAimYaw),
              damage: step === 3 ? 32 : 26,
            });
          }
          if (state.moonlightResonance) {
            playerEffects.spawnProjectile({
              kind: 'twin_wave',
              startPos: _vec3A,
              dirX: Math.sin(baseAimYaw),
              dirZ: Math.cos(baseAimYaw),
              damage: 18,
              speed: 23,
              life: 0.42,
              scale: 0.54,
              colorHex: 0x7dd3fc,
              isResonanceWave: true,
            });
          }
          spawnSkillBurst(_vec3A.x, _vec3A.y, _vec3A.z, 0xfacc15, 5, 3.6, 0.18);
        }
      } else if (isScythe) {
        if (step % 2 === 1 && step !== 4) {
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            wpX = THREE.MathUtils.lerp(idleWpX, 0.18, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.52, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.48, e);
            targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, -0.46, e);
            targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.26, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.52, e);
            targetWaistLean = THREE.MathUtils.lerp(0, -0.1, e);
            useLeftGrip = true;
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0xf43f5e, false, false);
              state.earPitchVel -= 5.2;
            }
            wpX = 0.25;
            wpY = THREE.MathUtils.lerp(-0.52, 2.85, e);
            wpZ = THREE.MathUtils.lerp(1.48, 1.38, e);
            targetPivotPosX = THREE.MathUtils.lerp(-0.46, -0.2, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.26, 0.48, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.52, 0.64, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.1, 0.3, e);
            useLeftGrip = false;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            wpX = THREE.MathUtils.lerp(0.25, idleWpX, e);
            wpY = THREE.MathUtils.lerp(2.85 + over * 1.5, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.38, idleWpZ, e);
            targetPivotPosX = THREE.MathUtils.lerp(-0.2, weaponPivotBasePos.x, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.48, weaponPivotBasePos.z, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.64 + over * 0.65, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.3, 0, e);
            useLeftGrip = e > 0.35;
            state.inHitWindow = t < 0.58;
            slashProgress = Math.min(1.06, 1 + over);
          }
        } else if (step === 2) {
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            wpX = THREE.MathUtils.lerp(idleWpX, 0.32, e);
            wpY = THREE.MathUtils.lerp(idleWpY, 2.75, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.32, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, 0.58, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.12, e);
            useLeftGrip = false;
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0xf43f5e, false, false);
              state.earPitchVel -= 4.6;
            }
            wpX = THREE.MathUtils.lerp(0.32, -0.18, e);
            wpY = THREE.MathUtils.lerp(2.75, -0.45, e);
            wpZ = THREE.MathUtils.lerp(1.32, 1.24, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.58, -0.58, e);
            targetWaistLean = THREE.MathUtils.lerp(0.12, 0.28, e);
            useLeftGrip = false;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            wpX = THREE.MathUtils.lerp(-0.18, idleWpX, e);
            wpY = THREE.MathUtils.lerp(-0.45 - over * 1.4, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.24, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.58 - over * 0.65, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.28, 0, e);
            useLeftGrip = e > 0.35;
            state.inHitWindow = t < 0.58;
            slashProgress = Math.min(1.06, 1 + over);
          }
        } else {
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            wpX = THREE.MathUtils.lerp(idleWpX, 1.12, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.45, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.42, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.62, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.16, e);
            useLeftGrip = true;
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0xf43f5e, true, false);
              state.earPitchVel -= 6.8;
            }
            forceImmediateWaistSpin = true;
            headYawCompensationRatio = 0.18;
            targetWaistYaw = -0.62 + e * (Math.PI * 2 + 0.62);
            targetWaistLean = 0.28;
            wpX = 1.42;
            wpY = -0.35;
            wpZ = 1.38;
            useLeftGrip = true;
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            forceImmediateWaistSpin = true;
            headYawCompensationRatio = 0.18;
            targetWaistYaw = THREE.MathUtils.lerp(Math.PI * 2 + over * 0.9, Math.PI * 2, e);
            targetWaistLean = THREE.MathUtils.lerp(0.28, 0, e);
            wpX = THREE.MathUtils.lerp(1.42, idleWpX, e);
            wpY = THREE.MathUtils.lerp(-0.35, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.38, idleWpZ, e);
            useLeftGrip = true;
            state.inHitWindow = t < 0.7;
            slashProgress = Math.min(1.06, 1 + over);
          }
        }
      } else {
        // 緋紅太刀 vs 黑暗符文大劍 L1 ~ L4
        if (isKatana) {
          if (step === 1) {
            // 居合踏前斬：0~25% 納刀蓄勢 -> 25~45% 迅捷拔刀突進一閃 -> 45~100% 慣性收勢
            if (curve.phase === 'windup') {
              const e = curve.windupE;
              targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, 0.25, e);
              targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.35, e);
              targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.06, e);
              wpX = THREE.MathUtils.lerp(idleWpX, -0.38, e);
              wpY = THREE.MathUtils.lerp(idleWpY, -0.64, e);
              wpZ = THREE.MathUtils.lerp(idleWpZ, 1.4, e);
              targetWaistYaw = THREE.MathUtils.lerp(0, -0.5, e);
              targetWaistLean = THREE.MathUtils.lerp(0, 0.26, e);
              useLeftGrip = false;
              freeLeftTargetX = 0.28;
              freeLeftTargetY = 0.32;
              freeLeftTargetZ = 0.05;
            } else if (curve.phase === 'snap') {
              const e = curve.snapE;
              if (prevT < 0.25) {
                triggerSlashReleaseLunge();
                triggerSnapSlashEffects(0xe11d48, false, false);
                state.earPitchVel -= 5.2;
              }
              targetPivotPosX = THREE.MathUtils.lerp(0.25, -0.4, e);
              targetPivotPosY = THREE.MathUtils.lerp(0.35, 0.65, e);
              targetPivotPosZ = THREE.MathUtils.lerp(0.06, 0.44, e);
              wpX = THREE.MathUtils.lerp(-0.28, 0.24, e);
              wpY = THREE.MathUtils.lerp(-0.64, 2.58, e);
              wpZ = THREE.MathUtils.lerp(1.4, 1.24, e);
              targetWaistYaw = THREE.MathUtils.lerp(-0.5, 0.58, e);
              targetWaistLean = 0.3;
              useLeftGrip = false;
              state.inHitWindow = true;
              slashProgress = e;
            } else {
              const over = curve.followHoldOvershoot;
              const e = curve.returnE;
              targetPivotPosX = THREE.MathUtils.lerp(-0.4, weaponPivotBasePos.x, e);
              targetPivotPosY = THREE.MathUtils.lerp(0.65, weaponPivotBasePos.y, e);
              targetPivotPosZ = THREE.MathUtils.lerp(0.44, weaponPivotBasePos.z, e);
              wpX = THREE.MathUtils.lerp(0.24, idleWpX, e);
              wpY = THREE.MathUtils.lerp(2.58 + over * 1.4, idleWpY, e);
              wpZ = THREE.MathUtils.lerp(1.24, idleWpZ, e);
              targetWaistYaw = THREE.MathUtils.lerp(0.58 + over * 0.65, 0, e);
              targetWaistLean = THREE.MathUtils.lerp(0.3, 0, e);
              useLeftGrip = e > 0.36;
              state.inHitWindow = t < 0.58;
              slashProgress = Math.min(1.06, 1 + over);
            }
          } else if (step === 2) {
            if (curve.phase === 'windup') {
              const e = curve.windupE;
              wpX = THREE.MathUtils.lerp(idleWpX, 0.26, e);
              wpY = THREE.MathUtils.lerp(idleWpY, 2.48, e);
              wpZ = THREE.MathUtils.lerp(idleWpZ, 1.22, e);
              targetWaistYaw = THREE.MathUtils.lerp(0, 0.54, e);
              targetWaistLean = THREE.MathUtils.lerp(0, 0.14, e);
              useLeftGrip = true;
            } else if (curve.phase === 'snap') {
              const e = curve.snapE;
              if (prevT < 0.25) {
                triggerSlashReleaseLunge();
                triggerSnapSlashEffects(0xe11d48, false, false);
                state.earPitchVel -= 4.4;
              }
              wpX = THREE.MathUtils.lerp(0.26, -0.22, e);
              wpY = THREE.MathUtils.lerp(2.48, -0.42, e);
              wpZ = THREE.MathUtils.lerp(1.22, 1.18, e);
              targetWaistYaw = THREE.MathUtils.lerp(0.54, -0.54, e);
              targetWaistLean = THREE.MathUtils.lerp(0.14, 0.26, e);
              useLeftGrip = true;
              state.inHitWindow = true;
              slashProgress = e;
            } else {
              const over = curve.followHoldOvershoot;
              const e = curve.returnE;
              wpX = THREE.MathUtils.lerp(-0.22, idleWpX, e);
              wpY = THREE.MathUtils.lerp(-0.42 - over * 1.3, idleWpY, e);
              wpZ = THREE.MathUtils.lerp(1.18, idleWpZ, e);
              targetWaistYaw = THREE.MathUtils.lerp(-0.54 - over * 0.65, 0, e);
              targetWaistLean = THREE.MathUtils.lerp(0.26, 0, e);
              useLeftGrip = true;
              state.inHitWindow = t < 0.58;
              slashProgress = Math.min(1.06, 1 + over);
            }
          } else {
            // L3 · 居合迅影穿身斬（0~25% 壓身收刀 -> 25~45% 無敵穿身極速一閃 -> 45~100% 殘心收勢）
            if (curve.phase === 'windup') {
              const e = curve.windupE;
              useLeftGrip = false;
              freeLeftTargetX = 0.28;
              freeLeftTargetY = 0.32;
              freeLeftTargetZ = 0.04;
              targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, 0.24, e);
              targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.34, e);
              targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.06, e);
              wpX = THREE.MathUtils.lerp(idleWpX, -0.44, e);
              wpY = THREE.MathUtils.lerp(idleWpY, -0.68, e);
              wpZ = THREE.MathUtils.lerp(idleWpZ, 1.44, e);
              targetWaistYaw = THREE.MathUtils.lerp(0, -0.58, e);
              targetWaistLean = THREE.MathUtils.lerp(0, 0.28, e);
            } else if (curve.phase === 'snap') {
              const e = curve.snapE;
              if (prevT < 0.25) {
                triggerSlashReleaseLunge();
                triggerSnapSlashEffects(0xe11d48, true, false, 0.024);
                state.earPitchVel -= 6.4;
                playerEffects.spawnWeaponSlash({
                  kind: 'afterimage',
                  x: state.x,
                  y: state.y,
                  z: state.z,
                  yaw: state.facingYaw,
                  colorHex: 0xe11d48,
                });
                playerEffects.spawnWeaponSlash({
                  kind: 'impact_ring',
                  x: state.x + fwdX * 1.1,
                  z: state.z + fwdZ * 1.1,
                  colorHex: 0xe11d48,
                  startScale: 0.45,
                  endScale: 3.2,
                  life: 0.24,
                  y: resolvedGroundY + 0.08,
                });
                playerEffects.spawnWeaponSlash({
                  kind: 'katana_flash',
                  x: state.x + fwdX * 1.6,
                  y: state.y + 0.94,
                  z: state.z + fwdZ * 1.6,
                  length: 5.4,
                  yaw: state.facingYaw,
                  pitch: 0.18,
                  roll: 0.38,
                  maxLife: 0.28,
                  colorHex: 0xe11d48,
                });
                playerEffects.spawnWeaponSlash({
                  kind: 'katana_flash',
                  x: state.x + fwdX * 2.0,
                  y: state.y + 1.04,
                  z: state.z + fwdZ * 2.0,
                  length: 4.4,
                  yaw: state.facingYaw + 0.42,
                  pitch: -0.2,
                  roll: -0.44,
                  maxLife: 0.26,
                  colorHex: 0xfb7185,
                });
              }
              forceImmediateWaistSpin = true;
              headYawCompensationRatio = 0.2;
              targetWaistYaw = -0.58 + e * (Math.PI * 2 + 0.58);
              targetWaistLean = 0.34;
              wpX = 1.32;
              wpY = -0.18;
              wpZ = 1.44;
              useLeftGrip = false;
              state.inHitWindow = true;
              slashProgress = e;
            } else {
              const over = curve.followHoldOvershoot;
              const e = curve.returnE;
              forceImmediateWaistSpin = true;
              headYawCompensationRatio = 0.2;
              targetWaistYaw = THREE.MathUtils.lerp(Math.PI * 2 + over * 0.9, Math.PI * 2, e);
              targetWaistLean = THREE.MathUtils.lerp(0.34, 0, e);
              wpX = THREE.MathUtils.lerp(1.32, idleWpX, e);
              wpY = THREE.MathUtils.lerp(-0.18, idleWpY, e);
              wpZ = THREE.MathUtils.lerp(1.44, idleWpZ, e);
              useLeftGrip = e > 0.4;
              state.inHitWindow = t < 0.7;
              slashProgress = Math.min(1.06, 1 + over);
            }
          }
        } else {
          // 黑暗符文大劍 L1 ~ L4
          if (step === 1 || step === 3) {
            if (curve.phase === 'windup') {
              const e = curve.windupE;
              wpX = THREE.MathUtils.lerp(idleWpX, 0.16, e);
              wpY = THREE.MathUtils.lerp(idleWpY, -0.35, e);
              wpZ = THREE.MathUtils.lerp(idleWpZ, 1.42, e);
              targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, -0.44, e);
              targetWaistYaw = THREE.MathUtils.lerp(0, -0.46, e);
              targetWaistLean = THREE.MathUtils.lerp(0, -0.12, e);
              useLeftGrip = true;
            } else if (curve.phase === 'snap') {
              const e = curve.snapE;
              if (prevT < 0.25) {
                triggerSlashReleaseLunge();
                triggerSnapSlashEffects(0x38bdf8, step === 3, false);
                state.earPitchVel -= 5.2;
              }
              wpX = 0.18;
              wpY = THREE.MathUtils.lerp(-0.35, 2.72, e);
              wpZ = THREE.MathUtils.lerp(1.42, 1.32, e);
              targetPivotPosX = THREE.MathUtils.lerp(-0.44, weaponPivotBasePos.x, e);
              targetWaistYaw =
                step === 3
                  ? -0.46 + e * (Math.PI * 2 + 0.46)
                  : THREE.MathUtils.lerp(-0.46, 0.56, e);
              if (step === 3) forceImmediateWaistSpin = true;
              targetWaistLean = THREE.MathUtils.lerp(-0.12, 0.3, e);
              useLeftGrip = false;
              state.inHitWindow = true;
              slashProgress = e;
            } else {
              const over = curve.followHoldOvershoot;
              const e = curve.returnE;
              wpX = THREE.MathUtils.lerp(0.18, idleWpX, e);
              wpY = THREE.MathUtils.lerp(2.72 + over * 1.4, idleWpY, e);
              wpZ = THREE.MathUtils.lerp(1.32, idleWpZ, e);
              if (step === 3) {
                forceImmediateWaistSpin = true;
                targetWaistYaw = THREE.MathUtils.lerp(Math.PI * 2 + over * 0.85, Math.PI * 2, e);
              } else {
                targetWaistYaw = THREE.MathUtils.lerp(0.56 + over * 0.65, 0, e);
              }
              targetWaistLean = THREE.MathUtils.lerp(0.3, 0, e);
              useLeftGrip = e > 0.35;
              state.inHitWindow = t < 0.58;
              slashProgress = Math.min(1.06, 1 + over);
            }
          } else if (step === 2) {
            if (curve.phase === 'windup') {
              const e = curve.windupE;
              wpX = THREE.MathUtils.lerp(idleWpX, 0.32, e);
              wpY = THREE.MathUtils.lerp(idleWpY, 2.65, e);
              wpZ = THREE.MathUtils.lerp(idleWpZ, 1.26, e);
              targetWaistYaw = THREE.MathUtils.lerp(0, 0.55, e);
              targetWaistLean = THREE.MathUtils.lerp(0, 0.1, e);
              useLeftGrip = false;
            } else if (curve.phase === 'snap') {
              const e = curve.snapE;
              if (prevT < 0.25) {
                triggerSlashReleaseLunge();
                triggerSnapSlashEffects(0x38bdf8, false, false);
                state.earPitchVel -= 4.8;
              }
              wpX = THREE.MathUtils.lerp(0.32, -0.22, e);
              wpY = THREE.MathUtils.lerp(2.65, -0.32, e);
              wpZ = THREE.MathUtils.lerp(1.26, 1.18, e);
              targetWaistYaw = THREE.MathUtils.lerp(0.55, -0.5, e);
              targetWaistLean = THREE.MathUtils.lerp(0.1, 0.26, e);
              useLeftGrip = false;
              state.inHitWindow = true;
              slashProgress = e;
            } else {
              const over = curve.followHoldOvershoot;
              const e = curve.returnE;
              wpX = THREE.MathUtils.lerp(-0.22, idleWpX, e);
              wpY = THREE.MathUtils.lerp(-0.32 - over * 1.4, idleWpY, e);
              wpZ = THREE.MathUtils.lerp(1.18, idleWpZ, e);
              targetWaistYaw = THREE.MathUtils.lerp(-0.5 - over * 0.65, 0, e);
              targetWaistLean = THREE.MathUtils.lerp(0.26, 0, e);
              useLeftGrip = e > 0.35;
              state.inHitWindow = t < 0.58;
              slashProgress = Math.min(1.06, 1 + over);
            }
          } else {
            useLeftGrip = true;
            leftHandBlendRate = 34;
            if (curve.phase === 'windup') {
              const e = curve.windupE;
              wpX = THREE.MathUtils.lerp(idleWpX, -0.92, e);
              wpY = THREE.MathUtils.lerp(idleWpY, 0.68, e);
              wpZ = THREE.MathUtils.lerp(idleWpZ, 0.22, e);
              targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.94, e);
              targetWaistLean = THREE.MathUtils.lerp(0, -0.24, e);
            } else if (curve.phase === 'snap') {
              const e = curve.snapE;
              if (prevT < 0.25) {
                state.vy = Math.min(state.vy, -8.5);
                triggerSlashReleaseLunge();
                triggerSnapSlashEffects(0x38bdf8, true, false, 0.025);
                state.earPitchVel -= 9.0;
              }
              targetPivotPosY = THREE.MathUtils.lerp(0.94, weaponPivotBasePos.y, e);
              wpX = THREE.MathUtils.lerp(-0.92, 1.85, e);
              wpY = THREE.MathUtils.lerp(0.68, 0.26, e);
              wpZ = THREE.MathUtils.lerp(0.22, 0.12, e);
              targetWaistLean = THREE.MathUtils.lerp(-0.24, 0.44, e);
              state.inHitWindow = true;
              slashProgress = e;

              if (e > 0.72 && !state.slamImpactDone) {
                state.slamImpactDone = true;
                state.squash = 0.72;
                state.slamRingTimer = 0.26;
                slamRing.position.set(
                  state.x + fwdX * 1.15,
                  resolvedGroundY + 0.12,
                  state.z + fwdZ * 1.15
                );
                slamRing.scale.setScalar(0.5);
                slamRing.visible = true;
              }
            } else {
              if (!state.slamImpactDone) {
                state.slamImpactDone = true;
                state.squash = 0.72;
                state.slamRingTimer = 0.26;
                slamRing.position.set(
                  state.x + fwdX * 1.15,
                  resolvedGroundY + 0.12,
                  state.z + fwdZ * 1.15
                );
                slamRing.scale.setScalar(0.5);
                slamRing.visible = true;
              }
              const over = curve.followHoldOvershoot;
              const e = curve.returnE;
              wpX = THREE.MathUtils.lerp(1.85 + over * 0.45, idleWpX, e);
              wpY = THREE.MathUtils.lerp(0.26, idleWpY, e);
              wpZ = THREE.MathUtils.lerp(0.12, idleWpZ, e);
              targetWaistLean = THREE.MathUtils.lerp(0.44, 0, e);
              state.inHitWindow = t < 0.68;
              slashProgress = Math.min(1.06, 1 + over);
            }
          }
        }
      }

      weaponPivot.position.set(targetPivotPosX, targetPivotPosY, targetPivotPosZ);
      weaponPivot.rotation.set(wpX, wpY, wpZ);
      swordGroup.rotation.set(0, swordTwistY, 0);

      if (state.slashActive) {
        if (state.isDodgeLeapSlash) {
          slashVfx.rotation.y = THREE.MathUtils.lerp(-2.65, -0.25, slashProgress);
          slashVfx.scale.setScalar(0.96 + slashProgress * 0.34);
          if (isTwin) {
            slashVfx2.rotation.y = THREE.MathUtils.lerp(-0.25, -2.65, slashProgress);
            slashVfx2.scale.setScalar(0.84 + slashProgress * 0.28);
          }
        } else if (isTwin) {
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
        playerEffects.spawnProjectile({
          kind: 'twin_wave',
          startPos: _vec3A,
          dirX: Math.sin(aimYaw),
          dirZ: Math.cos(aimYaw),
          damage: 20,
          speed: 21,
          life: 0.42,
          scale: 0.62,
          colorHex: 0x7dd3fc,
          isResonanceWave: true,
        });
        spirits.onResonancePulse(_vec3A, targets, state.hasLockedTarget ? state.lockedTarget : null);
      }

      // 【緋紅・鬼武龍骨】4 件套：奧義施放後 6 秒內，普攻連段同步擊出緋紅月牙劍氣波
      if (state.postUltBladeWaveTimer > 0 && state.inHitWindow && !state.postUltWaveFired) {
        state.postUltWaveFired = true;
        _vec3A.set(state.x + fwdX * 0.95, state.y + 0.92, state.z + fwdZ * 0.95);
        const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
        playerEffects.spawnProjectile({
          kind: 'crescent_wave',
          startPos: _vec3A,
          dirX: Math.sin(aimYaw),
          dirZ: Math.cos(aimYaw),
          damage: 28,
          speed: 24,
          life: 0.48,
          scale: 0.78,
          colorHex: 0xf43f5e,
          poiseDamage: 24,
          isHeavyOrUlt: false,
        });
      }

      // 輸入預讀緩衝可取消點：判定窗口結束無縫銜接下一段連招
      const cancelPoint = state.isDodgeLeapSlash
        ? 0.68
        : isBow || isTwin || isKatana
          ? 0.72
          : 0.75;
      if (state.queuedAction && t >= cancelPoint) {
        const queued = state.queuedAction;
        state.queuedAction = null;
        if (queued === 'heavy') {
          const next = resolveNextHeavyFromState();
          if (next) {
            startHeavyAction(next.kind, next.chainStep);
          }
        } else if (queued === 'light') {
          const maxSteps = getWeaponLightMaxSteps(currentWeapon);
          startLightStep((step % maxSteps) + 1);
        }
      } else if (t >= 1) {
        state.isDodgeLeapSlash = false;
        state.actionMode = 'idle';
        state.inHitWindow = false;
        state.comboResetTimer = 0.55;
        state.waistYaw = 0;
      }
    } else if (state.actionMode === 'heavy') {
      const prevT = state.attackTimer / state.attackDuration;
      let actionDt = dt;
      if (state.snapFreezeTimer > 0) {
        state.snapFreezeTimer = Math.max(0, state.snapFreezeTimer - dt);
        actionDt = dt * 0.14;
      }
      state.attackTimer +=
        actionDt *
        (1 + state.awakeningBonuses.attackSpeedBonus + state.fashionBonuses.attackSpeedBonus);
      const t = Math.min(1, state.attackTimer / state.attackDuration);
      const hk = state.heavyKind;
      const curve = evalSlashCurve(t);
      let slashProgress = 0;

      // -----------------------------------------------------------------
      // ① 黑暗符文大劍重擊連鎖動作
      // -----------------------------------------------------------------
      if (hk.startsWith('gs_')) {
        const isC2Launcher = hk === 'gs_c2' && state.heavyChainStep === 1;
        const isC5Finisher = hk === 'gs_c5' && state.heavyChainStep === 4;
        useLeftGrip = t < 0.25 || t > 0.68;
        if (curve.phase === 'windup') {
          const e = curve.windupE;
          if (isC5Finisher) {
            wpX = THREE.MathUtils.lerp(idleWpX, -0.95, e);
            wpY = THREE.MathUtils.lerp(idleWpY, 0.65, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 0.2, e);
            targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.96, e);
            targetWaistLean = THREE.MathUtils.lerp(0, -0.25, e);
          } else if (isC2Launcher) {
            wpX = THREE.MathUtils.lerp(idleWpX, 0.22, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.52, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.38, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.42, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.22, e);
          } else {
            wpX = THREE.MathUtils.lerp(idleWpX, -0.45, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.38, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.32, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.52, e);
            targetWaistLean = THREE.MathUtils.lerp(0, -0.18, e);
          }
        } else if (curve.phase === 'snap') {
          const e = curve.snapE;
          if (prevT < 0.25) {
            triggerSlashReleaseLunge();
            triggerSnapSlashEffects(0x38bdf8, isC5Finisher || hk === 'gs_c1', hk === 'gs_c4', isC5Finisher ? 0.028 : 0.02);
            state.earPitchVel -= 7.5;

            if (hk === 'gs_c1') {
              if (state.heavyChainStep === 2) {
                emitRadialPulse(
                  state.x + fwdX * 1.1,
                  state.z + fwdZ * 1.1,
                  3.6,
                  72,
                  1.5,
                  (hx, hz) => {
                    spawnSkillBurst(hx, resolvedGroundY + 0.8, hz, 0x38bdf8, 10, 6.2, 0.34);
                  },
                  3,
                  resolvedGroundY,
                  undefined,
                  94,
                  2.0,
                  state.currentIsCrit,
                  false,
                  false,
                  0,
                  1.35
                );
                playerEffects.spawnWeaponSlash({
                  kind: 'impact_ring',
                  x: state.x + fwdX * 1.1,
                  z: state.z + fwdZ * 1.1,
                  colorHex: 0x38bdf8,
                  startScale: 0.5,
                  endScale: 3.9,
                  life: 0.34,
                  y: resolvedGroundY + 0.08,
                });
                soundManager.playBossSlam();
              } else {
                playerEffects.spawnWeaponSlash({
                  kind: 'c1_guard_break',
                  x: state.x + fwdX * 1.15,
                  y: state.y + 0.92,
                  z: state.z + fwdZ * 1.15,
                  groundY: resolvedGroundY,
                  yaw: state.facingYaw,
                  colorHex: 0x38bdf8,
                });
              }
            } else if (isC2Launcher) {
              playerEffects.spawnWeaponSlash({
                kind: 'c2_rising_dragon',
                x: state.x + fwdX * 1.1,
                y: state.y + 0.88,
                z: state.z + fwdZ * 1.1,
                groundY: resolvedGroundY,
                yaw: state.facingYaw,
                colorHex: 0x38bdf8,
              });
            } else if (hk === 'gs_c3' && state.heavyChainStep === 3) {
              // C3-3【月牙破盾震擊】發射青藍貫穿震暈劍氣波與破盾衝擊波
              _vec3A.set(state.x + fwdX * 1.1, state.y + 0.88, state.z + fwdZ * 1.1);
              const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
              playerEffects.spawnProjectile({
                kind: 'crescent_wave',
                startPos: _vec3A,
                dirX: Math.sin(aimYaw),
                dirZ: Math.cos(aimYaw),
                damage: 85,
                scale: 1.15,
                poiseDamage: 88,
                shieldBreakMult: 2.15,
                stunDuration: 1.65,
                isHeavyOrUlt: true,
              });
              playerEffects.spawnWeaponSlash({
                kind: 'c3_whirlwind_break',
                x: state.x + fwdX * 1.0,
                y: state.y + 0.9,
                z: state.z + fwdZ * 1.0,
                groundY: resolvedGroundY,
                colorHex: 0x38bdf8,
                radius: 3.6,
              });
            } else if (hk === 'gs_c4' && state.heavyChainStep === 3) {
              // C4-3【蒼穹橫掃崩擊】360° 範圍衝擊轟飛
              emitRadialPulse(
                state.x,
                state.z,
                4.4,
                62,
                1.85,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                74,
                1.75,
                state.currentIsCrit,
                false,
                false,
                4.2
              );
              playerEffects.spawnWeaponSlash({
                kind: 'c4_radial_blast',
                x: state.x,
                y: state.y + 0.92,
                z: state.z,
                groundY: resolvedGroundY,
                colorHex: 0x38bdf8,
                radius: 4.4,
              });
            } else if (isC5Finisher) {
              // C5-4【日蝕隕星大重劈】全場巨型衝擊波
              state.vy = Math.min(state.vy, -10.5);
              emitRadialPulse(state.x + fwdX * 1.5, state.z + fwdZ * 1.5, 6.2, 110, 1.95, (hx, hz) => {
                spawnSkillBurst(hx, state.y + 1.0, hz, 0x38bdf8, 14, 7.5, 0.4);
              });
              playerEffects.spawnWeaponSlash({
                kind: 'impact_ring',
                x: state.x + fwdX * 1.5,
                z: state.z + fwdZ * 1.5,
                colorHex: 0x38bdf8,
                startScale: 0.7,
                endScale: 6.4,
                life: 0.48,
              });
              playerEffects.spawnWeaponSlash({
                kind: 'impact_ring',
                x: state.x + fwdX * 1.5,
                z: state.z + fwdZ * 1.5,
                colorHex: 0xfbbf24,
                startScale: 0.4,
                endScale: 4.6,
                life: 0.36,
              });
              spawnSkillBurst(state.x + fwdX * 1.5, state.y + 0.5, state.z + fwdZ * 1.5, 0x38bdf8, 28, 9.5, 0.5);
              soundManager.playBossSlam();
            }
          }

          if (isC5Finisher) {
            targetPivotPosY = THREE.MathUtils.lerp(0.96, weaponPivotBasePos.y, e);
            wpX = THREE.MathUtils.lerp(-0.95, 1.95, e);
            wpY = THREE.MathUtils.lerp(0.65, 0.18, e);
            wpZ = THREE.MathUtils.lerp(0.2, 0.1, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.25, 0.48, e);
          } else if (isC2Launcher) {
            wpX = THREE.MathUtils.lerp(0.22, -0.68, e);
            wpY = THREE.MathUtils.lerp(-0.52, 2.75, e);
            wpZ = THREE.MathUtils.lerp(1.38, 0.95, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.42, 0.52, e);
            targetWaistLean = THREE.MathUtils.lerp(0.22, -0.22, e);
          } else {
            wpX = THREE.MathUtils.lerp(-0.45, 0.36, e);
            wpY = THREE.MathUtils.lerp(-0.38, 2.75, e);
            wpZ = THREE.MathUtils.lerp(1.32, 1.15, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.52, 0.68, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.18, 0.32, e);
          }
          state.inHitWindow = true;
          slashProgress = e;
        } else {
          const over = curve.followHoldOvershoot;
          const e = curve.returnE;
          if (isC5Finisher) {
            wpX = THREE.MathUtils.lerp(1.95 + over * 0.45, idleWpX, e);
            wpY = THREE.MathUtils.lerp(0.18, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.1, idleWpZ, e);
            targetWaistLean = THREE.MathUtils.lerp(0.48, 0, e);
          } else if (isC2Launcher) {
            wpX = THREE.MathUtils.lerp(-0.68, idleWpX, e);
            wpY = THREE.MathUtils.lerp(2.75 + over * 1.2, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.95, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.52 + over * 0.5, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.22, 0, e);
          } else {
            wpX = THREE.MathUtils.lerp(0.36, idleWpX, e);
            wpY = THREE.MathUtils.lerp(2.75 + over * 1.4, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.15, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.68 + over * 0.65, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.32, 0, e);
          }
          state.inHitWindow = t < (isC5Finisher ? 0.72 : 0.64);
          slashProgress = Math.min(1.06, 1 + over);
        }
        if (state.slashActive) {
          slashVfx.rotation.y = THREE.MathUtils.lerp(-2.7, -0.3, slashProgress);
          const sScale = isC5Finisher ? 1.55 : hk === 'gs_c4' ? 1.38 : 1.05 + slashProgress * 0.25;
          slashVfx.scale.setScalar(sScale);
        }
      }
      // -----------------------------------------------------------------
      // ② 月光雙刀多段高速自動連斬
      // -----------------------------------------------------------------
      else if (hk.startsWith('tb_')) {
        useLeftGrip = false;
        const hitCount =
          hk === 'tb_c1' || hk === 'tb_c1_finisher'
            ? 2
            : hk === 'tb_c2'
              ? 3
              : hk === 'tb_c3' || hk === 'tb_c2_finisher'
                ? 4
                : hk === 'tb_c4'
                  ? 6
                  : 8;
        const spinEnd = hk === 'tb_c5' ? 0.76 : 0.92;
        const inFlurry = t < spinEnd;

        if (prevT < 0.03 && t >= 0.03) {
          triggerSlashReleaseLunge();
        }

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
          slashVfx.scale.setScalar(
            hk === 'tb_c4' || hk === 'tb_c5' || hk === 'tb_c2_finisher' ? 1.15 : 0.95
          );
          slashVfx2.scale.setScalar(
            hk === 'tb_c4' || hk === 'tb_c5' || hk === 'tb_c2_finisher' ? 1.1 : 0.95
          );

          const interval = spinEnd / hitCount;
          while (state.stepBurstIndex < hitCount && t >= state.stepBurstIndex * interval + 0.03) {
            state.stepBurstIndex += 1;
            const hitIdx = state.stepBurstIndex;
            const isFinale = hitIdx === hitCount;
            triggerSlashReleaseLunge(state.pendingLungeSpeed * 0.45, false);
            if (hitIdx === 1 || isFinale) {
              state.snapFreezeTimer = Math.max(state.snapFreezeTimer, isFinale ? 0.016 : 0.008);
            }

            if (hk === 'tb_c1') {
              emitRadialPulse(
                state.x + fwdX * 0.65,
                state.z + fwdZ * 0.65,
                2.55,
                isFinale ? 34 : 24,
                isFinale ? 1.25 : 0.45,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                isFinale ? 66 : 38,
                1.85
              );
              if (isFinale) {
                playerEffects.spawnWeaponSlash({
                  kind: 'c1_guard_break',
                  x: state.x + fwdX * 0.95,
                  y: state.y + 0.88,
                  z: state.z + fwdZ * 0.95,
                  groundY: resolvedGroundY,
                  yaw: state.facingYaw,
                  colorHex: 0x2dd4bf,
                });
              }
            } else if (hk === 'tb_c1_finisher') {
              emitRadialPulse(
                state.x + fwdX * 0.75,
                state.z + fwdZ * 0.75,
                2.95,
                isFinale ? 40 : 28,
                isFinale ? 1.4 : 0.6,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                isFinale ? 68 : 42,
                1.9
              );
              if (isFinale) {
                _vec3A.set(state.x + fwdX * 0.85, state.y + 0.9, state.z + fwdZ * 0.85);
                const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
                for (let s = -1; s <= 1; s += 2) {
                  const wYaw = aimYaw + s * 0.22;
                  playerEffects.spawnProjectile({
                    kind: 'twin_wave',
                    startPos: _vec3A,
                    dirX: Math.sin(wYaw),
                    dirZ: Math.cos(wYaw),
                    damage: 34,
                    speed: 22,
                    life: 0.44,
                    scale: 0.74,
                    colorHex: 0x2dd4bf,
                    poiseDamage: 46,
                    shieldBreakMult: 1.9,
                    isHeavyOrUlt: true,
                  });
                }
                playerEffects.spawnWeaponSlash({
                  kind: 'katana_flash',
                  x: state.x + fwdX * 1.4,
                  y: state.y + 0.94,
                  z: state.z + fwdZ * 1.4,
                  length: 4.4,
                  yaw: aimYaw + 0.35,
                  pitch: 0.28,
                  roll: 0.45,
                  maxLife: 0.26,
                  colorHex: 0x2dd4bf,
                });
                playerEffects.spawnWeaponSlash({
                  kind: 'katana_flash',
                  x: state.x + fwdX * 1.4,
                  y: state.y + 0.94,
                  z: state.z + fwdZ * 1.4,
                  length: 4.4,
                  yaw: aimYaw - 0.35,
                  pitch: -0.28,
                  roll: -0.45,
                  maxLife: 0.26,
                  colorHex: 0x5eead4,
                });
              }
            } else if (hk === 'tb_c2') {
              emitRadialPulse(
                state.x + fwdX * 0.55,
                state.z + fwdZ * 0.55,
                2.6,
                isFinale ? 30 : 20,
                0.55,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                isFinale ? 44 : 24,
                undefined,
                false,
                false,
                false,
                isFinale ? 9.2 : 5.5
              );
              if (isFinale) {
                playerEffects.spawnWeaponSlash({
                  kind: 'c2_rising_dragon',
                  x: state.x + fwdX * 0.9,
                  y: state.y + 0.88,
                  z: state.z + fwdZ * 0.9,
                  groundY: resolvedGroundY,
                  yaw: state.facingYaw,
                  colorHex: 0x2dd4bf,
                });
              }
            } else if (hk === 'tb_c2_finisher') {
              if (hitIdx === 1) {
                playerEffects.spawnWeaponSlash({
                  kind: 'afterimage',
                  x: state.x,
                  y: state.y,
                  z: state.z,
                  yaw: state.facingYaw,
                  colorHex: 0x2dd4bf,
                });
              }
              emitRadialPulse(
                state.x,
                state.z,
                isFinale ? 3.4 : 2.7,
                isFinale ? 42 : 24,
                isFinale ? 1.5 : 0.55,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                isFinale ? 74 : 32,
                1.75,
                false,
                false,
                false,
                isFinale ? 5.2 : 3.2
              );
              if (isFinale) {
                playerEffects.spawnWeaponSlash({
                  kind: 'c2_rising_dragon',
                  x: state.x + fwdX * 0.8,
                  y: state.y + 0.9,
                  z: state.z + fwdZ * 0.8,
                  groundY: resolvedGroundY,
                  yaw: state.facingYaw,
                  colorHex: 0x2dd4bf,
                });
                playerEffects.spawnWeaponSlash({
                  kind: 'impact_ring',
                  x: state.x,
                  z: state.z,
                  colorHex: 0x2dd4bf,
                  startScale: 0.5,
                  endScale: 3.6,
                  life: 0.28,
                  y: resolvedGroundY + 0.08,
                });
              }
            } else if (hk === 'tb_c3') {
              emitRadialPulse(
                state.x,
                state.z,
                isFinale ? 3.15 : 2.6,
                isFinale ? 42 : 22,
                isFinale ? 1.25 : 0.45,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                isFinale ? 78 : 32,
                isFinale ? 2.15 : 1.25,
                false,
                false,
                false,
                0,
                isFinale ? 1.65 : 0
              );
              if (isFinale) {
                playerEffects.spawnWeaponSlash({
                  kind: 'c3_whirlwind_break',
                  x: state.x,
                  y: state.y + 0.9,
                  z: state.z,
                  groundY: resolvedGroundY,
                  colorHex: 0x2dd4bf,
                  radius: 3.2,
                });
              }
              if (hitIdx === 2 || isFinale) {
                _vec3A.set(state.x + fwdX * 0.9, state.y + 0.88, state.z + fwdZ * 0.9);
                const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
                playerEffects.spawnProjectile({
                  kind: 'twin_wave',
                  startPos: _vec3A,
                  dirX: Math.sin(aimYaw),
                  dirZ: Math.cos(aimYaw),
                  damage: isFinale ? 38 : 30,
                  speed: 20,
                  life: 0.42,
                  scale: isFinale ? 0.78 : 0.66,
                  poiseDamage: isFinale ? 56 : 26,
                  shieldBreakMult: isFinale ? 1.9 : undefined,
                  stunDuration: isFinale ? 1.4 : undefined,
                  isHeavyOrUlt: true,
                });
              }
            } else if (hk === 'tb_c4') {
              emitRadialPulse(
                state.x,
                state.z,
                isFinale ? 3.9 : 2.85,
                isFinale ? 54 : 22,
                isFinale ? 1.85 : 0.45,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                isFinale ? 72 : 26,
                isFinale ? 1.7 : 1.1,
                false,
                false,
                false,
                isFinale ? 4.6 : 0
              );
              if (isFinale) {
                playerEffects.spawnWeaponSlash({
                  kind: 'c4_radial_blast',
                  x: state.x,
                  y: state.y + 0.92,
                  z: state.z,
                  groundY: resolvedGroundY,
                  colorHex: 0x2dd4bf,
                  radius: 3.9,
                });
              }
            } else {
              emitRadialPulse(
                state.x,
                state.z,
                isFinale ? 3.8 : 2.8,
                isFinale ? 46 : 24,
                isFinale ? 1.7 : 0.55,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                isFinale ? 80 : 28,
                isFinale ? 1.8 : 1.2
              );
            }

            spawnSkillBurst(state.x, state.y + 0.85, state.z, 0x2dd4bf, isFinale ? 14 : 7, 5.4, 0.26);
            soundManager.playTwinSlash((hitIdx % 3) + 1);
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
            emitRadialPulse(
              state.x,
              state.z,
              4.4,
              46 + orbBonus * 10,
              2.25,
              undefined,
              3,
              resolvedGroundY,
              undefined,
              76,
              1.95
            );
            playerEffects.spawnWeaponSlash({
              kind: 'c1_guard_break',
              x: state.x + fwdX * 0.75,
              y: state.y + 0.92,
              z: state.z + fwdZ * 0.75,
              groundY: resolvedGroundY,
              yaw: state.facingYaw,
              colorHex: 0xa855f7,
            });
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
              playerEffects.spawnProjectile({
                kind: 'magic_orb',
                startPos: _vec3A,
                dirX: Math.sin(yaw),
                dirZ: Math.cos(yaw),
                damage: 28,
                knockup: 7.4,
              });
            }
            playerEffects.spawnWeaponSlash({
              kind: 'c2_rising_dragon',
              x: state.x + fwdX * 1.1,
              y: state.y + 0.92,
              z: state.z + fwdZ * 1.1,
              groundY: resolvedGroundY,
              yaw: baseAimYaw,
              colorHex: 0xa855f7,
            });
            playerEffects.spawnWeaponSlash({
              kind: 'arcane_sigil',
              x: state.x,
              y: state.y + 0.9,
              z: state.z,
              groundY: resolvedGroundY,
              colorHex: 0xa855f7,
              radius: 2.2,
            });
          } else if (hk === 'ms_c3') {
            const pt = findNearestForwardPoint(4.8, targets);
            playerEffects.spawnZoneEffect({
              kind: 'starfall',
              x: pt.x,
              z: pt.z,
              groundY: resolvedGroundY,
              bonusDamage: orbBonus * 6,
            });
            playerEffects.spawnWeaponSlash({
              kind: 'c3_whirlwind_break',
              x: pt.x,
              y: resolvedGroundY + 0.9,
              z: pt.z,
              groundY: resolvedGroundY,
              colorHex: 0xa855f7,
              radius: 3.4,
            });
            playerEffects.spawnWeaponSlash({
              kind: 'arcane_sigil',
              x: pt.x,
              y: resolvedGroundY + 0.9,
              z: pt.z,
              groundY: resolvedGroundY,
              colorHex: 0xc084fc,
              radius: 3.4,
            });
          } else if (hk === 'ms_c4') {
            emitRadialPulse(
              state.x,
              state.z,
              4.1,
              34 + orbBonus * 6,
              1.75,
              undefined,
              3,
              resolvedGroundY,
              undefined,
              62,
              1.65,
              false,
              false,
              false,
              3.8
            );
            playerEffects.spawnWeaponSlash({
              kind: 'c4_radial_blast',
              x: state.x,
              y: state.y + 0.94,
              z: state.z,
              groundY: resolvedGroundY,
              colorHex: 0xa855f7,
              radius: 4.1,
            });
            const initialBeamDur = state.heavyHeld ? 1.5 : 0.5;
            state.beamZoneRef = playerEffects.spawnBeamZone(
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
            playerEffects.spawnZoneEffect({
              kind: 'black_hole',
              x: pt.x,
              z: pt.z,
              groundY: resolvedGroundY,
              bonusDamage: orbBonus * 15,
            });
          }
        }
      }
      // -----------------------------------------------------------------
      // ④ 血月巨鐮重擊、血鎖鉤鐮、幽影瞬步處決與血月降臨
      // -----------------------------------------------------------------
      else if (hk.startsWith('bs_')) {
        if (hk === 'bs_c1') {
          useLeftGrip = true;
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            wpX = THREE.MathUtils.lerp(idleWpX, -0.35, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.45, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.35, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.46, e);
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0xf43f5e, true, false, 0.018);
              playerEffects.spawnWeaponSlash({
                kind: 'c1_guard_break',
                x: state.x + fwdX * 1.4,
                y: state.y + 0.92,
                z: state.z + fwdZ * 1.4,
                groundY: resolvedGroundY,
                yaw: state.facingYaw,
                colorHex: 0xf43f5e,
              });
              playerEffects.spawnWeaponSlash({
                kind: 'vortex_pull',
                x: state.x + fwdX * 1.35,
                y: state.y + 0.9,
                z: state.z + fwdZ * 1.35,
                groundY: resolvedGroundY,
                colorHex: 0xf43f5e,
                radius: 4.2,
              });
              playerEffects.spawnWeaponSlash({
                kind: 'impact_ring',
                x: state.x + fwdX * 3.2,
                z: state.z + fwdZ * 3.2,
                colorHex: 0xf43f5e,
                startScale: 2.2,
                endScale: 0.5,
                life: 0.28,
              });
            }
            wpX = THREE.MathUtils.lerp(-0.35, 0.3, e);
            wpY = THREE.MathUtils.lerp(-0.45, 1.65, e);
            wpZ = THREE.MathUtils.lerp(1.35, 1.2, e);
            targetWaistYaw = THREE.MathUtils.lerp(-0.46, 0.52, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.24, e);
            state.inHitWindow = true;
            slashProgress = e;
          } else {
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            wpX = THREE.MathUtils.lerp(0.3, idleWpX, e);
            wpY = THREE.MathUtils.lerp(1.65 + over * 1.2, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.2, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(0.52 + over * 0.55, 0, e);
            targetWaistLean = THREE.MathUtils.lerp(0.24, 0, e);
            state.inHitWindow = t < 0.7;
            slashProgress = Math.min(1.06, 1 + over);
          }
          if (state.slashActive) {
            slashVfx.scale.setScalar(1.45);
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.5, -0.5, slashProgress);
          }
        } else if (hk === 'bs_alt_cross') {
          useLeftGrip = true;
          if (t < 0.3) {
            // 化作紅霧向前瞬移穿過敵人背後
            const dashSpd = 20.5;
            state.x += fwdX * dashSpd * dt;
            state.z += fwdZ * dashSpd * dt;
            bodyPivot.visible = Math.sin(elapsed * 45) > 0;
            if (Math.random() < 0.75) {
              spawnSkillBurst(state.x, state.y + 0.9, state.z, 0xf43f5e, 3, 3.8, 0.24);
            }
          } else {
            bodyPivot.visible = true;
            if (prevT < 0.3) {
              triggerSnapSlashEffects(0xf43f5e, true, true, 0.024);
              slashVfx.scale.setScalar(1.65);
              slashVfx2.scale.setScalar(1.65);
              playerEffects.spawnWeaponSlash({
                kind: 'impact_ring',
                x: state.x,
                z: state.z,
                colorHex: 0xf43f5e,
                startScale: 0.7,
                endScale: 4.3,
                life: 0.34,
              });
              spawnSkillBurst(state.x, state.y + 0.95, state.z, 0xfda4af, 22, 8.0, 0.4);
              soundManager.playSlash(3);
            }
            forceImmediateWaistSpin = true;
            const snapK = t < 0.5 ? easeOutQuart((t - 0.3) / 0.2) : 1;
            const followE = t >= 0.5 ? easeInOutQuad((t - 0.5) / 0.5) : 0;
            targetWaistYaw = THREE.MathUtils.lerp(Math.PI, Math.PI * 2, snapK);
            wpX = THREE.MathUtils.lerp(0.32, idleWpX, followE);
            wpY = THREE.MathUtils.lerp(2.4, idleWpY, followE);
            wpZ = THREE.MathUtils.lerp(1.25, idleWpZ, followE);
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.7, -0.3, snapK);
            slashVfx2.rotation.y = THREE.MathUtils.lerp(-0.3, -2.7, snapK);
            state.inHitWindow = t < 0.76;
          }
        } else {
          // bs_c2 (昇龍上撩), bs_c3 (狂風連斬震暈), bs_c4 (360° 嗜血轟飛), bs_c5 (血月降臨)
          useLeftGrip = true;
          forceImmediateWaistSpin = true;
          headYawCompensationRatio = 0.18;
          const activeAt = hk === 'bs_c5' ? 0.38 : 0.22;
          if (t < activeAt) {
            const e = easeOutQuad(t / activeAt);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.55, e);
            targetWaistLean = THREE.MathUtils.lerp(0, hk === 'bs_c5' ? -0.22 : 0.14, e);
            wpX = THREE.MathUtils.lerp(idleWpX, 1.48, e);
            wpY = THREE.MathUtils.lerp(idleWpY, hk === 'bs_c5' ? 0.65 : -0.35, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.38, e);
          } else {
            if (prevT < activeAt) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0xf43f5e, hk === 'bs_c5' || hk === 'bs_c4' || hk === 'bs_c3', true, hk === 'bs_c5' ? 0.024 : 0.018);
              if (hk === 'bs_c5') {
                state.vy = Math.min(state.vy, -11.5);
                soundManager.playBossSlam();
              }
              const rScale = hk === 'bs_c5' ? 2.1 : hk === 'bs_c4' ? 1.9 : 1.75;
              slashVfx.scale.setScalar(rScale);
              slashVfx2.scale.setScalar(rScale * 0.88);
              if (hk === 'bs_c2') {
                playerEffects.spawnWeaponSlash({
                  kind: 'c2_rising_dragon',
                  x: state.x + fwdX * 1.15,
                  y: state.y + 0.9,
                  z: state.z + fwdZ * 1.15,
                  groundY: resolvedGroundY,
                  yaw: state.facingYaw,
                  colorHex: 0xf43f5e,
                });
              } else if (hk === 'bs_c3') {
                // C3 前段狂風連斬預擊（向心收攏）
                emitRadialPulse(
                  state.x,
                  state.z,
                  4.3,
                  28,
                  -0.65,
                  (hx, hz) => healRabbit(6, hx, hz),
                  3,
                  resolvedGroundY,
                  undefined,
                  34,
                  1.3
                );
              } else if (hk === 'bs_c4') {
                playerEffects.spawnWeaponSlash({
                  kind: 'c4_radial_blast',
                  x: state.x,
                  y: state.y + 0.92,
                  z: state.z,
                  groundY: resolvedGroundY,
                  colorHex: 0xf43f5e,
                  radius: 4.9,
                });
              } else {
                playerEffects.spawnWeaponSlash({
                  kind: 'impact_ring',
                  x: state.x,
                  z: state.z,
                  colorHex: 0xf43f5e,
                  startScale: 0.85,
                  endScale: 5.2,
                  life: 0.38,
                });
              }
              spawnSkillBurst(state.x, state.y + 0.85, state.z, 0xf43f5e, 24, 8.5, 0.44);
            }
            if (hk === 'bs_c3' && !state.stepEventFired && t >= 0.46) {
              state.stepEventFired = true;
              emitRadialPulse(
                state.x,
                state.z,
                4.45,
                42,
                1.35,
                (hx, hz) => healRabbit(8, hx, hz),
                3,
                resolvedGroundY,
                undefined,
                78,
                2.1,
                state.currentIsCrit,
                false,
                false,
                0,
                1.6
              );
              playerEffects.spawnWeaponSlash({
                kind: 'c3_whirlwind_break',
                x: state.x,
                y: state.y + 0.92,
                z: state.z,
                groundY: resolvedGroundY,
                colorHex: 0xf43f5e,
                radius: 4.45,
              });
              soundManager.playSlash(3);
            }
            const snapWindow = 0.24;
            const spinK =
              t < activeAt + snapWindow
                ? easeOutQuart((t - activeAt) / snapWindow)
                : 1;
            const returnK =
              t >= activeAt + snapWindow
                ? easeInOutQuad((t - activeAt - snapWindow) / (1 - activeAt - snapWindow))
                : 0;
            targetWaistYaw = -0.55 + spinK * (Math.PI * 2 + 0.55);
            targetWaistLean = THREE.MathUtils.lerp(hk === 'bs_c5' ? 0.38 : 0.26, 0, returnK);
            wpX = THREE.MathUtils.lerp(1.48, idleWpX, returnK);
            wpY = THREE.MathUtils.lerp(-0.35, idleWpY, returnK);
            wpZ = THREE.MathUtils.lerp(1.38, idleWpZ, returnK);
            if (state.slashActive) {
              slashVfx.rotation.y = -spinK * Math.PI * 2.2;
              slashVfx2.rotation.y = -spinK * Math.PI * 2.2 + Math.PI;
            }
            state.inHitWindow = t <= 0.78;
          }
        }
      }
      // -----------------------------------------------------------------
      // ⑤ 緋紅太刀：納刀居合與次元切裂重擊動作 (C1 ~ C5)
      // -----------------------------------------------------------------
      else if (hk.startsWith('kt_')) {
        if (hk === 'kt_c1' || hk === 'kt_c2' || hk === 'kt_c1_flash') {
          const isFlash2 = hk === 'kt_c1_flash';
          if (curve.phase === 'windup') {
            // 壓低身形左手護鞘納刀蓄勢 (0 ~ 25%)
            const e = curve.windupE;
            useLeftGrip = false;
            freeLeftTargetX = 0.28;
            freeLeftTargetY = 0.32;
            freeLeftTargetZ = 0.04;
            targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, 0.22, e);
            targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.34, e);
            targetPivotPosZ = THREE.MathUtils.lerp(weaponPivotBasePos.z, 0.06, e);
            wpX = THREE.MathUtils.lerp(idleWpX, isFlash2 ? 0.28 : -0.4, e);
            wpY = THREE.MathUtils.lerp(idleWpY, isFlash2 ? 2.55 : -0.65, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, isFlash2 ? 1.2 : 1.42, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, isFlash2 ? 0.58 : -0.58, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.28, e);
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0xe11d48, hk === 'kt_c1' || isFlash2, isFlash2, 0.02);
              slashVfx.scale.setScalar(isFlash2 ? 1.45 : 1.28);
              soundManager.playKatanaSlash(hk === 'kt_c1' || isFlash2 ? 3 : 2);
              if (hk === 'kt_c1') {
                playerEffects.spawnWeaponSlash({
                  kind: 'c1_guard_break',
                  x: state.x + fwdX * 1.25,
                  y: state.y + 0.92,
                  z: state.z + fwdZ * 1.25,
                  groundY: resolvedGroundY,
                  yaw: state.facingYaw,
                  colorHex: 0xe11d48,
                });
                playerEffects.spawnWeaponSlash({
                  kind: 'katana_flash',
                  x: state.x + fwdX * 1.8,
                  y: state.y + 0.92,
                  z: state.z + fwdZ * 1.8,
                  length: 4.6,
                  yaw: state.facingYaw,
                  pitch: 0.08,
                  roll: 0.28,
                  maxLife: 0.28,
                  colorHex: 0xe11d48,
                });
              } else if (isFlash2) {
                playerEffects.spawnWeaponSlash({
                  kind: 'c1_guard_break',
                  x: state.x + fwdX * 1.35,
                  y: state.y + 0.92,
                  z: state.z + fwdZ * 1.35,
                  groundY: resolvedGroundY,
                  yaw: state.facingYaw,
                  colorHex: 0xfb7185,
                });
                playerEffects.spawnWeaponSlash({
                  kind: 'katana_flash',
                  x: state.x + fwdX * 1.8,
                  y: state.y + 0.98,
                  z: state.z + fwdZ * 1.8,
                  length: 5.4,
                  yaw: state.facingYaw - 0.12,
                  pitch: -0.22,
                  roll: -0.38,
                  maxLife: 0.32,
                  colorHex: 0xe11d48,
                });
                _vec3A.set(state.x + fwdX * 1.05, state.y + 0.92, state.z + fwdZ * 1.05);
                const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
                playerEffects.spawnProjectile({
                  kind: 'crescent_wave',
                  startPos: _vec3A,
                  dirX: Math.sin(aimYaw),
                  dirZ: Math.cos(aimYaw),
                  damage: state.currentDamage,
                  speed: 27,
                  life: 0.56,
                  scale: 1.05,
                  colorHex: 0xe11d48,
                  poiseDamage: state.currentPoiseDamage,
                  shieldBreakMult: state.currentShieldBreakMult,
                  stunDuration: 1.1,
                  isHeavyOrUlt: true,
                });
              } else {
                playerEffects.spawnWeaponSlash({
                  kind: 'c2_rising_dragon',
                  x: state.x + fwdX * 1.1,
                  y: state.y + 0.9,
                  z: state.z + fwdZ * 1.1,
                  groundY: resolvedGroundY,
                  yaw: state.facingYaw,
                  colorHex: 0xe11d48,
                });
                _vec3A.set(state.x + fwdX * 1.05, state.y + 0.9, state.z + fwdZ * 1.05);
                const aimYaw = getAimYawFrom(_vec3A.x, _vec3A.z, state.facingYaw);
                playerEffects.spawnProjectile({
                  kind: 'crescent_wave',
                  startPos: _vec3A,
                  dirX: Math.sin(aimYaw),
                  dirZ: Math.cos(aimYaw),
                  damage: state.currentDamage,
                  speed: 25,
                  life: 0.62,
                  scale: 0.98,
                  colorHex: 0xe11d48,
                  poiseDamage: state.currentPoiseDamage,
                  shieldBreakMult: state.currentShieldBreakMult,
                  knockup: state.currentKnockup,
                  isHeavyOrUlt: true,
                });
              }
            }
            useLeftGrip = false;
            targetPivotPosX = THREE.MathUtils.lerp(0.22, -0.38, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.34, 0.66, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.06, 0.44, e);
            wpX = isFlash2
              ? THREE.MathUtils.lerp(0.28, -0.42, e)
              : THREE.MathUtils.lerp(-0.4, 0.28, e);
            wpY = isFlash2
              ? THREE.MathUtils.lerp(2.55, -0.45, e)
              : THREE.MathUtils.lerp(-0.65, 2.7, e);
            wpZ = isFlash2
              ? THREE.MathUtils.lerp(1.2, 1.38, e)
              : THREE.MathUtils.lerp(1.42, 1.2, e);
            targetWaistYaw = isFlash2
              ? THREE.MathUtils.lerp(0.58, -0.68, e)
              : THREE.MathUtils.lerp(-0.58, 0.68, e);
            targetWaistLean = 0.26;
            slashVfx.rotation.y = isFlash2
              ? THREE.MathUtils.lerp(-0.25, -2.75, e)
              : THREE.MathUtils.lerp(-2.75, -0.25, e);
            state.inHitWindow = true;
          } else {
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            targetPivotPosX = THREE.MathUtils.lerp(-0.38, weaponPivotBasePos.x, e);
            targetPivotPosY = THREE.MathUtils.lerp(0.66, weaponPivotBasePos.y, e);
            targetPivotPosZ = THREE.MathUtils.lerp(0.44, weaponPivotBasePos.z, e);
            wpX = THREE.MathUtils.lerp(isFlash2 ? -0.42 : 0.28, idleWpX, e);
            wpY = THREE.MathUtils.lerp((isFlash2 ? -0.45 - over * 1.4 : 2.7 + over * 1.4), idleWpY, e);
            wpZ = THREE.MathUtils.lerp(isFlash2 ? 1.38 : 1.2, idleWpZ, e);
            targetWaistYaw = THREE.MathUtils.lerp(
              isFlash2 ? -0.68 - over * 0.65 : 0.68 + over * 0.65,
              0,
              e
            );
            targetWaistLean = THREE.MathUtils.lerp(0.26, 0, e);
            slashVfx.rotation.y = THREE.MathUtils.lerp(-0.25, -0.1, over * 10);
            useLeftGrip = e > 0.4;
            state.inHitWindow = t < 0.62;
          }
        } else if (hk === 'kt_c3') {
          useLeftGrip = true;
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            wpX = THREE.MathUtils.lerp(idleWpX, -0.82, e);
            wpY = THREE.MathUtils.lerp(idleWpY, 0.25, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 0.38, e);
            targetWaistLean = THREE.MathUtils.lerp(0, -0.24, e);
          } else if (curve.phase === 'snap') {
            const e = curve.snapE;
            if (prevT < 0.25) {
              triggerSlashReleaseLunge();
              triggerSnapSlashEffects(0xe11d48, true, false, 0.024);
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
                state.currentIsCrit,
                false,
                false,
                0,
                state.currentStunDuration
              );
              playerEffects.spawnWeaponSlash({
                kind: 'c3_whirlwind_break',
                x: state.x + fwdX * 1.4,
                y: state.y + 0.95,
                z: state.z + fwdZ * 1.4,
                groundY: resolvedGroundY,
                colorHex: 0xe11d48,
                radius: 3.85,
              });
              playerEffects.spawnWeaponSlash({
                kind: 'katana_flash',
                x: state.x + fwdX * 1.5,
                y: state.y + 1.0,
                z: state.z + fwdZ * 1.5,
                length: 5.4,
                yaw: state.facingYaw,
                pitch: Math.PI * 0.42,
                roll: 0,
                maxLife: 0.3,
                colorHex: 0xe11d48,
              });
            }
            wpX = THREE.MathUtils.lerp(-0.82, 1.82, e);
            wpY = THREE.MathUtils.lerp(0.25, 0.14, e);
            wpZ = THREE.MathUtils.lerp(0.38, 0.18, e);
            targetWaistLean = THREE.MathUtils.lerp(-0.24, 0.44, e);
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.6, -0.4, e);
            state.inHitWindow = true;
          } else {
            const over = curve.followHoldOvershoot;
            const e = curve.returnE;
            wpX = THREE.MathUtils.lerp(1.82 + over * 0.45, idleWpX, e);
            wpY = THREE.MathUtils.lerp(0.14, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(0.18, idleWpZ, e);
            targetWaistLean = THREE.MathUtils.lerp(0.44, 0, e);
            state.inHitWindow = t < 0.62;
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
            slashVfx.scale.setScalar(1.25);
            slashVfx2.scale.setScalar(1.15);
            const pulseTimes = [0.1, 0.34, 0.6];
            while (state.stepBurstIndex < pulseTimes.length && t >= pulseTimes[state.stepBurstIndex]) {
              const idx = state.stepBurstIndex;
              state.stepBurstIndex += 1;
              const isFinale = idx === pulseTimes.length - 1;
              triggerSlashReleaseLunge(state.pendingLungeSpeed, false);
              state.snapFreezeTimer = Math.max(state.snapFreezeTimer, isFinale ? 0.018 : 0.01);
              emitRadialPulse(
                state.x,
                state.z,
                isFinale ? 4.15 : 3.2,
                state.currentDamage,
                isFinale ? 1.75 : 0.65,
                undefined,
                3,
                resolvedGroundY,
                undefined,
                isFinale ? 74 : 42,
                state.currentShieldBreakMult,
                state.currentIsCrit,
                false,
                false,
                isFinale ? 4.2 : 0
              );
              if (isFinale) {
                playerEffects.spawnWeaponSlash({
                  kind: 'c4_radial_blast',
                  x: state.x,
                  y: state.y + 0.94,
                  z: state.z,
                  groundY: resolvedGroundY,
                  colorHex: 0xe11d48,
                  radius: 4.15,
                });
              }
              playerEffects.spawnWeaponSlash({
                kind: 'katana_flash',
                x: state.x + fwdX * 1.4,
                y: state.y + 0.95,
                z: state.z + fwdZ * 1.4,
                length: isFinale ? 5.6 : 4.8,
                yaw: state.facingYaw + (idx - 1) * 0.55,
                pitch: (idx % 2 === 0 ? 1 : -1) * 0.35,
                roll: 0.42,
                maxLife: 0.28,
                colorHex: 0xe11d48,
              });
              soundManager.playKatanaSlash(idx + 1);
            }
            state.inHitWindow = true;
          } else {
            targetWaistYaw = 0;
          }
        } else {
          // kt_c5: 緋月次元切裂（0~25% 納刀蓄勢 -> 25~55% 極速穿身居合閃 -> 55~100% 殘心收勢）
          useLeftGrip = false;
          if (curve.phase === 'windup') {
            const e = curve.windupE;
            freeLeftTargetX = 0.28;
            freeLeftTargetY = 0.32;
            freeLeftTargetZ = 0.04;
            targetPivotPosX = THREE.MathUtils.lerp(weaponPivotBasePos.x, 0.24, e);
            targetPivotPosY = THREE.MathUtils.lerp(weaponPivotBasePos.y, 0.34, e);
            wpX = THREE.MathUtils.lerp(idleWpX, -0.45, e);
            wpY = THREE.MathUtils.lerp(idleWpY, -0.68, e);
            wpZ = THREE.MathUtils.lerp(idleWpZ, 1.44, e);
            targetWaistYaw = THREE.MathUtils.lerp(0, -0.62, e);
            targetWaistLean = THREE.MathUtils.lerp(0, 0.3, e);
          } else if (t < 0.55) {
            const dashSpd = 21.0;
            state.x += fwdX * dashSpd * dt;
            state.z += fwdZ * dashSpd * dt;
            if (prevT < 0.25) {
              triggerSnapSlashEffects(0xe11d48, true, true, 0.024);
              playerEffects.spawnWeaponSlash({
                kind: 'afterimage',
                x: state.x,
                y: state.y,
                z: state.z,
                yaw: state.facingYaw,
                colorHex: 0xe11d48,
              });
              soundManager.playKatanaSlash(4);
              slashVfx.scale.setScalar(1.55);
              slashVfx2.scale.setScalar(1.45);
            }
            if (!state.stepEventFired && t >= 0.42) {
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
                playerEffects.spawnWeaponSlash({
                  kind: 'katana_flash',
                  x: state.x - fwdX * 1.4,
                  y: state.y + 0.95 + (k % 2) * 0.22,
                  z: state.z - fwdZ * 1.4,
                  length: 6.8,
                  yaw: state.facingYaw + (k - 1.5) * 0.58,
                  pitch: (k % 2 === 0 ? 1 : -1) * 0.38,
                  roll: (k % 2 === 0 ? -1 : 1) * 0.48,
                  maxLife: 0.38,
                  colorHex: k % 2 === 0 ? 0xe11d48 : 0xfb7185,
                });
              }
              playerEffects.spawnWeaponSlash({
                kind: 'impact_ring',
                x: state.x,
                z: state.z,
                colorHex: 0xe11d48,
                startScale: 0.6,
                endScale: 4.8,
                life: 0.36,
                y: resolvedGroundY + 0.08,
              });
              soundManager.playKatanaUltFlash(3);
            }
            forceImmediateWaistSpin = true;
            const k = easeOutQuart((t - 0.25) / 0.3);
            targetWaistYaw = -0.62 + k * (Math.PI * 2 + 0.62);
            targetWaistLean = 0.32;
            slashVfx.rotation.y = THREE.MathUtils.lerp(-2.8, -0.2, k);
            slashVfx2.rotation.y = THREE.MathUtils.lerp(-0.2, -2.8, k);
            state.inHitWindow = true;
          } else {
            const k = (t - 0.55) / 0.45;
            const e = easeInOutQuad(k);
            wpX = THREE.MathUtils.lerp(0.3, idleWpX, e);
            wpY = THREE.MathUtils.lerp(2.6, idleWpY, e);
            wpZ = THREE.MathUtils.lerp(1.2, idleWpZ, e);
            targetWaistYaw = 0;
            targetWaistLean = THREE.MathUtils.lerp(0.32, 0, e);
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
            for (let s = -2; s <= 2; s++) {
              const yaw = baseAimYaw + s * 0.17;
              playerEffects.spawnProjectile({
                kind: 'starlight_arrow',
                startPos: _vec3A,
                dirX: Math.sin(yaw),
                dirZ: Math.cos(yaw),
                damage: 24,
                poiseDamage: 46,
                shieldBreakMult: 1.75,
                colorHex: 0xfef08a,
              });
            }
            playerEffects.spawnWeaponSlash({
              kind: 'c1_guard_break',
              x: _vec3A.x,
              y: _vec3A.y,
              z: _vec3A.z,
              groundY: resolvedGroundY,
              yaw: baseAimYaw,
              colorHex: 0xfacc15,
            });
          } else if (hk === 'sb_c2') {
            playerEffects.spawnProjectile({
              kind: 'starlight_arrow',
              startPos: _vec3A,
              dirX: Math.sin(baseAimYaw),
              dirZ: Math.cos(baseAimYaw),
              damage: 82,
              speed: 44,
              piercing: true,
              range: 20,
              scale: 1.55,
              radius: 0.66,
              poiseDamage: 64,
              shieldBreakMult: 1.85,
              knockup: 8.4,
              colorHex: 0x38bdf8,
            });
            playerEffects.spawnWeaponSlash({
              kind: 'c2_rising_dragon',
              x: _vec3A.x,
              y: _vec3A.y,
              z: _vec3A.z,
              groundY: resolvedGroundY,
              yaw: baseAimYaw,
              colorHex: 0x38bdf8,
            });
          } else if (hk === 'sb_c3') {
            playerEffects.spawnProjectile({
              kind: 'signal_arrow',
              startPos: _vec3A,
            });
            const pt = findNearestForwardPoint(5.2, targets);
            playerEffects.spawnZoneEffect({
              kind: 'arrow_rain',
              x: pt.x,
              z: pt.z,
              groundY: resolvedGroundY,
            });
            playerEffects.spawnWeaponSlash({
              kind: 'c3_whirlwind_break',
              x: pt.x,
              y: resolvedGroundY + 0.9,
              z: pt.z,
              groundY: resolvedGroundY,
              colorHex: 0xfacc15,
              radius: 4.0,
            });
          } else if (hk === 'sb_c4') {
            for (let k = 0; k < 8; k++) {
              const yaw = baseAimYaw + (k / 8) * Math.PI * 2;
              playerEffects.spawnProjectile({
                kind: 'starlight_arrow',
                startPos: _vec3A,
                dirX: Math.sin(yaw),
                dirZ: Math.cos(yaw),
                damage: 28,
                speed: 24,
                homing: true,
                range: 16,
              });
            }
            emitRadialPulse(
              state.x,
              state.z,
              4.0,
              36,
              1.85,
              undefined,
              3,
              resolvedGroundY,
              undefined,
              58,
              1.5,
              false,
              false,
              false,
              4.0
            );
            playerEffects.spawnWeaponSlash({
              kind: 'c4_radial_blast',
              x: state.x,
              y: state.y + 0.92,
              z: state.z,
              groundY: resolvedGroundY,
              colorHex: 0xfacc15,
              radius: 4.0,
            });
          } else {
            // sb_c5 日蝕軌道光砲
            const beamOriginX = state.x + fwdX * 0.9;
            const beamOriginY = state.y + 0.96;
            const beamOriginZ = state.z + fwdZ * 0.9;
            const beamAimYaw = getAimYawFrom(beamOriginX, beamOriginZ, state.facingYaw);
            playerEffects.spawnBeamZone(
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
            playerEffects.spawnWeaponSlash({
              kind: 'impact_ring',
              x: pt.x,
              z: pt.z,
              colorHex: 0xfacc15,
              startScale: 0.8,
              endScale: 5.2,
              life: 0.45,
            });
            spawnSkillBurst(pt.x, state.y + 1.0, pt.z, 0xfef08a, 24, 9.0, 0.45);
          }
        }
      }

      weaponPivot.position.set(targetPivotPosX, targetPivotPosY, targetPivotPosZ);
      weaponPivot.rotation.set(wpX, wpY, wpZ);
      swordGroup.rotation.set(0, swordTwistY, 0);

      // 強攻輸入預讀緩衝可取消點：確保雙刀多段爆裂／後空翻完整釋放後再銜接，同時支援全武器連續重攻變招
      const chainable = isChainableHeavy(hk, state.heavyChainStep);
      const cancelPoint =
        hk === 'ms_c4'
          ? 0.88
          : hk === 'tb_c5'
            ? 0.9
            : hk === 'tb_c4'
              ? 0.84
              : hk === 'tb_c3' || hk === 'tb_c2_finisher'
                ? 0.78
                : chainable
                  ? 0.66
                  : 0.8;
      if (state.queuedAction && t >= cancelPoint) {
        const queued = state.queuedAction;
        state.queuedAction = null;
        if (queued === 'heavy') {
          const next = resolveNextHeavyFromState();
          if (next) {
            startHeavyAction(next.kind, next.chainStep);
          }
        } else if (queued === 'light') {
          if (isScythe) {
            state.scytheAltCount += 1;
            startLightStep(Math.min(4, Math.max(2, state.lightComboStep + 1)));
          } else {
            state.scytheAltCount = 0;
            startLightStep(1);
          }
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

      // 六把武器「月蝕降臨」無雙奧義專屬姿態覆寫
      if (state.ultKatanaTimer > 0 && isKatana) {
        const ultElapsed = 0.96 - state.ultKatanaTimer;
        if (ultElapsed < 0.14) {
          useLeftGrip = false;
          freeLeftTargetX = 0.28;
          freeLeftTargetY = 0.32;
          freeLeftTargetZ = 0.04;
          weaponPivot.position.set(0.22, 0.34, 0.06);
          weaponPivot.rotation.set(-0.42, -0.68, 1.44);
          targetWaistYaw = -0.58;
          targetWaistLean = 0.32;
        } else if (ultElapsed < 0.56) {
          useLeftGrip = false;
          const snapE = Math.min(1, (ultElapsed - 0.14) / 0.1);
          targetWaistYaw = THREE.MathUtils.lerp(-0.58, 0.88, snapE);
          targetWaistLean = 0.28;
          weaponPivot.position.set(
            THREE.MathUtils.lerp(0.22, -0.44, snapE),
            THREE.MathUtils.lerp(0.34, 0.72, snapE),
            THREE.MathUtils.lerp(0.06, 0.48, snapE)
          );
          weaponPivot.rotation.set(0.18, THREE.MathUtils.lerp(-0.68, 2.35, snapE), 1.38);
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
      } else if (state.ultTwinTimer > 0 && isTwin) {
        const twinElapsed = 1.15 - state.ultTwinTimer;
        useLeftGrip = false;
        if (twinElapsed < 0.84) {
          forceImmediateWaistSpin = true;
          targetWaistYaw = twinElapsed * Math.PI * 10.5;
          targetWaistLean = 0.28;
          freeLeftTargetX = 0.46;
          freeLeftTargetY = 0.72;
          freeLeftTargetZ = 0.42;
          targetLeftRotX = 0.1;
          targetLeftRotY = -0.8;
          targetLeftRotZ = 1.15;
          weaponPivot.position.set(-0.44, 0.72, 0.42);
          weaponPivot.rotation.set(0.15, 0.85, -1.15);
        } else {
          // 雙刀收刀定格引爆姿勢
          targetWaistYaw = 0;
          targetWaistLean = 0.18;
          freeLeftTargetX = 0.34;
          freeLeftTargetY = 0.48;
          freeLeftTargetZ = 0.16;
          weaponPivot.position.set(-0.34, 0.48, 0.16);
          weaponPivot.rotation.set(-0.35, -0.45, 0.85);
        }
      } else if (state.ultGreatswordTimer > 0) {
        const gsElapsed = 1.25 - state.ultGreatswordTimer;
        useLeftGrip = true;
        if (gsElapsed < 0.38) {
          targetWaistLean = -0.22;
          weaponPivot.position.set(0.0, 1.32, 0.24);
          weaponPivot.rotation.set(-0.92, 0, 0);
        } else {
          targetWaistLean = 0.42;
          weaponPivot.position.set(0.0, 0.56, 0.52);
          weaponPivot.rotation.set(1.42, 0, 0);
        }
      } else if (state.ultScytheTimer > 0 && isScythe) {
        const scytheElapsed = 1.35 - state.ultScytheTimer;
        useLeftGrip = true;
        forceImmediateWaistSpin = true;
        targetWaistYaw = scytheElapsed * Math.PI * 7.8;
        targetWaistLean = 0.26;
        weaponPivot.position.set(-0.25, 0.82, 0.48);
        weaponPivot.rotation.set(0.18, 0, Math.PI * 0.46);
      } else if (state.ultStaffTimer > 0 && isStaff) {
        useLeftGrip = false;
        freeLeftTargetX = 0.42;
        freeLeftTargetY = 0.88;
        freeLeftTargetZ = 0.26;
        targetLeftRotX = -0.75;
        targetWaistLean = -0.14;
        weaponPivot.position.set(-0.42, 1.18, 0.22);
        weaponPivot.rotation.set(-0.35, 0, 0.14);
      } else if (state.ultBowTimer > 0 && isBow) {
        useLeftGrip = false;
        targetWaistYaw = -0.58;
        freeLeftTargetX = 0.16;
        freeLeftTargetY = 0.84;
        freeLeftTargetZ = 0.48;
        targetLeftRotX = -0.25;
        targetLeftRotY = 0.55;
        weaponPivot.position.set(-0.14, 0.78, 0.16);
        weaponPivot.rotation.set(-0.18, 0.22, -0.06);
      }
    }

    // 劍氣弧線快速淡出（揮斬初段維持高亮拖尾，後段迅速收斂消散）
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
        const fade = ft < 0.25 ? 1.0 : Math.pow(1 - (ft - 0.25) / 0.75, 2);
        slashMat.opacity = 0.94 * fade;
        slashCoreMat.opacity = 1.0 * fade;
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
    if (
      (state.slashActive || state.slamRingTimer > 0) &&
      state.customCosmetics.trailStyle === 'prism_nebula_trail'
    ) {
      const h = (elapsed * 0.42) % 1;
      if (state.slashActive) {
        slashMat.color.setHSL(h, 0.9, 0.62);
      }
      if (state.slamRingTimer > 0) {
        slamRingMat.color.setHSL(h, 0.9, 0.62);
      }
    }
    playerEffects.update(dt, resolvedGroundY, {
      targets,
      hasLockedTarget: state.hasLockedTarget,
      lockedTarget: state.lockedTarget,
    });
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
    playerEffects.collectHitboxes(extraHitboxesCache);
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
      hitboxCache.comboStep = state.lightComboStep;
      hitboxCache.attackId = state.attackId;
      hitboxCache.damage = 0;
      hitboxCache.reach = 0;
      hitboxCache.radius = 0;
      hitboxCache.isRadial = false;
      hitboxCache.knockup = 0;
      hitboxCache.stunDuration = 0;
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
    let comboStep = state.actionMode === 'heavy' ? 3 : state.lightComboStep;
    let poiseDamage =
      state.actionMode === 'heavy'
        ? state.currentPoiseDamage
        : state.lightComboStep === 4
          ? 28
          : 20;
    let isHeavyOrUlt = false;
    let onHit: ((hitX: number, hitZ: number) => void) | undefined = undefined;
    let forwardX = fwdX;
    let forwardZ = fwdZ;

    if (currentWeapon === 'twinblades') {
      const useLeftAnchor = state.actionMode === 'light' && state.lightComboStep === 2;
      (useLeftAnchor ? twinBaseL : twinBaseR).getWorldPosition(hitboxCache.bladeBase);
      (useLeftAnchor ? twinTipL : twinTipR).getWorldPosition(hitboxCache.bladeTip);
      active = isMeleeActive && state.actionMode === 'light';
      comboStep = state.lightComboStep;
      poiseDamage = state.isDodgeLeapSlash
        ? state.currentPoiseDamage
        : state.lightComboStep === 4
          ? 26
          : 16;
      isHeavyOrUlt = state.isDodgeLeapSlash;
      const hitboxYaw =
        state.lightComboStep === 4 ? state.facingYaw + state.waistYaw : state.facingYaw;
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
      if (state.isDodgeLeapSlash) {
        poiseDamage = Math.max(poiseDamage, state.currentPoiseDamage);
      }
      isHeavyOrUlt = state.actionMode === 'heavy' || state.isDodgeLeapSlash;
      onHit = state.currentOnHit;
    } else if (currentWeapon === 'katana') {
      katanaBaseAnchor.getWorldPosition(hitboxCache.bladeBase);
      katanaTipAnchor.getWorldPosition(hitboxCache.bladeTip);
      poiseDamage = state.currentPoiseDamage;
      isHeavyOrUlt =
        state.actionMode === 'heavy' ||
        state.lightComboStep === 4 ||
        state.currentIsCrit ||
        state.isDodgeLeapSlash;
      onHit = state.currentOnHit;
    } else {
      bladeBaseAnchor.getWorldPosition(hitboxCache.bladeBase);
      bladeTipAnchor.getWorldPosition(hitboxCache.bladeTip);
      if (state.isDodgeLeapSlash) {
        poiseDamage = Math.max(poiseDamage, state.currentPoiseDamage);
      }
      isHeavyOrUlt = state.actionMode === 'heavy' || state.isDodgeLeapSlash;
    }

    const poiseBonusMult = 1 + state.awakeningBonuses.poiseBreakMultBonus;
    const baseShieldBreak = state.currentShieldBreakMult;
    const finalShieldBreak = baseShieldBreak + state.awakeningBonuses.poiseBreakMultBonus;

    const meleeLeapHeavyMult =
      state.actionMode === 'heavy' || state.isDodgeLeapSlash
        ? state.fashionBonuses.leapAndHeavyDamageMult
        : 1;
    const scaledMeleeDamage = scaleDamage(Math.round(state.currentDamage * meleeLeapHeavyMult));
    const canBrandDodgeLeap =
      state.isDodgeLeapSlash && state.fashionBonuses.eclipseSunBrandPct > 0;

    hitboxCache.active = active;
    hitboxCache.comboStep = comboStep;
    hitboxCache.attackId = state.attackId;
    hitboxCache.damage = scaledMeleeDamage;
    hitboxCache.reach = state.currentReach;
    hitboxCache.radius = state.currentRadius;
    hitboxCache.isRadial = state.currentIsRadial;
    hitboxCache.knockbackScale = state.currentKnockbackScale;
    hitboxCache.knockup = state.actionMode !== 'idle' && state.currentKnockup > 0 ? state.currentKnockup : undefined;
    hitboxCache.stunDuration =
      state.actionMode !== 'idle' && state.currentStunDuration > 0
        ? state.currentStunDuration
        : undefined;
    hitboxCache.poiseDamage = Math.round(poiseDamage * poiseBonusMult);
    hitboxCache.shieldBreakMult = finalShieldBreak > 1.0 ? finalShieldBreak : undefined;
    hitboxCache.isHeavyOrUlt = isHeavyOrUlt || state.currentIsCrit;
    hitboxCache.isCrit = state.currentIsCrit;
    hitboxCache.isUlt = false;
    hitboxCache.isUltFinale = false;
    hitboxCache.staggerOrBackstabMult =
      state.fashionBonuses.staggerOrBackstabDamageMult > 1
        ? state.fashionBonuses.staggerOrBackstabDamageMult
        : undefined;
    hitboxCache.onHit = canBrandDodgeLeap
      ? (hx, hz) => {
          onHit?.(hx, hz);
          triggerEclipseSunBrand(hx, hz, scaledMeleeDamage);
        }
      : onHit;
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
    playerEffects.dispose();
    ultKatanaTargets.length = 0;
    cachedTargetsPool.length = 0;
    cachedTargetsCount = 0;
    state.hasSoftLockTarget = false;
    spirits.dispose();
    disposeRabbitModel();
  }

  const eclipseStateCache: PlayerEclipseState = {
    active: false,
    weapon: 'greatsword',
    progress: 0,
    remaining: 0,
    duration: 0,
  };

  function getEclipseState(): Readonly<PlayerEclipseState> {
    const active = state.ultEclipseTimer > 0 && state.ultEclipseDuration > 0;
    eclipseStateCache.active = active;
    eclipseStateCache.weapon = state.ultEclipseWeapon;
    eclipseStateCache.remaining = active ? state.ultEclipseTimer : 0;
    eclipseStateCache.duration = active ? state.ultEclipseDuration : 0;
    eclipseStateCache.progress = active
      ? Math.min(1, Math.max(0, 1 - state.ultEclipseTimer / state.ultEclipseDuration))
      : 0;
    return eclipseStateCache;
  }

  function consumeUltBeatShake(): number {
    const val = state.ultBeatShake;
    state.ultBeatShake = 0;
    return val;
  }

  function consumeUltBeatHitstop(): number {
    const val = state.ultBeatHitstop;
    state.ultBeatHitstop = 0;
    return val;
  }

  return {
    mesh: root,
    triggerLightAttack,
    triggerHeavyAttack,
    setHeavyHeld,
    getCurrentComboLabel,
    getHeavyDerivationState,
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
      syncTrailAndSlashVisuals();
    },
    setCloak: (cloakId: CloakId) => {
      state.cloakId = cloakId;
      applyCloak(cloakId);
      syncTrailAndSlashVisuals();
    },
    setCustomCosmetics: (loadout: EquippedCosmetics) => {
      state.customCosmetics = {
        headgear: loadout.headgear ?? null,
        back: loadout.back ?? null,
        furColor: loadout.furColor ?? null,
        trailStyle: loadout.trailStyle ?? null,
      };
      applyCustomCosmetics(state.customCosmetics);
      syncTrailAndSlashVisuals();
    },
    applyUpgrades,
    setSpiritLoadout: (cosmeticId: SpiritCosmeticId, skillId: SpiritSkillId) => {
      state.spiritCosmeticId = cosmeticId;
      state.spiritSkillId = skillId;
      state.spiritSkillParams = getSpiritSkillConfig(skillId).params;
      spirits.setLoadout(cosmeticId, skillId);
    },
    getWeaponAwakeningBonuses: () => state.awakeningBonuses,
    setFashionResonance: (bonuses: FashionResonanceBonuses, weaponRefinementTier?: number) => {
      state.fashionBonuses = bonuses;
      if (weaponRefinementTier !== undefined && Number.isFinite(weaponRefinementTier)) {
        state.weaponRefinementTier = Math.max(0, Math.floor(weaponRefinementTier));
        setWeaponRefinementTier(state.weaponRefinementTier);
      }
      if (bonuses.starShieldIntervalSec > 0) {
        if (!state.starShieldActive && state.starShieldCooldown <= 0) {
          state.starShieldActive = true;
          playerEffects.setStarShieldVisual(true);
        }
      } else {
        state.starShieldActive = false;
        state.starShieldCooldown = 0;
        playerEffects.setStarShieldVisual(false);
      }
    },
    getFashionResonance: () => state.fashionBonuses,
    getStarShieldActive: () => state.starShieldActive,
    getPostUltWaveRemaining: () => state.postUltBladeWaveTimer,
    consumeChainLightningTrigger: () => {
      if (!state.pendingChainLightningTrigger || state.actionMode !== 'light' || !state.inHitWindow) {
        return null;
      }
      state.pendingChainLightningTrigger = false;
      return { damage: scaleDamage(46) };
    },
    spawnChainLightning: (points: readonly THREE.Vector3[], colorHex = 0x22d3ee) => {
      playerEffects.spawnChainLightning(points, colorHex);
    },
    getSpiritSkillParams: () => state.spiritSkillParams,
    takeDamage,
    usePotion,
    refillPotion,
    grantSuperArmor,
    prepareUltimateCutin,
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
      state.leapImpactPending = false;
      state.hasSoftLockTarget = false;
      state.hurtInvulnTimer = Math.max(state.hurtInvulnTimer, 0.9);
      root.position.set(x, y, z);
      spawnSkillBurst(x, y + 0.9, z, 0x38bdf8, 16, 5.4, 0.36);
      playerEffects.spawnWeaponSlash({
        kind: 'impact_ring',
        x,
        z,
        colorHex: 0x7dd3fc,
        startScale: 0.4,
        endScale: 2.6,
        life: 0.3,
        y: y + 0.11,
      });
    },
    setPosition: (x: number, y: number, z: number, facingYaw = Math.PI) => {
      clearUltimateState();
      resetComboTransientState(false);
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
      state.postUltBladeWaveTimer = 0;
      state.postUltWaveFired = false;
      state.normalAttackChainCounter = 0;
      state.pendingChainLightningTrigger = false;
      root.position.set(x, y, z);
      root.rotation.y = facingYaw;
      playerEffects.clear();
      if (state.fashionBonuses.starShieldIntervalSec > 0) {
        state.starShieldActive = true;
        state.starShieldCooldown = 0;
        playerEffects.setStarShieldVisual(true);
      } else {
        state.starShieldActive = false;
        state.starShieldCooldown = 0;
      }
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
    getEclipseState,
    consumeUltBeatShake,
    consumeUltBeatHitstop,
    dispose,
  };
}
