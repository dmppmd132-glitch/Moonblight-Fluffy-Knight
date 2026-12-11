import * as THREE from 'three';
import { MAP_CONFIGS, type MapConfig } from './maps';
import { soundManager } from './sound';
import type { SwordHitbox } from './player';
import { isMythicWalkablePoint } from './world';
import { spawnBreakPopup, spawnDamagePopup } from './combatPopups';
import { createEnemyHud, type EnemyHudProjectionItem } from './enemyHud';
import { getSoftContactShadowTexture } from '../systems/visualAtmosphere';

export interface EnemyObstacle {
  x: number;
  z: number;
  radius: number;
  y?: number;
  height?: number;
  halfWidth?: number;
  halfDepth?: number;
  yaw?: number;
}

export interface EnemyUpdateResult {
  /** 本幀是否有劍刃命中任一怪物 */
  didHit: boolean;
  /** 本幀是否命中重擊終結技或無雙大招（觸發微頓幀） */
  didHeavyHit: boolean;
  /** 本幀是否觸發暴擊命中 */
  didCritHit: boolean;
  /** 本幀是否為無雙大招命中 */
  didUltHit: boolean;
  /** 本幀是否為無雙大招終結技命中 */
  didUltFinaleHit: boolean;
  /** 本幀有效命中怪物的累計次數（用於 Combo 連擊數計數） */
  hitCount: number;
  /** 本幀擊殺的怪物數量 */
  killedCount: number;
  /** 本幀擊敗的「精英怪小隊長」數量（用於補充藥水與金色提示） */
  eliteKilledCount: number;
  /** 本幀觸發的精英怪「破防」次數 */
  guardBrokenCount: number;
  /** 本幀怪物攻擊對玩家造成的總傷害 */
  playerDamaged: number;
  /** 本幀命中玩家的怪物世界座標（無命中時為 null） */
  attackerPos: THREE.Vector3 | null;
  /** 本幀磁吸拾取到的微光碎片數量 */
  collectedShards: number;
}

export type EnemyArchetype =
  | 'melee'
  | 'ranged'
  | 'shielded'
  | 'dasher'
  | 'slammer'
  | 'blademaster';
export type EnemyAttackState =
  | 'none'
  | 'dash_windup'
  | 'dash_execute'
  | 'slam_windup'
  | 'ranged_windup'
  | 'shield_bash_windup'
  | 'blademaster_slash_windup'
  | 'blademaster_slash_execute';

export interface EnemySlamTelegraph {
  group: THREE.Group;
  outerRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  baseCircle: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  fillCircle: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
}

export interface EnemyLineTelegraph {
  group: THREE.Group;
  originRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  baseStrip: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  fillStrip: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  borderLeft: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  borderRight: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  length: number;
  width: number;
}

export interface EnemyEntity {
  id: number;
  isElite: boolean;
  archetype: EnemyArchetype;
  baseScale: number;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  mantlePivot: THREE.Group;
  armorMat: THREE.MeshStandardMaterial;
  spikeMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  auraRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  eliteRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null;
  eliteCrown: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial> | null;
  shieldGroup: THREE.Group | null;
  shieldCoreMat: THREE.MeshStandardMaterial | null;
  shieldFlashTimer: number;
  staffPivot: THREE.Group | null;
  staffOrbMat: THREE.MeshStandardMaterial | null;
  bladePivotL: THREE.Group | null;
  bladePivotR: THREE.Group | null;
  extraMats: THREE.Material[];
  hpBarSprite: THREE.Sprite;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggerTimer: number;
  stunTimer: number;
  airY: number;
  airVy: number;
  alive: boolean;
  dying: boolean;
  deathTimer: number;
  respawnTimer: number;
  flashTimer: number;
  vx: number;
  vz: number;
  phase: number;
  attackCooldown: number;
  telegraphTimer: number;
  slowTimer: number;
  attackState: EnemyAttackState;
  stateTimer: number;
  specialCooldown: number;
  lockedDirX: number;
  lockedDirZ: number;
  dashHitDealt: boolean;
  slamTargetX: number;
  slamTargetY: number;
  slamTargetZ: number;
  slamRadius: number;
  slamTelegraph: EnemySlamTelegraph | null;
  lineTelegraph: EnemyLineTelegraph | null;
  patrolAnchorX: number;
  patrolAnchorZ: number;
  patrolTargetX: number;
  patrolTargetZ: number;
  patrolWaitTimer: number;
  fallingOff: boolean;
  fallVy: number;
  lastSafeX: number;
  lastSafeY: number;
  lastSafeZ: number;
  noRespawn?: boolean;
  tag?: string;
}

export interface EnemyManagerOptions {
  /** 可選的攝影機參考，用於將怪物血條投影至 #enemy-hud-layer */
  camera?: THREE.Camera;
  /** 可選的場地障礙物清單（石柱、水晶簇），供怪物繞行／碰撞推擠 */
  obstacles?: readonly EnemyObstacle[];
  /** 可選的自訂生成座標清單 */
  spawnPoints?: ReadonlyArray<[number, number]>;
  /** 可選的地圖配置（若未以第二參數傳入 MapConfig 時使用） */
  mapConfig?: MapConfig;
  /** 可選的地形高度查詢函式 */
  getGroundHeight?: (x: number, z: number) => number;
  /** 可選的世界邊界與障礙物碰撞解算函式 */
  resolveWorldCollision?: (position: THREE.Vector3, radius: number) => void;
  /** 可選的可行走地面檢查函式（覆寫預設三層地圖可行走判斷，供浮空遺蹟使用） */
  isWalkablePoint?: (x: number, z: number, margin?: number) => boolean;
  /** 可選的自訂橋頭／高台守衛配置（覆寫預設三層地圖固定刷怪點） */
  cliffPlacements?: ReadonlyArray<{
    x: number;
    z: number;
    archetype: EnemyArchetype;
    isElite?: boolean;
  }>;
  /** 可選的據點增援抑制檢查（據點壓制後阻止對應區域巡邏怪重生） */
  shouldSuppressRespawn?: (anchorX: number, anchorZ: number, tag?: string) => boolean;
}

export interface EnemyManager {
  /** 每幀更新怪物巡邏／追擊 AI、劍刃命中判定、閃白擊退、血條 UI、死亡消散與重生 */
  update: (
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    camera?: THREE.Camera,
    playerInvulnerable?: boolean,
    shardBonusMultiplier?: number,
    shardMagnetRadius?: number
  ) => EnemyUpdateResult;
  /** 查詢當前是否有即將命中玩家的怪物攻擊來源（約 0.22 秒極限閃避窗口） */
  getImminentAttackerPos: (playerPos: THREE.Vector3) => THREE.Vector3 | null;
  /** 在指定座標周圍生成一波守衛怪物（支援標記與關閉自動重生） */
  spawnWave: (
    centerX: number,
    centerZ: number,
    count: number,
    opts?: {
      radius?: number;
      tag?: string;
      noRespawn?: boolean;
      eliteArchetype?: EnemyArchetype;
    }
  ) => EnemyEntity[];
  /** 取得目前所有怪物實體列表（供小地圖、鎖定或距離查詢使用） */
  getEnemies: () => readonly EnemyEntity[];
  /** 設定或更新用於螢幕血條投影的攝影機 */
  setCamera: (camera: THREE.Camera | null) => void;
  /** 更新場地碰撞障礙物清單 */
  setObstacles: (obstacles: readonly EnemyObstacle[]) => void;
  /** 釋放所有怪物 Three.js 幾何體、材質、粒子與血條 DOM 節點 */
  dispose: () => void;
}

interface EnemyBurstParticle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}

interface DroppedShard {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshStandardMaterial>;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
  grounded: boolean;
  magnetized: boolean;
  pullSpeed: number;
}

interface EnemyShockwave {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface EnemyProjectile {
  group: THREE.Group;
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  damage: number;
  life: number;
  maxLife: number;
  ownerId: number;
}

const ENEMY_DASH_WINDUP_TIME = 0.65;
const ENEMY_DASH_EXECUTE_TIME = 0.32;
const ENEMY_DASH_SPEED = 20.5;
const ENEMY_DASH_LANE_WIDTH = 1.75;
const ENEMY_DASH_COOLDOWN = 3.6;

const ENEMY_SLAM_WINDUP_TIME = 0.85;
const ENEMY_SLAM_RADIUS = 3.75;
const ENEMY_SLAM_COOLDOWN = 4.5;

const ENEMY_RANGED_WINDUP_TIME = 0.78;
const ENEMY_RANGED_LOCK_WINDOW = 0.34;
const ENEMY_RANGED_COOLDOWN = 2.8;
const ENEMY_PROJECTILE_SPEED = 14.8;
const ENEMY_PROJECTILE_RANGE = 15.0;

const ENEMY_SHIELD_BASH_WINDUP_TIME = 0.72;
const ENEMY_SHIELD_BASH_RADIUS = 2.65;
const ENEMY_SHIELD_BASH_COOLDOWN = 3.7;

const ENEMY_BLADEMASTER_WINDUP_TIME = 0.58;
const ENEMY_BLADEMASTER_EXECUTE_TIME = 0.24;
const ENEMY_BLADEMASTER_DASH_SPEED = 27.5;
const ENEMY_BLADEMASTER_LENGTH = 10.6;
const ENEMY_BLADEMASTER_LANE_WIDTH = 2.05;
const ENEMY_BLADEMASTER_COOLDOWN = 2.85;

const _tmpSlamPos = new THREE.Vector3();

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function distanceToSegmentXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 0.00001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function drawWorldHpBar(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  ratio: number,
  poiseRatio?: number
): void {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const hasPoise = poiseRatio !== undefined;
  const hpH = hasPoise ? Math.floor(h * 0.62) : h;

  ctx.fillStyle = 'rgba(9, 13, 23, 0.88)';
  ctx.fillRect(0, 0, w, hpH);

  ctx.strokeStyle = hasPoise ? 'rgba(250, 204, 21, 0.65)' : 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, hpH - 2);

  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped > 0) {
    const grad = ctx.createLinearGradient(3, 0, w - 3, 0);
    grad.addColorStop(0, hasPoise ? '#9333ea' : '#dc2626');
    grad.addColorStop(1, hasPoise ? '#f43f5e' : '#fb7185');
    ctx.fillStyle = grad;
    ctx.fillRect(3, 3, (w - 6) * clamped, hpH - 6);
  }

  if (hasPoise) {
    const py = hpH + 1;
    const ph = h - py;
    ctx.fillStyle = 'rgba(9, 13, 23, 0.9)';
    ctx.fillRect(0, py, w, ph);
    const pClamped = Math.max(0, Math.min(1, poiseRatio));
    if (pClamped > 0) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(2, py + 1, (w - 4) * pClamped, Math.max(2, ph - 2));
    }
  }
}

function isMapConfig(value: unknown): value is MapConfig {
  return (
    typeof value === 'object' &&
    value !== null &&
    'enemyCount' in value &&
    'enemyHpMultiplier' in value &&
    'shardDropMultiplier' in value
  );
}

/**
 * 建立《月蝕之刃：絨毛騎士》黑蝕暗影怪管理器：
 * - 複合式黑蝕怪物 3D 模型（核心、銳刺、旋轉殘片披風、發光雙眼與地面光環）
 * - 依關卡 MapConfig 調整怪物數量、最大血量倍率、微光碎片掉落倍率與核心/眼瞳發光色
 * - 巡邏 + 主動追擊 + 蓄力攻擊預警 AI
 * - 劍刃精準判定（單次揮砍防重複扣血）、受擊閃白、擊退與音效回饋
 * - 支援 #enemy-hud-layer 螢幕血條投影與 3D 頭頂血條雙模式
 * - 死亡縮放消散粒子特效、微光碎片掉落磁吸拾取與自動重生
 */
export function createEnemyManager(
  scene: THREE.Scene,
  mapConfig?: MapConfig,
  options?: EnemyManagerOptions
): EnemyManager;
export function createEnemyManager(
  scene: THREE.Scene,
  options?: EnemyManagerOptions
): EnemyManager;
export function createEnemyManager(
  scene: THREE.Scene,
  mapConfigOrOptions: MapConfig | EnemyManagerOptions = MAP_CONFIGS.moonlight_ruins,
  maybeOptions: EnemyManagerOptions = {}
): EnemyManager {
  const options: EnemyManagerOptions = isMapConfig(mapConfigOrOptions)
    ? maybeOptions
    : mapConfigOrOptions;
  const activeMapConfig: MapConfig = isMapConfig(mapConfigOrOptions)
    ? mapConfigOrOptions
    : options.mapConfig ?? MAP_CONFIGS.moonlight_ruins;

  const crystalThemeColor = new THREE.Color(activeMapConfig.crystalColor);
  const eyeBrightColor = crystalThemeColor.clone().lerp(new THREE.Color(0xffffff), 0.25);
  const coreBaseColor = new THREE.Color(0x11121a).lerp(crystalThemeColor, 0.2);
  const coreBaseEmissive = crystalThemeColor.clone().multiplyScalar(0.42);
  const coreBaseEmissiveIntensity = 1.15;
  const scaledMaxHp = Math.max(1, Math.round(100 * activeMapConfig.enemyHpMultiplier));
  const enemyAttackDamage = Math.round(18 * Math.sqrt(activeMapConfig.enemyHpMultiplier));

  let activeCamera: THREE.Camera | null = options.camera ?? null;
  let worldObstacles: readonly EnemyObstacle[] = options.obstacles ?? [];
  const sampleGroundY = options.getGroundHeight ?? (() => 0);
  const resolveWorldCollision = options.resolveWorldCollision;
  const checkWalkable = options.isWalkablePoint ?? isMythicWalkablePoint;
  let nextEnemyId = 1;
  let elapsed = 0;
  const attackHitMap = new Map<number, Set<EnemyEntity>>();

  const enemyHud = createEnemyHud();
  const hudProjectionPool: EnemyHudProjectionItem[] = [];
  const hudProjectionBatch: EnemyHudProjectionItem[] = [];

  let currentShardBonusMultiplier = 1.0;

  // 共用幾何體（統一於 dispose() 釋放）
  const sharedGeos = {
    core: new THREE.IcosahedronGeometry(0.48, 1),
    spike: new THREE.ConeGeometry(0.11, 0.52, 5),
    shard: new THREE.ConeGeometry(0.14, 0.65, 4),
    eye: new THREE.SphereGeometry(0.068, 10, 8),
    aura: new THREE.RingGeometry(0.48, 0.62, 24),
    eliteHalo: new THREE.RingGeometry(0.76, 0.94, 32),
    eliteCrown: new THREE.TorusGeometry(0.54, 0.055, 8, 28),
    shadow: new THREE.CircleGeometry(0.68, 20),
    particle: new THREE.OctahedronGeometry(0.08, 0),
    lootShard: new THREE.OctahedronGeometry(0.14, 0),
    slamRing: new THREE.RingGeometry(ENEMY_SLAM_RADIUS - 0.16, ENEMY_SLAM_RADIUS, 44),
    slamDisc: new THREE.CircleGeometry(ENEMY_SLAM_RADIUS, 44),
    rangedRing: new THREE.RingGeometry(0.66, 0.84, 28),
    unitLane: (() => {
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, 0.5);
      return geo;
    })(),
    laneBorder: (() => {
      const geo = new THREE.PlaneGeometry(0.085, 1);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, 0.5);
      return geo;
    })(),
    shieldRim: new THREE.BoxGeometry(1.16, 1.38, 0.08),
    shieldBody: new THREE.BoxGeometry(1.04, 1.24, 0.12),
    shieldEmblem: new THREE.OctahedronGeometry(0.2, 0),
    staffShaft: new THREE.CylinderGeometry(0.036, 0.05, 1.25, 6),
    staffOrb: new THREE.OctahedronGeometry(0.19, 1),
    dashFin: new THREE.ConeGeometry(0.13, 0.76, 4),
    moonBlade: new THREE.BoxGeometry(0.075, 1.38, 0.2),
    moonBladeEdge: new THREE.BoxGeometry(0.028, 1.44, 0.08),
    projCore: new THREE.OctahedronGeometry(0.2, 1),
    projGlow: new THREE.SphereGeometry(0.36, 10, 8),
    shockwave: new THREE.RingGeometry(0.65, 1.0, 36),
  };

  const shadowMat = new THREE.MeshBasicMaterial({
    map: getSoftContactShadowTexture(),
    color: 0xffffff,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const lootShardMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 2.9,
    roughness: 0.12,
    metalness: 0.3,
    envMapIntensity: 1.4,
  });

  const ENEMY_PARTICLE_POOL_SIZE = 64;
  const ENEMY_SHOCKWAVE_POOL_SIZE = 12;

  const particles: EnemyBurstParticle[] = [];
  for (let i = 0; i < ENEMY_PARTICLE_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
    });
    const mesh = new THREE.Mesh(sharedGeos.particle, mat);
    mesh.visible = false;
    scene.add(mesh);
    particles.push({
      mesh,
      active: false,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.4,
      gravity: 11,
    });
  }
  let enemyParticleCursor = 0;

  const shockwaves: EnemyShockwave[] = [];
  for (let i = 0; i < ENEMY_SHOCKWAVE_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(sharedGeos.shockwave, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    scene.add(mesh);
    shockwaves.push({
      mesh,
      active: false,
      life: 0,
      maxLife: 0.38,
      maxScale: 1,
    });
  }
  let enemyShockwaveCursor = 0;

  const projCoreMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.98,
  });
  const projGlowMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ENEMY_PROJ_POOL_SIZE = 24;
  const enemyProjectiles: EnemyProjectile[] = [];
  for (let i = 0; i < ENEMY_PROJ_POOL_SIZE; i++) {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(sharedGeos.projCore, projCoreMat));
    group.add(new THREE.Mesh(sharedGeos.projGlow, projGlowMat));
    group.visible = false;
    scene.add(group);
    enemyProjectiles.push({
      group,
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vz: 0,
      damage: 0,
      life: 0,
      maxLife: 1,
      ownerId: 0,
    });
  }
  let enemyProjCursor = 0;
  const droppedShards: DroppedShard[] = [];
  const enemies: EnemyEntity[] = [];
  const hpBarCanvases = new Map<
    EnemyEntity,
    { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }
  >();

  function getBaseAuraColor(en: EnemyEntity): number {
    if (en.archetype === 'blademaster') return 0xe11d48;
    if (en.isElite) return 0xa855f7;
    if (en.archetype === 'ranged') return 0xf97316;
    if (en.archetype === 'shielded') return 0xf59e0b;
    if (en.archetype === 'dasher') return 0xf43f5e;
    return activeMapConfig.crystalColor;
  }

  function getBaseEyeColor(en: EnemyEntity): number {
    if (en.archetype === 'blademaster') return 0xf43f5e;
    if (en.isElite) return 0xfacc15;
    if (en.archetype === 'ranged') return 0xfb923c;
    if (en.archetype === 'shielded') return 0xfbbf24;
    if (en.archetype === 'dasher') return 0xf43f5e;
    return activeMapConfig.crystalColor;
  }

  function clearEnemySlamTelegraph(en: EnemyEntity): void {
    if (!en.slamTelegraph) return;
    const t = en.slamTelegraph;
    scene.remove(t.group);
    t.outerRing.material.dispose();
    t.baseCircle.material.dispose();
    t.fillCircle.material.dispose();
    en.slamTelegraph = null;
  }

  function clearEnemyLineTelegraph(en: EnemyEntity): void {
    if (!en.lineTelegraph) return;
    const t = en.lineTelegraph;
    scene.remove(t.group);
    t.originRing.material.dispose();
    t.baseStrip.material.dispose();
    t.fillStrip.material.dispose();
    t.borderLeft.material.dispose();
    t.borderRight.material.dispose();
    en.lineTelegraph = null;
  }

  function clearEnemyTelegraphs(en: EnemyEntity): void {
    clearEnemySlamTelegraph(en);
    clearEnemyLineTelegraph(en);
  }

  function spawnEnemySlamTelegraph(
    en: EnemyEntity,
    cx: number,
    cy: number,
    cz: number,
    radius = ENEMY_SLAM_RADIUS,
    colorHex = 0xef4444
  ): void {
    clearEnemySlamTelegraph(en);
    const group = new THREE.Group();
    group.position.set(cx, cy, cz);
    const radiusScale = Math.max(0.2, radius / ENEMY_SLAM_RADIUS);
    group.scale.set(radiusScale, 1, radiusScale);
    en.slamRadius = radius;

    const outerRing = new THREE.Mesh(
      sharedGeos.slamRing,
      new THREE.MeshBasicMaterial({
        color: colorHex === 0xf97316 ? 0xfb923c : 0xff2244,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.115;
    group.add(outerRing);

    const baseCircle = new THREE.Mesh(
      sharedGeos.slamDisc,
      new THREE.MeshBasicMaterial({
        color: colorHex === 0xf97316 ? 0xc2410c : 0xb91c1c,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    baseCircle.rotation.x = -Math.PI / 2;
    baseCircle.position.y = 0.095;
    group.add(baseCircle);

    const fillCircle = new THREE.Mesh(
      sharedGeos.slamDisc,
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    fillCircle.rotation.x = -Math.PI / 2;
    fillCircle.position.y = 0.135;
    fillCircle.scale.set(0.01, 0.01, 1);
    group.add(fillCircle);

    scene.add(group);
    en.slamTelegraph = {
      group,
      outerRing,
      baseCircle,
      fillCircle,
    };
  }

  function updateEnemyLineTelegraphTransform(
    en: EnemyEntity,
    dirX: number,
    dirZ: number
  ): void {
    const t = en.lineTelegraph;
    if (!t) return;
    const sx = en.root.position.x;
    const sy = en.root.position.y;
    const sz = en.root.position.z;
    const endY = sampleGroundY(sx + dirX * t.length, sz + dirZ * t.length);
    t.group.position.set(sx, sy, sz);
    t.group.rotation.order = 'YXZ';
    t.group.rotation.y = Math.atan2(dirX, dirZ);
    t.group.rotation.x = -Math.atan2(endY - sy, Math.max(0.5, t.length));
  }

  function spawnEnemyLineTelegraph(
    en: EnemyEntity,
    dirX: number,
    dirZ: number,
    length: number,
    width: number,
    colorHex: number,
    borderHex: number
  ): void {
    clearEnemyLineTelegraph(en);
    const group = new THREE.Group();

    const originRing = new THREE.Mesh(
      sharedGeos.rangedRing,
      new THREE.MeshBasicMaterial({
        color: borderHex,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    originRing.rotation.x = -Math.PI / 2;
    originRing.position.y = 0.115;
    group.add(originRing);

    const baseStrip = new THREE.Mesh(
      sharedGeos.unitLane,
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    baseStrip.position.y = 0.095;
    baseStrip.scale.set(width, 1, length);
    group.add(baseStrip);

    const fillStrip = new THREE.Mesh(
      sharedGeos.unitLane,
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    fillStrip.position.y = 0.135;
    fillStrip.scale.set(width, 1, 0.05);
    group.add(fillStrip);

    const borderMatL = new THREE.MeshBasicMaterial({
      color: borderHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const borderLeft = new THREE.Mesh(sharedGeos.laneBorder, borderMatL);
    borderLeft.position.set(-width * 0.5, 0.115, 0);
    borderLeft.scale.set(1, 1, length);
    group.add(borderLeft);

    const borderMatR = new THREE.MeshBasicMaterial({
      color: borderHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const borderRight = new THREE.Mesh(sharedGeos.laneBorder, borderMatR);
    borderRight.position.set(width * 0.5, 0.115, 0);
    borderRight.scale.set(1, 1, length);
    group.add(borderRight);

    scene.add(group);
    en.lineTelegraph = {
      group,
      originRing,
      baseStrip,
      fillStrip,
      borderLeft,
      borderRight,
      length,
      width,
    };
    updateEnemyLineTelegraphTransform(en, dirX, dirZ);
  }

  function spawnEnemyProjectile(
    ownerId: number,
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    damage: number
  ): void {
    let slot: EnemyProjectile | null = null;
    for (let i = 0; i < ENEMY_PROJ_POOL_SIZE; i++) {
      const idx = (enemyProjCursor + i) % ENEMY_PROJ_POOL_SIZE;
      if (!enemyProjectiles[idx].active) {
        slot = enemyProjectiles[idx];
        enemyProjCursor = (idx + 1) % ENEMY_PROJ_POOL_SIZE;
        break;
      }
    }
    if (!slot) {
      slot = enemyProjectiles[enemyProjCursor];
      enemyProjCursor = (enemyProjCursor + 1) % ENEMY_PROJ_POOL_SIZE;
    }

    const maxLife = ENEMY_PROJECTILE_RANGE / ENEMY_PROJECTILE_SPEED;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = dirX * ENEMY_PROJECTILE_SPEED;
    slot.vz = dirZ * ENEMY_PROJECTILE_SPEED;
    slot.damage = damage;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.ownerId = ownerId;
    slot.group.position.set(x, y, z);
    slot.group.rotation.set(0, 0, 0);
    slot.group.visible = true;
  }

  function updateEnemyProjectiles(
    dt: number,
    playerPos: THREE.Vector3,
    playerInvulnerable: boolean
  ): { damage: number; attackerPos: THREE.Vector3 | null } {
    let damage = 0;
    let attackerPos: THREE.Vector3 | null = null;

    for (let i = 0; i < enemyProjectiles.length; i++) {
      const proj = enemyProjectiles[i];
      if (!proj.active) continue;
      proj.life -= dt;
      proj.x += proj.vx * dt;
      proj.z += proj.vz * dt;
      const floorY = sampleGroundY(proj.x, proj.z);
      proj.y = THREE.MathUtils.lerp(proj.y, floorY + 1.02, 12 * dt);

      proj.group.position.set(proj.x, proj.y, proj.z);
      proj.group.rotation.y += dt * 9.0;
      proj.group.rotation.x += dt * 6.5;

      let hitObstacle = false;
      let hitCover = false;
      for (let o = 0; o < worldObstacles.length; o++) {
        const ob = worldObstacles[o];
        if (ob.y !== undefined && ob.height !== undefined) {
          if (proj.y < ob.y - 0.35 || proj.y > ob.y + ob.height + 0.45) {
            continue;
          }
        }
        if (ob.halfWidth !== undefined && ob.halfDepth !== undefined) {
          const yaw = ob.yaw ?? 0;
          const cos = Math.cos(yaw);
          const sin = Math.sin(yaw);
          const odx = proj.x - ob.x;
          const odz = proj.z - ob.z;
          const lx = odx * cos - odz * sin;
          const lz = odx * sin + odz * cos;
          const cx = Math.max(-ob.halfWidth, Math.min(ob.halfWidth, lx));
          const cz = Math.max(-ob.halfDepth, Math.min(ob.halfDepth, lz));
          const ex = lx - cx;
          const ez = lz - cz;
          if (ex * ex + ez * ez <= 0.32 * 0.32) {
            hitObstacle = true;
            hitCover = true;
            break;
          }
        } else {
          const odx = proj.x - ob.x;
          const odz = proj.z - ob.z;
          if (odx * odx + odz * odz <= (ob.radius + 0.28) * (ob.radius + 0.28)) {
            hitObstacle = true;
            hitCover = ob.height !== undefined;
            break;
          }
        }
      }

      if (hitObstacle) {
        spawnBurst(proj.x, proj.y, proj.z, 0xf97316, 8, 4.2, 0.28);
        if (hitCover) {
          spawnBurst(proj.x, proj.y, proj.z, 0xcbd5e1, 5, 3.2, 0.26);
        }
        proj.active = false;
        proj.group.visible = false;
        continue;
      }

      const pdx = playerPos.x - proj.x;
      const pdz = playerPos.z - proj.z;
      const distXZ = Math.hypot(pdx, pdz);
      if (
        !playerInvulnerable &&
        distXZ <= 0.86 &&
        Math.abs(proj.y - (playerPos.y + 0.82)) <= 1.15
      ) {
        damage += proj.damage;
        if (!attackerPos) {
          attackerPos = new THREE.Vector3(proj.x, proj.y, proj.z);
        }
        spawnBurst(playerPos.x, playerPos.y + 0.85, playerPos.z, 0xf97316, 12, 4.8, 0.34);
        proj.active = false;
        proj.group.visible = false;
        continue;
      }

      if (proj.life <= 0) {
        proj.active = false;
        proj.group.visible = false;
      }
    }

    return { damage, attackerPos };
  }

  function spawnEnemyShockwave(x: number, y: number, z: number, colorHex: number, maxScale: number): void {
    let sw: EnemyShockwave | null = null;
    for (let i = 0; i < shockwaves.length; i++) {
      const idx = (enemyShockwaveCursor + i) % shockwaves.length;
      if (!shockwaves[idx].active) {
        enemyShockwaveCursor = (idx + 1) % shockwaves.length;
        sw = shockwaves[idx];
        break;
      }
    }
    if (!sw) {
      sw = shockwaves[enemyShockwaveCursor];
      enemyShockwaveCursor = (enemyShockwaveCursor + 1) % shockwaves.length;
    }
    sw.active = true;
    sw.mesh.visible = true;
    sw.mesh.position.set(x, y + 0.11, z);
    sw.mesh.scale.setScalar(0.55);
    sw.mesh.material.color.setHex(colorHex);
    sw.mesh.material.opacity = 0.88;
    sw.life = 0.38;
    sw.maxLife = 0.38;
    sw.maxScale = maxScale;
  }

  function spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count = 12,
    speed = 5.5,
    life = 0.45
  ): void {
    for (let i = 0; i < count; i++) {
      let p: EnemyBurstParticle | null = null;
      for (let j = 0; j < particles.length; j++) {
        const idx = (enemyParticleCursor + j) % particles.length;
        if (!particles[idx].active) {
          enemyParticleCursor = (idx + 1) % particles.length;
          p = particles[idx];
          break;
        }
      }
      if (!p) {
        p = particles[enemyParticleCursor];
        enemyParticleCursor = (enemyParticleCursor + 1) % particles.length;
      }

      p.active = true;
      p.mesh.visible = true;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(1);
      p.mesh.material.color.setHex(colorHex);
      p.mesh.material.opacity = 1;

      const theta = Math.random() * Math.PI * 2;
      const up = 0.35 + Math.random() * 0.9;
      const spd = speed * (0.45 + Math.random() * 0.75);
      p.vx = Math.cos(theta) * spd;
      p.vy = up * spd * 0.75;
      p.vz = Math.sin(theta) * spd;
      p.life = life;
      p.maxLife = life;
      p.gravity = 11;
    }
  }

  function updateParticles(dt: number): void {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(
        sampleGroundY(p.mesh.position.x, p.mesh.position.z) + 0.04,
        p.mesh.position.y + p.vy * dt
      );
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 7 * dt;
      p.mesh.rotation.y += 6 * dt;
      const t = p.life / p.maxLife;
      p.mesh.scale.setScalar(t);
      p.mesh.material.opacity = t;
    }

    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      const scale = THREE.MathUtils.lerp(0.55, sw.maxScale, 1 - Math.pow(1 - p, 2));
      sw.mesh.scale.setScalar(scale);
      sw.mesh.material.opacity = (1 - p) * 0.85;
    }
  }

  function spawnDroppedShards(x: number, z: number, isElite = false): void {
    const baseCount = isElite
      ? 8 + Math.floor(Math.random() * 5) // 精英怪小隊長額外掉落 8~12 顆碎片
      : 3 + Math.floor(Math.random() * 3); // 一般怪基礎 3~5 顆微光碎片
    const count = Math.max(
      1,
      Math.ceil(baseCount * activeMapConfig.shardDropMultiplier * currentShardBonusMultiplier)
    );
    const baseY = sampleGroundY(x, z);
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(sharedGeos.lootShard, lootShardMat);
      mesh.position.set(x, baseY + 0.95, z);
      mesh.scale.set(0.85, 1.35, 0.85);
      mesh.rotation.set(Math.random() * 0.4, Math.random() * Math.PI * 2, Math.random() * 0.4);
      scene.add(mesh);

      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.8;
      const outSpeed = 2.4 + Math.random() * 2.2;
      droppedShards.push({
        mesh,
        vx: Math.cos(angle) * outSpeed,
        vy: 3.6 + Math.random() * 1.9,
        vz: Math.sin(angle) * outSpeed,
        phase: Math.random() * Math.PI * 2,
        grounded: false,
        magnetized: false,
        pullSpeed: 5.5,
      });
    }
  }

  function updateDroppedShards(
    dt: number,
    playerPos: THREE.Vector3,
    shardMagnetRadius = 3.2
  ): number {
    let collected = 0;
    const magnetRange = Math.max(1.0, shardMagnetRadius);
    const chestX = playerPos.x;
    const chestY = playerPos.y + 0.55;
    const chestZ = playerPos.z;
    const groundY = 0.26;
    const gravity = 13.5;

    for (let i = droppedShards.length - 1; i >= 0; i--) {
      const s = droppedShards[i];
      const pos = s.mesh.position;

      const distToPlayer = pos.distanceTo(playerPos);
      const dx = chestX - pos.x;
      const dy = chestY - pos.y;
      const dz = chestZ - pos.z;
      const distToChest = Math.hypot(dx, dy, dz);

      if (!s.magnetized && (distToPlayer < magnetRange || distToChest < magnetRange)) {
        s.magnetized = true;
      }

      if (s.magnetized) {
        if (distToChest < 0.65 || distToPlayer < 0.65) {
          scene.remove(s.mesh);
          droppedShards.splice(i, 1);
          soundManager.playPickupShard();
          collected += 1;
          continue;
        }

        s.pullSpeed = Math.min(24, s.pullSpeed + 38 * dt);
        const step = Math.min(distToChest, s.pullSpeed * dt);
        const invDist = distToChest > 0.0001 ? 1 / distToChest : 0;
        pos.x += dx * invDist * step;
        pos.y += dy * invDist * step;
        pos.z += dz * invDist * step;
        s.mesh.rotation.y += 7.5 * dt;

        // 移動後若已進入胸口半徑則立即拾取
        const nextDist = Math.hypot(chestX - pos.x, chestY - pos.y, chestZ - pos.z);
        if (nextDist < 0.65) {
          scene.remove(s.mesh);
          droppedShards.splice(i, 1);
          soundManager.playPickupShard();
          collected += 1;
          continue;
        }
      } else if (!s.grounded) {
        s.vy -= gravity * dt;
        pos.x += s.vx * dt;
        pos.y += s.vy * dt;
        pos.z += s.vz * dt;
        s.mesh.rotation.y += 4.2 * dt;

        if (resolveWorldCollision) {
          resolveWorldCollision(pos, 0.22);
        } else {
          // 限制在競技場範圍內
          const r = Math.hypot(pos.x, pos.z);
          if (r > 21.2) {
            const clampScale = 21.2 / r;
            pos.x *= clampScale;
            pos.z *= clampScale;
            s.vx *= -0.4;
            s.vz *= -0.4;
          }
        }

        const shardFloorY = sampleGroundY(pos.x, pos.z) + groundY;
        if (pos.y <= shardFloorY) {
          pos.y = shardFloorY;
          if (Math.abs(s.vy) > 1.8) {
            s.vy = -s.vy * 0.36;
            s.vx *= 0.55;
            s.vz *= 0.55;
          } else {
            s.vy = 0;
            s.vx = 0;
            s.vz = 0;
            s.grounded = true;
          }
        }
      } else {
        // 落地後上下懸浮並自轉
        const shardFloorY = sampleGroundY(pos.x, pos.z) + groundY;
        pos.y = shardFloorY + Math.sin(elapsed * 3.8 + s.phase) * 0.08;
        s.mesh.rotation.y += 2.8 * dt;
        s.mesh.rotation.x = Math.sin(elapsed * 2.1 + s.phase) * 0.16;
      }
    }

    return collected;
  }

  function pickPatrolTarget(en: EnemyEntity): void {
    const ang = Math.random() * Math.PI * 2;
    const isBridgePost = en.tag === 'cliff_bridge';
    const rad = isBridgePost ? 0.55 + Math.random() * 0.95 : 1.4 + Math.random() * 2.2;
    if (resolveWorldCollision) {
      const tx = en.patrolAnchorX + Math.cos(ang) * rad;
      const tz = en.patrolAnchorZ + Math.sin(ang) * rad;
      if (checkWalkable(tx, tz, 0.85)) {
        en.patrolTargetX = tx;
        en.patrolTargetZ = tz;
      } else {
        en.patrolTargetX = en.patrolAnchorX;
        en.patrolTargetZ = en.patrolAnchorZ;
      }
    } else {
      en.patrolTargetX = THREE.MathUtils.clamp(en.patrolAnchorX + Math.cos(ang) * rad, -19.5, 19.5);
      en.patrolTargetZ = THREE.MathUtils.clamp(en.patrolAnchorZ + Math.sin(ang) * rad, -19.5, 19.5);
    }
  }

  function syncHpUi(en: EnemyEntity): void {
    const ratio = Math.max(0, Math.min(1, en.hp / en.maxHp));
    const poiseRatio =
      en.maxPoise > 0
        ? Math.max(0, Math.min(1, en.poise / Math.max(1, en.maxPoise)))
        : undefined;
    enemyHud.syncEnemyHud(en.id, ratio, poiseRatio, en.staggerTimer > 0);
    const barData = hpBarCanvases.get(en);
    if (barData) {
      drawWorldHpBar(barData.ctx, barData.canvas, ratio, poiseRatio);
      barData.tex.needsUpdate = true;
    }
  }

  function resolveCollisions(en: EnemyEntity): void {
    const pos = en.root.position;
    const entityRadius = 0.58;
    if (resolveWorldCollision) {
      const knockSpeed = Math.hypot(en.vx, en.vz);
      if (knockSpeed > 4.6 && !checkWalkable(pos.x, pos.z, 0.08)) {
        en.fallingOff = true;
        en.fallVy = 2.6;
        en.attackState = 'none';
        en.stateTimer = 0;
        en.dashHitDealt = false;
        en.telegraphTimer = 0;
        clearEnemyTelegraphs(en);
        enemyHud.setEnemyHudHidden(en.id, true);
        en.hpBarSprite.visible = false;
        spawnBurst(pos.x, pos.y + 0.6, pos.z, getBaseAuraColor(en), 10, 4.5, 0.35);
        return;
      }
      resolveWorldCollision(pos, entityRadius);
    } else {
      const maxArenaRadius = 21.5;
      const r = Math.hypot(pos.x, pos.z);
      if (r > maxArenaRadius) {
        const s = maxArenaRadius / r;
        pos.x *= s;
        pos.z *= s;
      }

      for (let i = 0; i < worldObstacles.length; i++) {
        const ob = worldObstacles[i];
        const dx = pos.x - ob.x;
        const dz = pos.z - ob.z;
        const dist = Math.hypot(dx, dz);
        const minDist = ob.radius + entityRadius;
        if (dist < minDist && dist > 0.0001) {
          const push = (minDist - dist) / dist;
          pos.x += dx * push;
          pos.z += dz * push;
        }
      }
    }

    // 怪物彼此軟性推擠，避免重疊
    for (let i = 0; i < enemies.length; i++) {
      const other = enemies[i];
      if (other === en || !other.alive || other.dying || other.fallingOff) continue;
      const dx = pos.x - other.root.position.x;
      const dz = pos.z - other.root.position.z;
      const dist = Math.hypot(dx, dz);
      const minDist = 1.15;
      if (dist < minDist && dist > 0.0001) {
        const push = ((minDist - dist) * 0.5) / dist;
        pos.x += dx * push;
        pos.z += dz * push;
      }
    }

    pos.y = sampleGroundY(pos.x, pos.z);
    if (!resolveWorldCollision || checkWalkable(pos.x, pos.z, 0.75)) {
      en.lastSafeX = pos.x;
      en.lastSafeY = pos.y;
      en.lastSafeZ = pos.z;
    }
  }

  function createShadowFiend(
    id: number,
    spawnX: number,
    spawnZ: number,
    waveOpts?: {
      tag?: string;
      noRespawn?: boolean;
      isElite?: boolean;
      archetype?: EnemyArchetype;
    }
  ): EnemyEntity {
    const archetypeCycle: readonly EnemyArchetype[] = [
      'melee',
      'ranged',
      'shielded',
      'dasher',
      'slammer',
    ];
    const isBlademasterWanted = waveOpts?.archetype === 'blademaster';
    const isElite = Boolean(waveOpts?.isElite) || isBlademasterWanted;
    const archetype: EnemyArchetype =
      waveOpts?.archetype ??
      (isElite ? 'slammer' : archetypeCycle[(id - 1) % archetypeCycle.length]);
    const isBlademaster = archetype === 'blademaster';
    const baseScale = isBlademaster
      ? 1.28
      : isElite
        ? 1.4
        : archetype === 'slammer'
          ? 1.24
          : archetype === 'shielded'
            ? 1.14
            : archetype === 'ranged'
              ? 0.96
              : archetype === 'dasher'
                ? 0.94
                : 1.0;

    const root = new THREE.Group();
    root.position.set(spawnX, sampleGroundY(spawnX, spawnZ), spawnZ);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 1.05 * baseScale;
    bodyPivot.scale.setScalar(baseScale);
    root.add(bodyPivot);

    const armorMat = new THREE.MeshStandardMaterial({
      color: isBlademaster
        ? new THREE.Color(0x161229)
        : isElite
          ? new THREE.Color(0x1e102e)
          : archetype === 'ranged'
            ? new THREE.Color(0x1f142b)
            : archetype === 'shielded'
              ? new THREE.Color(0x231d22)
              : coreBaseColor,
      emissive: isBlademaster
        ? new THREE.Color(0x9f1239)
        : isElite
          ? new THREE.Color(0x6b21a8)
          : archetype === 'ranged'
            ? new THREE.Color(0x9a3412)
            : coreBaseEmissive,
      emissiveIntensity: isBlademaster ? 1.55 : isElite ? 1.68 : coreBaseEmissiveIntensity,
      roughness: isElite ? 0.22 : 0.32,
      metalness: isElite ? 0.9 : 0.78,
      envMapIntensity: isElite ? 1.28 : 1.16,
    });
    const spikeMat = new THREE.MeshStandardMaterial({
      color: isBlademaster
        ? 0x3b0764
        : isElite
          ? 0x4a1d66
          : archetype === 'slammer'
            ? 0x2d1624
            : archetype === 'shielded'
              ? 0x3b2f2f
              : archetype === 'ranged'
                ? 0x3a1d42
                : archetype === 'dasher'
                  ? 0x2e1726
                  : 0x1c192b,
      roughness: 0.24,
      metalness: 0.88,
      envMapIntensity: 1.24,
    });
    const baseEyeHex = isBlademaster
      ? 0xf43f5e
      : isElite
        ? 0xfacc15
        : archetype === 'ranged'
          ? 0xfb923c
          : archetype === 'shielded'
            ? 0xfbbf24
            : archetype === 'dasher'
              ? 0xf43f5e
              : activeMapConfig.crystalColor;
    const eyeMat = new THREE.MeshStandardMaterial({
      color: isBlademaster ? 0xffe4e6 : isElite ? 0xfef08a : eyeBrightColor,
      emissive: baseEyeHex,
      emissiveIntensity: isElite ? 4.4 : 3.2,
      roughness: 0.15,
    });
    const extraMats: THREE.Material[] = [];

    const core = new THREE.Mesh(sharedGeos.core, armorMat);
    core.castShadow = true;
    bodyPivot.add(core);

    const spikeDirs: Array<[number, number, number, number, number]> = [
      [0, 0.56, 0, 0, 0],
      [-0.44, 0.34, 0, 0, 0.85],
      [0.44, 0.34, 0, 0, -0.85],
      [0, 0.34, -0.44, -0.85, 0],
      [-0.36, -0.1, -0.25, -0.4, 1.15],
      [0.36, -0.1, -0.25, -0.4, -1.15],
    ];
    for (let i = 0; i < spikeDirs.length; i++) {
      const [px, py, pz, rx, rz] = spikeDirs[i];
      const sp = new THREE.Mesh(sharedGeos.spike, spikeMat);
      sp.position.set(px, py, pz);
      sp.rotation.set(rx, 0, rz);
      sp.castShadow = true;
      bodyPivot.add(sp);
    }

    const mantlePivot = new THREE.Group();
    bodyPivot.add(mantlePivot);
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const shard = new THREE.Mesh(sharedGeos.shard, spikeMat);
      shard.position.set(Math.cos(ang) * 0.52, -0.42, Math.sin(ang) * 0.52);
      shard.rotation.x = Math.PI;
      mantlePivot.add(shard);
    }

    const eyeL = new THREE.Mesh(sharedGeos.eye, eyeMat);
    eyeL.position.set(-0.16, 0.08, 0.41);
    bodyPivot.add(eyeL);

    const eyeR = new THREE.Mesh(sharedGeos.eye, eyeMat);
    eyeR.position.set(0.16, 0.08, 0.41);
    bodyPivot.add(eyeR);

    // 衝鋒型：向後掠出的雙翼銳刺鰭片
    if (archetype === 'dasher') {
      const finMat = new THREE.MeshStandardMaterial({
        color: 0x4c0519,
        emissive: 0xe11d48,
        emissiveIntensity: 1.1,
        metalness: 0.78,
        roughness: 0.28,
      });
      extraMats.push(finMat);
      for (const side of [-1, 1]) {
        const fin = new THREE.Mesh(sharedGeos.dashFin, finMat);
        fin.position.set(side * 0.48, 0.24, -0.26);
        fin.rotation.set(-0.95, 0, side * -0.42);
        bodyPivot.add(fin);
      }
    }

    // 持盾型：前方重型暗鐵盾牌與符文核心
    let shieldGroup: THREE.Group | null = null;
    let shieldCoreMat: THREE.MeshStandardMaterial | null = null;
    if (archetype === 'shielded') {
      shieldGroup = new THREE.Group();
      shieldGroup.position.set(0, -0.06, 0.66);

      const shieldRimMat = new THREE.MeshStandardMaterial({
        color: 0x475569,
        metalness: 0.88,
        roughness: 0.26,
      });
      const shieldBodyMat = new THREE.MeshStandardMaterial({
        color: 0x1e1620,
        emissive: 0x451a03,
        emissiveIntensity: 0.65,
        metalness: 0.72,
        roughness: 0.38,
      });
      shieldCoreMat = new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xf59e0b,
        emissiveIntensity: 2.1,
        metalness: 0.35,
        roughness: 0.2,
      });
      extraMats.push(shieldRimMat, shieldBodyMat, shieldCoreMat);

      const rim = new THREE.Mesh(sharedGeos.shieldRim, shieldRimMat);
      rim.castShadow = true;
      shieldGroup.add(rim);

      const body = new THREE.Mesh(sharedGeos.shieldBody, shieldBodyMat);
      body.position.z = 0.02;
      body.castShadow = true;
      shieldGroup.add(body);

      const emblem = new THREE.Mesh(sharedGeos.shieldEmblem, shieldCoreMat);
      emblem.position.z = 0.09;
      shieldGroup.add(emblem);

      bodyPivot.add(shieldGroup);
    }

    // 遠程投射型：懸浮符文法杖與蓄力火晶球
    let staffPivot: THREE.Group | null = null;
    let staffOrbMat: THREE.MeshStandardMaterial | null = null;
    if (archetype === 'ranged') {
      staffPivot = new THREE.Group();
      staffPivot.position.set(0.62, 0.08, 0.38);

      const shaftMat = new THREE.MeshStandardMaterial({
        color: 0x2e1065,
        metalness: 0.72,
        roughness: 0.32,
      });
      staffOrbMat = new THREE.MeshStandardMaterial({
        color: 0xfed7aa,
        emissive: 0xf97316,
        emissiveIntensity: 2.8,
        roughness: 0.15,
      });
      extraMats.push(shaftMat, staffOrbMat);

      const shaft = new THREE.Mesh(sharedGeos.staffShaft, shaftMat);
      shaft.rotation.x = 0.24;
      staffPivot.add(shaft);

      const orb = new THREE.Mesh(sharedGeos.staffOrb, staffOrbMat);
      orb.position.set(0, 0.74, 0.18);
      staffPivot.add(orb);

      bodyPivot.add(staffPivot);
    }

    // 月影劍衛精英：雙持緋紅月影長刀
    let bladePivotL: THREE.Group | null = null;
    let bladePivotR: THREE.Group | null = null;
    if (isBlademaster) {
      const bladeSteelMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.92,
        roughness: 0.18,
      });
      const bladeEdgeMat = new THREE.MeshStandardMaterial({
        color: 0xffe4e6,
        emissive: 0xe11d48,
        emissiveIntensity: 3.4,
        roughness: 0.15,
      });
      extraMats.push(bladeSteelMat, bladeEdgeMat);

      const createBladePivot = (side: -1 | 1): THREE.Group => {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.62, 0.04, 0.16);
        pivot.rotation.set(-0.72, side * 0.28, side * -0.45);
        const steel = new THREE.Mesh(sharedGeos.moonBlade, bladeSteelMat);
        steel.position.set(0, 0.45, 0.25);
        steel.rotation.x = 0.65;
        pivot.add(steel);
        const edge = new THREE.Mesh(sharedGeos.moonBladeEdge, bladeEdgeMat);
        edge.position.set(0, 0.47, 0.34);
        edge.rotation.x = 0.65;
        pivot.add(edge);
        bodyPivot.add(pivot);
        return pivot;
      };
      bladePivotL = createBladePivot(1);
      bladePivotR = createBladePivot(-1);
    }

    let eliteCrown: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial> | null = null;
    if (isElite) {
      const crownMat = new THREE.MeshStandardMaterial({
        color: isBlademaster ? 0xfb7185 : 0xfacc15,
        emissive: isBlademaster ? 0xe11d48 : 0xa855f7,
        emissiveIntensity: 1.75,
        metalness: 0.9,
        roughness: 0.2,
      });
      eliteCrown = new THREE.Mesh(sharedGeos.eliteCrown, crownMat);
      eliteCrown.rotation.x = Math.PI * 0.42;
      eliteCrown.position.y = 0.72;
      bodyPivot.add(eliteCrown);
    }

    const contactShadow = new THREE.Mesh(sharedGeos.shadow, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.082;
    contactShadow.scale.setScalar(baseScale);
    root.add(contactShadow);

    const baseAuraHex = isBlademaster
      ? 0xe11d48
      : isElite
        ? 0xa855f7
        : archetype === 'ranged'
          ? 0xf97316
          : archetype === 'shielded'
            ? 0xf59e0b
            : archetype === 'dasher'
              ? 0xf43f5e
              : activeMapConfig.crystalColor;

    const auraRing = new THREE.Mesh(
      sharedGeos.aura,
      new THREE.MeshBasicMaterial({
        color: baseAuraHex,
        transparent: true,
        opacity: isElite ? 0.54 : 0.36,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.1;
    auraRing.scale.setScalar(baseScale);
    root.add(auraRing);

    let eliteRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
    if (isElite) {
      eliteRing = new THREE.Mesh(
        sharedGeos.eliteHalo,
        new THREE.MeshBasicMaterial({
          color: isBlademaster ? 0xfb7185 : 0xfacc15,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        })
      );
      eliteRing.rotation.x = -Math.PI / 2;
      eliteRing.position.y = 0.125;
      eliteRing.scale.setScalar(baseScale);
      root.add(eliteRing);
    }

    const maxHpForEntity = isBlademaster
      ? Math.round(scaledMaxHp * 2.45)
      : isElite
        ? Math.round(scaledMaxHp * 2.25)
        : archetype === 'shielded'
          ? Math.round(scaledMaxHp * 1.45)
          : archetype === 'ranged'
            ? Math.round(scaledMaxHp * 0.85)
            : scaledMaxHp;
    const maxPoiseForEntity = isBlademaster ? 115 : isElite ? 105 : archetype === 'shielded' ? 65 : 0;
    const hasPoiseBar = maxPoiseForEntity > 0;

    // 3D 頭頂公告板血條（當未提供 camera 進行 DOM 投影時自動顯示）
    const hpCanvas = document.createElement('canvas');
    hpCanvas.width = 128;
    hpCanvas.height = hasPoiseBar ? 26 : 18;
    const hpCtx = hpCanvas.getContext('2d')!;
    drawWorldHpBar(hpCtx, hpCanvas, 1, hasPoiseBar ? 1 : undefined);
    const hpTex = new THREE.CanvasTexture(hpCanvas);
    hpTex.colorSpace = THREE.SRGBColorSpace;
    const hpSpriteMat = new THREE.SpriteMaterial({
      map: hpTex,
      transparent: true,
      depthTest: false,
    });
    const hpBarSprite = new THREE.Sprite(hpSpriteMat);
    hpBarSprite.position.set(0, 1.05 * baseScale + 1.03 * baseScale, 0);
    hpBarSprite.scale.set(isElite ? 1.55 : 1.25, hasPoiseBar ? 0.25 : 0.18, 1);
    hpBarSprite.visible = activeCamera === null || !enemyHud.hasLayer();
    root.add(hpBarSprite);

    scene.add(root);

    enemyHud.registerEnemyHud(id, {
      isElite,
      isBlademaster,
      hasPoiseBar,
      visibleInitially: activeCamera !== null,
    });

    const entity: EnemyEntity = {
      id,
      isElite,
      archetype,
      baseScale,
      root,
      bodyPivot,
      mantlePivot,
      armorMat,
      spikeMat,
      eyeMat,
      auraRing,
      eliteRing,
      eliteCrown,
      shieldGroup,
      shieldCoreMat,
      shieldFlashTimer: 0,
      staffPivot,
      staffOrbMat,
      bladePivotL,
      bladePivotR,
      extraMats,
      hpBarSprite,
      hp: maxHpForEntity,
      maxHp: maxHpForEntity,
      poise: maxPoiseForEntity,
      maxPoise: maxPoiseForEntity,
      staggerTimer: 0,
      stunTimer: 0,
      airY: 0,
      airVy: 0,
      alive: true,
      dying: false,
      deathTimer: 0,
      respawnTimer: 0,
      flashTimer: 0,
      vx: 0,
      vz: 0,
      phase: Math.random() * Math.PI * 2,
      attackCooldown: 0.4 + Math.random() * 0.4,
      telegraphTimer: 0,
      slowTimer: 0,
      attackState: 'none',
      stateTimer: 0,
      specialCooldown: 0.9 + Math.random() * 1.1,
      lockedDirX: 0,
      lockedDirZ: 1,
      dashHitDealt: false,
      slamTargetX: spawnX,
      slamTargetY: root.position.y,
      slamTargetZ: spawnZ,
      slamRadius: ENEMY_SLAM_RADIUS,
      slamTelegraph: null,
      lineTelegraph: null,
      patrolAnchorX: spawnX,
      patrolAnchorZ: spawnZ,
      patrolTargetX: spawnX,
      patrolTargetZ: spawnZ,
      patrolWaitTimer: 0.4 + Math.random() * 0.8,
      fallingOff: false,
      fallVy: 0,
      lastSafeX: spawnX,
      lastSafeY: root.position.y,
      lastSafeZ: spawnZ,
      noRespawn: waveOpts?.noRespawn,
      tag: waveOpts?.tag,
    };

    hpBarCanvases.set(entity, { canvas: hpCanvas, ctx: hpCtx, tex: hpTex });
    pickPatrolTarget(entity);
    return entity;
  }

  function spawnWave(
    centerX: number,
    centerZ: number,
    count: number,
    opts: {
      radius?: number;
      tag?: string;
      noRespawn?: boolean;
      eliteArchetype?: EnemyArchetype;
    } = {}
  ): EnemyEntity[] {
    const radius = opts.radius ?? 7.5;
    const spawned: EnemyEntity[] = [];
    const waveSupportRoles: readonly EnemyArchetype[] = [
      'ranged',
      'shielded',
      'dasher',
      'melee',
    ];
    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const dist = radius * (0.45 + Math.random() * 0.45);
      const sx = centerX + Math.cos(ang) * dist;
      const sz = centerZ + Math.sin(ang) * dist;
      const archetype: EnemyArchetype =
        i === 0
          ? opts.eliteArchetype ?? 'slammer'
          : waveSupportRoles[(i - 1) % waveSupportRoles.length];
      const en = createShadowFiend(nextEnemyId++, sx, sz, {
        tag: opts.tag,
        noRespawn: opts.noRespawn ?? true,
        isElite: i === 0,
        archetype,
      });
      resolveCollisions(en);
      spawnBurst(
        en.root.position.x,
        en.root.position.y + 0.9,
        en.root.position.z,
        i === 0 ? 0xfacc15 : activeMapConfig.crystalColor,
        i === 0 ? 16 : 10,
        4.5,
        0.4
      );
      enemies.push(en);
      spawned.push(en);
    }
    return spawned;
  }

  const spawnPool: ReadonlyArray<[number, number]> = options.spawnPoints ?? [
    [-6.2, -6.5],
    [7.2, -5.8],
    [0.4, -10.5],
    [-10.5, -1.2],
    [10.5, -1.2],
    [-4.8, -15.5],
    [5.8, -14.2],
    [0.0, -16.5],
  ];
  const targetEnemyCount = options.spawnPoints
    ? options.spawnPoints.length
    : Math.max(1, Math.floor(activeMapConfig.enemyCount));
  const eliteSpawnIndex = targetEnemyCount >= 3 ? 2 : 0;
  const initialMix: readonly EnemyArchetype[] = [
    'melee',
    'ranged',
    'slammer',
    'shielded',
    'dasher',
    'ranged',
    'shielded',
    'dasher',
  ];
  for (let i = 0; i < targetEnemyCount; i++) {
    let sx: number;
    let sz: number;
    if (i < spawnPool.length) {
      [sx, sz] = spawnPool[i];
    } else {
      const ang = (i / targetEnemyCount) * Math.PI * 2;
      sx = Math.cos(ang) * 13.5;
      sz = Math.sin(ang) * 13.5;
    }
    const isElite = i === eliteSpawnIndex;
    enemies.push(
      createShadowFiend(nextEnemyId++, sx, sz, {
        isElite,
        archetype: isElite ? 'slammer' : initialMix[i % initialMix.length],
      })
    );
  }

  // 在戰場的「懸崖邊緣／橋頭通道／高台」配置複合威脅守衛（擊退摔落懸崖可直接消滅）
  if (resolveWorldCollision) {
    const defaultCliffBridgePlacements: ReadonlyArray<{
      x: number;
      z: number;
      archetype: EnemyArchetype;
      isElite?: boolean;
    }> = [
      { x: -4.8, z: 43.0, archetype: 'dasher' },
      { x: -16.5, z: 6.2, archetype: 'ranged' },
      { x: 16.5, z: 17.8, archetype: 'melee' },
      { x: -4.4, z: -14.5, archetype: 'melee' },
      { x: 0.0, z: -21.5, archetype: 'dasher' },
      { x: -5.2, z: -32.2, archetype: 'ranged' },
      { x: 5.2, z: -32.2, archetype: 'shielded' },
    ];
    const placements = options.cliffPlacements ?? defaultCliffBridgePlacements;
    const bridgeCount = options.cliffPlacements
      ? placements.length
      : Math.min(
          placements.length,
          Math.max(5, Math.min(7, activeMapConfig.enemyCount - 1))
        );
    for (let i = 0; i < bridgeCount; i++) {
      const bp = placements[i];
      enemies.push(
        createShadowFiend(nextEnemyId++, bp.x, bp.z, {
          archetype: bp.archetype,
          isElite: bp.isElite,
          tag: 'cliff_bridge',
          noRespawn: true,
        })
      );
    }
  }

  function applyDamageToEnemy(
    en: EnemyEntity,
    hitbox: SwordHitbox,
    dx: number,
    dz: number,
    dist: number
  ): { killed: boolean; guardBroken: boolean } {
    const isStaggered = en.maxPoise > 0 && en.staggerTimer > 0;
    const isStunned = en.stunTimer > 0;
    const ex = en.root.position.x;
    const ez = en.root.position.z;

    // 計算攻擊來源相對於敵人正面的方向（供持盾型正面減傷與繞背完整傷害判定）
    const toSrcX = hitbox.origin.x - ex;
    const toSrcZ = hitbox.origin.z - ez;
    const toSrcLen = Math.hypot(toSrcX, toSrcZ);
    const srcNx = toSrcLen > 0.25 ? toSrcX / toSrcLen : -hitbox.forward.x;
    const srcNz = toSrcLen > 0.25 ? toSrcZ / toSrcLen : -hitbox.forward.z;
    const enemyFwdX = Math.sin(en.root.rotation.y);
    const enemyFwdZ = Math.cos(en.root.rotation.y);
    const frontDot = enemyFwdX * srcNx + enemyFwdZ * srcNz;

    const shieldBlocked =
      en.archetype === 'shielded' &&
      en.staggerTimer <= 0 &&
      en.stunTimer <= 0 &&
      frontDot > 0.3 &&
      !hitbox.isRadial;
    const isFlankOrBack = en.archetype === 'shielded' && !shieldBlocked;

    let dmgMultiplier = 1.0;
    if (isStaggered) {
      dmgMultiplier = 1.5;
    } else if (isStunned) {
      dmgMultiplier = 1.25;
    } else if (shieldBlocked) {
      dmgMultiplier = hitbox.isHeavyOrUlt ? 0.45 : 0.3;
    } else if (isFlankOrBack && frontDot < -0.35) {
      dmgMultiplier = 1.25; // 繞背命中持盾敵人額外傷害獎勵
    }

    if (
      hitbox.staggerOrBackstabMult &&
      hitbox.staggerOrBackstabMult > 1 &&
      (isStaggered || isStunned || frontDot < -0.25)
    ) {
      dmgMultiplier *= hitbox.staggerOrBackstabMult;
    }

    const finalDamage = Math.max(1, Math.round(hitbox.damage * dmgMultiplier));
    en.hp = Math.max(0, en.hp - finalDamage);

    const popupY = en.root.position.y + en.bodyPivot.position.y + 1.15 * en.baseScale;
    const popupVariant = hitbox.isCrit
      ? 'crit'
      : hitbox.isUlt
        ? 'ult'
        : shieldBlocked
          ? 'shield'
          : 'normal';
    spawnDamagePopup(ex, popupY, ez, finalDamage, popupVariant);

    const nx = dist > 0.01 ? dx / dist : hitbox.forward.x;
    const nz = dist > 0.01 ? dz / dist : hitbox.forward.z;
    const baseKnock = hitbox.comboStep === 3 ? 13.5 : 10.0;
    const knockPower = baseKnock * (hitbox.knockbackScale ?? 1);

    let guardBroken = false;
    const hasHyperArmor = en.maxPoise > 0 && en.poise > 0 && en.staggerTimer <= 0;

    if (hasHyperArmor) {
      // 霸體或舉盾期間不會輕易被普通攻擊打斷，依正面格擋或繞背計算削韌
      en.vx = nx * knockPower * (shieldBlocked ? 0.12 : 0.22);
      en.vz = nz * knockPower * (shieldBlocked ? 0.12 : 0.22);
      const basePoiseDmg = hitbox.poiseDamage ?? (hitbox.comboStep >= 3 ? 42 : 16);
      const stunBonusMult = hitbox.stunDuration && hitbox.stunDuration > 0 ? 1.35 : 1.0;
      const shieldMult = hitbox.shieldBreakMult ?? 1.0;
      const poiseDmg = shieldBlocked
        ? Math.max(4, Math.round(basePoiseDmg * 0.45 * shieldMult * stunBonusMult))
        : isFlankOrBack
          ? Math.round(basePoiseDmg * 2.2 * Math.max(1.0, shieldMult * 0.72) * stunBonusMult)
          : Math.round(
              basePoiseDmg * (en.isElite ? Math.max(1.0, shieldMult * 0.75) : 1.0) * stunBonusMult
            );
      en.poise = Math.max(0, en.poise - poiseDmg);

      if (shieldBlocked && en.shieldCoreMat) {
        en.shieldFlashTimer = 0.16;
        en.shieldCoreMat.emissive.setHex(0xfef08a);
        en.shieldCoreMat.emissiveIntensity = 5.2;
      }

      if (en.poise <= 0) {
        guardBroken = true;
        en.staggerTimer = Math.max(2.0, hitbox.stunDuration ?? 0);
        en.stunTimer = 0;
        en.attackState = 'none';
        en.stateTimer = 0;
        en.dashHitDealt = false;
        en.telegraphTimer = 0;
        clearEnemyTelegraphs(en);
        en.vx = nx * knockPower * 1.15;
        en.vz = nz * knockPower * 1.15;
        if (hitbox.knockup && hitbox.knockup > 0) {
          en.airVy = Math.max(en.airVy, hitbox.knockup * 0.85);
        }
        en.bodyPivot.scale.setScalar(en.baseScale);
        en.bodyPivot.position.z = 0;
        soundManager.playGuardBreak();
        spawnEnemyShockwave(ex, en.root.position.y, ez, 0xfacc15, 2.9);
        spawnBurst(ex, en.root.position.y + 1.25, ez, 0xfacc15, 20, 7.8, 0.46);
        spawnBreakPopup(ex, popupY + 0.28, ez);
      } else if (hitbox.knockup && hitbox.knockup > 0) {
        en.airVy = Math.max(en.airVy, hitbox.knockup * 0.25);
      }
    } else {
      en.vx = nx * knockPower;
      en.vz = nz * knockPower;
      en.telegraphTimer = 0;
      const shouldStun = Boolean(hitbox.stunDuration && hitbox.stunDuration > 0);
      const shouldLaunch = Boolean(hitbox.knockup && hitbox.knockup > 0);
      if (shouldLaunch && hitbox.knockup) {
        en.airVy = Math.max(en.airVy, hitbox.knockup);
      }
      if (shouldStun && hitbox.stunDuration) {
        en.stunTimer = Math.max(en.stunTimer, hitbox.stunDuration);
        spawnBurst(ex, en.root.position.y + 1.25, ez, 0xfacc15, 10, 5.2, 0.34);
      }
      if (
        shouldStun ||
        (shouldLaunch && (hitbox.knockup ?? 0) >= 5) ||
        en.attackState === 'dash_windup' ||
        en.attackState === 'dash_execute' ||
        en.attackState === 'ranged_windup'
      ) {
        if (en.attackState !== 'none') {
          en.attackState = 'none';
          en.stateTimer = 0;
          en.dashHitDealt = false;
          clearEnemyTelegraphs(en);
          en.bodyPivot.scale.setScalar(en.baseScale);
          en.bodyPivot.rotation.x = 0;
          en.bodyPivot.position.z = 0;
        }
      } else if (
        (en.attackState === 'slam_windup' || en.attackState === 'shield_bash_windup') &&
        hitbox.comboStep === 3
      ) {
        en.attackState = 'none';
        en.stateTimer = 0;
        clearEnemyTelegraphs(en);
        en.bodyPivot.scale.setScalar(en.baseScale);
        en.bodyPivot.rotation.x = 0;
      }
    }

    syncHpUi(en);

    if (hitbox.slowDuration && hitbox.slowDuration > 0) {
      en.slowTimer = Math.max(en.slowTimer, hitbox.slowDuration);
    }
    en.eyeMat.emissive.setHex(getBaseEyeColor(en));
    en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.2;
    en.auraRing.material.color.setHex(getBaseAuraColor(en));
    en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;

    if (shieldBlocked && !guardBroken) {
      // 盾牌格擋閃光與火花位置落在前方盾面
      spawnBurst(
        ex + enemyFwdX * 0.72,
        en.root.position.y + 1.05,
        ez + enemyFwdZ * 0.72,
        0xfbbf24,
        10,
        5.5,
        0.28
      );
    } else {
      // 有效命中閃白回饋
      en.flashTimer = 0.13;
      en.armorMat.emissive.setHex(0xffffff);
      en.armorMat.emissiveIntensity = 2.8;
      en.spikeMat.emissive.setHex(0xffffff);
      en.spikeMat.emissiveIntensity = 2.8;

      spawnBurst(
        ex,
        en.root.position.y + 1.05,
        ez,
        isStaggered || isFlankOrBack ? 0xfde047 : 0x7dd3fc,
        hitbox.comboStep === 3 ? 18 : 13,
        6.8,
        0.38
      );
    }

    soundManager.playHit();

    if (en.hp <= 0) {
      en.dying = true;
      en.deathTimer = 0.34;
      en.telegraphTimer = 0;
      en.staggerTimer = 0;
      en.stunTimer = 0;
      en.attackState = 'none';
      en.stateTimer = 0;
      en.dashHitDealt = false;
      clearEnemyTelegraphs(en);
      en.bodyPivot.rotation.set(0, 0, 0);
      en.bodyPivot.position.z = 0;
      enemyHud.setEnemyHudHidden(en.id, true);
      en.hpBarSprite.visible = false;

      spawnBurst(
        ex,
        en.root.position.y + 1.05,
        ez,
        en.isElite ? 0xfacc15 : getBaseAuraColor(en),
        en.isElite ? 26 : 18,
        7.8,
        0.58
      );
      spawnBurst(ex, en.root.position.y + 1.05, ez, 0x1e1b4b, 12, 5.0, 0.5);
      spawnDroppedShards(ex, ez, en.isElite);
      return { killed: true, guardBroken };
    }

    return { killed: false, guardBroken };
  }

  function checkSwordHits(
    swordHitbox: SwordHitbox | readonly SwordHitbox[]
  ): {
    didHit: boolean;
    didHeavyHit: boolean;
    didCritHit: boolean;
    didUltHit: boolean;
    didUltFinaleHit: boolean;
    hitCount: number;
    killedCount: number;
    eliteKilledCount: number;
    guardBrokenCount: number;
  } {
    const hitboxes: readonly SwordHitbox[] = Array.isArray(swordHitbox)
      ? swordHitbox
      : [swordHitbox];

    let didHit = false;
    let didHeavyHit = false;
    let didCritHit = false;
    let didUltHit = false;
    let didUltFinaleHit = false;
    let hitCount = 0;
    let killedCount = 0;
    let eliteKilledCount = 0;
    let guardBrokenCount = 0;

    for (let h = 0; h < hitboxes.length; h++) {
      const hb = hitboxes[h];
      if (!hb.active) continue;

      let hitSet = attackHitMap.get(hb.attackId);
      if (!hitSet) {
        if (attackHitMap.size > 64) {
          const oldestKey = attackHitMap.keys().next().value;
          if (oldestKey !== undefined) {
            attackHitMap.delete(oldestKey);
          }
        }
        hitSet = new Set<EnemyEntity>();
        attackHitMap.set(hb.attackId, hitSet);
      }

      for (let i = 0; i < enemies.length; i++) {
        if (!hb.active) break;
        const en = enemies[i];
        if (!en.alive || en.dying || en.fallingOff || hitSet.has(en)) continue;

        const ex = en.root.position.x;
        const ez = en.root.position.z;
        const dx = ex - hb.origin.x;
        const dz = ez - hb.origin.z;
        const dist = Math.hypot(dx, dz);

        const bladeDist = distanceToSegmentXZ(
          ex,
          ez,
          hb.bladeBase.x,
          hb.bladeBase.z,
          hb.bladeTip.x,
          hb.bladeTip.z
        );
        const dot =
          dist > 0.01 ? (dx * hb.forward.x + dz * hb.forward.z) / dist : 1;
        const hitByArc =
          hb.reach > 0 &&
          dist < hb.reach + (en.isElite ? 0.35 : 0) &&
          (hb.isRadial ? true : dot > -0.2);
        const hitByBlade = bladeDist < hb.radius + (en.isElite ? 0.78 : 0.55);

        if (hitByArc || hitByBlade) {
          hitSet.add(en);
          didHit = true;
          hitCount += 1;
          if (hb.isHeavyOrUlt) {
            didHeavyHit = true;
          }
          if (hb.isCrit) {
            didCritHit = true;
          }
          if (hb.isUlt) {
            didUltHit = true;
          }
          if (hb.isUltFinale) {
            didUltFinaleHit = true;
          }
          hb.onHit?.(ex, ez);
          const res = applyDamageToEnemy(en, hb, dx, dz, dist);
          if (res.guardBroken) {
            guardBrokenCount += 1;
          }
          if (res.killed) {
            killedCount += 1;
            if (en.isElite) {
              eliteKilledCount += 1;
            }
          }
        }
      }
    }

    return {
      didHit,
      didHeavyHit,
      didCritHit,
      didUltHit,
      didUltFinaleHit,
      hitCount,
      killedCount,
      eliteKilledCount,
      guardBrokenCount,
    };
  }

  function update(
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    camera?: THREE.Camera,
    playerInvulnerable = false,
    shardBonusMultiplier = 1.0,
    shardMagnetRadius = 3.2
  ): EnemyUpdateResult {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    if (camera) {
      activeCamera = camera;
    }
    currentShardBonusMultiplier = Math.max(1, shardBonusMultiplier);

    if (dt <= 0) {
      return {
        didHit: false,
        didHeavyHit: false,
        didCritHit: false,
        didUltHit: false,
        didUltFinaleHit: false,
        hitCount: 0,
        killedCount: 0,
        eliteKilledCount: 0,
        guardBrokenCount: 0,
        playerDamaged: 0,
        attackerPos: null,
        collectedShards: 0,
      };
    }
    elapsed += dt;

    // 1. 劍刃揮砍命中檢測
    const hitRes = checkSwordHits(swordHitbox);
    let playerDamaged = 0;
    let attackerPos: THREE.Vector3 | null = null;
    let ringOutKilledCount = 0;
    let ringOutEliteKilledCount = 0;

    const screenW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const screenH = typeof window !== 'undefined' ? window.innerHeight : 720;
    hudProjectionBatch.length = 0;

    // 2. 更新每隻怪物的死亡消散、重生、巡邏／追擊 AI 與血條 UI
    for (let i = 0; i < enemies.length; i++) {
      const en = enemies[i];

      // 擊落懸崖墜落演出：高速摔落至深淵並於安全邊緣結算碎片與擊殺
      if (en.fallingOff) {
        en.fallVy -= 26 * dt;
        en.root.position.x += en.vx * dt;
        en.root.position.z += en.vz * dt;
        en.root.position.y += en.fallVy * dt;
        const airDrag = Math.exp(-1.5 * dt);
        en.vx *= airDrag;
        en.vz *= airDrag;
        en.bodyPivot.rotation.x += 7.5 * dt;
        en.bodyPivot.rotation.z += 5.2 * dt;
        enemyHud.setEnemyHudHidden(en.id, true);
        en.hpBarSprite.visible = false;

        if (en.root.position.y < en.lastSafeY - 5.5) {
          en.fallingOff = false;
          en.hp = 0;
          en.dying = false;
          en.alive = false;
          en.root.visible = false;
          en.respawnTimer = en.noRespawn ? -1 : 3.5;
          en.vx = 0;
          en.vz = 0;
          en.stunTimer = 0;
          en.airY = 0;
          en.airVy = 0;
          clearEnemyTelegraphs(en);
          if (en.noRespawn) {
            enemyHud.removeEnemyHud(en.id);
          }
          en.bodyPivot.scale.setScalar(en.baseScale);
          en.bodyPivot.rotation.set(0, 0, 0);
          en.bodyPivot.position.z = 0;
          syncHpUi(en);
          spawnBurst(
            en.root.position.x,
            en.root.position.y + 0.5,
            en.root.position.z,
            en.isElite ? 0xfacc15 : getBaseAuraColor(en),
            16,
            6.2,
            0.45
          );
          spawnDroppedShards(en.lastSafeX, en.lastSafeZ, en.isElite);
          ringOutKilledCount += 1;
          if (en.isElite) {
            ringOutEliteKilledCount += 1;
          }
        }
        continue;
      }

      // 死亡消散演出
      if (en.dying) {
        en.deathTimer -= dt;
        const ratio = Math.max(0, en.deathTimer / 0.34);
        en.bodyPivot.scale.setScalar(Math.max(0.01, en.baseScale * ratio));
        en.bodyPivot.position.y = 1.05 * en.baseScale + (1 - ratio) * 0.65;
        en.mantlePivot.rotation.y += dt * 12;
        en.auraRing.material.opacity = 0.32 * ratio;

        if (Math.abs(en.vx) > 0.05 || Math.abs(en.vz) > 0.05) {
          en.root.position.x += en.vx * dt;
          en.root.position.z += en.vz * dt;
          const damp = Math.exp(-10 * dt);
          en.vx *= damp;
          en.vz *= damp;
        }

        if (en.deathTimer <= 0) {
          en.dying = false;
          en.alive = false;
          en.root.visible = false;
          en.respawnTimer = en.noRespawn ? -1 : 3.5;
          clearEnemyTelegraphs(en);
          if (en.noRespawn) {
            enemyHud.removeEnemyHud(en.id);
          } else {
            enemyHud.setEnemyHudHidden(en.id, true);
          }
          en.bodyPivot.scale.setScalar(en.baseScale);
          en.bodyPivot.rotation.set(0, 0, 0);
          en.bodyPivot.position.z = 0;
          en.airY = 0;
          en.airVy = 0;
          en.armorMat.emissive.copy(coreBaseEmissive);
          en.armorMat.emissiveIntensity = coreBaseEmissiveIntensity;
          en.spikeMat.emissive.setHex(0x000000);
          en.spikeMat.emissiveIntensity = 0;
          en.eyeMat.emissive.setHex(getBaseEyeColor(en));
          en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.2;
          en.auraRing.material.color.setHex(getBaseAuraColor(en));
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;
        }
        continue;
      }

      // 死亡等待重生（據點守衛或已壓制增援區不再重生）
      if (!en.alive) {
        if (
          en.noRespawn ||
          options.shouldSuppressRespawn?.(en.patrolAnchorX, en.patrolAnchorZ, en.tag)
        ) {
          en.noRespawn = true;
          enemyHud.removeEnemyHud(en.id);
          continue;
        }
        en.respawnTimer -= dt;
        if (en.respawnTimer <= 0) {
          const ang = Math.random() * Math.PI * 2;
          const dist = resolveWorldCollision ? 3.0 + Math.random() * 4.5 : 10.5 + Math.random() * 5.0;
          const baseX = resolveWorldCollision ? en.patrolAnchorX : playerPos.x;
          const baseZ = resolveWorldCollision ? en.patrolAnchorZ : playerPos.z;
          const sx = resolveWorldCollision
            ? baseX + Math.cos(ang) * dist
            : THREE.MathUtils.clamp(baseX + Math.cos(ang) * dist, -18, 18);
          const sz = resolveWorldCollision
            ? baseZ + Math.sin(ang) * dist
            : THREE.MathUtils.clamp(baseZ + Math.sin(ang) * dist, -18, 18);
          en.root.position.set(sx, sampleGroundY(sx, sz), sz);
          if (resolveWorldCollision) {
            resolveWorldCollision(en.root.position, 0.58);
            en.root.position.y = sampleGroundY(en.root.position.x, en.root.position.z);
          }
          if (!resolveWorldCollision) {
            en.patrolAnchorX = sx;
            en.patrolAnchorZ = sz;
          }
          pickPatrolTarget(en);

          en.hp = en.maxHp;
          en.poise = en.maxPoise;
          en.staggerTimer = 0;
          en.stunTimer = 0;
          en.airY = 0;
          en.airVy = 0;
          syncHpUi(en);
          enemyHud.setEnemyHudHidden(en.id, false);
          en.vx = 0;
          en.vz = 0;
          en.fallingOff = false;
          en.fallVy = 0;
          en.lastSafeX = en.root.position.x;
          en.lastSafeY = en.root.position.y;
          en.lastSafeZ = en.root.position.z;
          en.flashTimer = 0;
          en.shieldFlashTimer = 0;
          en.telegraphTimer = 0;
          en.slowTimer = 0;
          en.attackState = 'none';
          en.stateTimer = 0;
          en.specialCooldown = 1.0 + Math.random() * 1.0;
          en.dashHitDealt = false;
          clearEnemyTelegraphs(en);
          en.attackCooldown = 0.6;
          en.eyeMat.emissive.setHex(getBaseEyeColor(en));
          en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.2;
          en.auraRing.material.color.setHex(getBaseAuraColor(en));
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;
          en.bodyPivot.scale.setScalar(en.baseScale);
          en.bodyPivot.rotation.set(0, 0, 0);
          en.bodyPivot.position.z = 0;
          en.alive = true;
          en.root.visible = true;
          spawnBurst(
            en.root.position.x,
            en.root.position.y + 0.9,
            en.root.position.z,
            getBaseAuraColor(en),
            12,
            4.5,
            0.4
          );
        }
        continue;
      }

      // 閃光計時歸位（涵蓋受擊閃白、格擋盾光與攻擊紅光閃爍）
      if (en.shieldFlashTimer > 0) {
        en.shieldFlashTimer = Math.max(0, en.shieldFlashTimer - dt);
        if (en.shieldFlashTimer <= 0 && en.shieldCoreMat) {
          en.shieldCoreMat.emissive.setHex(0xf59e0b);
          en.shieldCoreMat.emissiveIntensity = 2.1;
        }
      }
      if (en.flashTimer > 0) {
        en.flashTimer -= dt;
        if (en.flashTimer <= 0) {
          en.armorMat.emissive.setHex(
            en.archetype === 'blademaster'
              ? 0x9f1239
              : en.isElite
                ? 0x6b21a8
                : en.archetype === 'ranged'
                  ? 0x9a3412
                  : coreBaseEmissive.getHex()
          );
          en.armorMat.emissiveIntensity =
            en.archetype === 'blademaster'
              ? 1.45
              : en.isElite
                ? 1.55
                : coreBaseEmissiveIntensity;
          en.spikeMat.emissive.setHex(0x000000);
          en.spikeMat.emissiveIntensity = 0;
          en.eyeMat.emissive.setHex(getBaseEyeColor(en));
          en.eyeMat.emissiveIntensity = en.isElite ? 4.4 : 3.2;
          en.auraRing.material.color.setHex(getBaseAuraColor(en));
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;
        }
      }

      if (en.slowTimer > 0) {
        en.slowTimer = Math.max(0, en.slowTimer - dt);
      }
      if (en.attackCooldown > 0) {
        en.attackCooldown = Math.max(0, en.attackCooldown - dt);
      }
      if (en.specialCooldown > 0) {
        en.specialCooldown = Math.max(0, en.specialCooldown - dt);
      }

      // 懸浮呼吸與暗影披風／精英暗紫金光環／盾牌／法杖／月影雙刀動畫
      en.mantlePivot.rotation.y += dt * (en.attackState === 'none' ? 1.4 : 4.2);
      if (en.eliteCrown) {
        en.eliteCrown.rotation.z += dt * 1.8;
      }
      if (en.eliteRing) {
        en.eliteRing.rotation.z -= dt * 1.25;
      }
      if (en.bladePivotL && en.bladePivotR) {
        if (en.attackState === 'blademaster_slash_windup') {
          en.bladePivotL.rotation.set(-1.15, 0.52, -0.78);
          en.bladePivotR.rotation.set(-1.15, -0.52, 0.78);
        } else if (en.attackState === 'blademaster_slash_execute') {
          en.bladePivotL.rotation.set(0.85, -0.72, 0.45);
          en.bladePivotR.rotation.set(0.85, 0.72, -0.45);
        } else {
          const bladeSway = Math.sin(elapsed * 4.0 + en.phase) * 0.08;
          en.bladePivotL.rotation.x = THREE.MathUtils.lerp(en.bladePivotL.rotation.x, -0.72 + bladeSway, 10 * dt);
          en.bladePivotL.rotation.y = THREE.MathUtils.lerp(en.bladePivotL.rotation.y, 0.28, 10 * dt);
          en.bladePivotL.rotation.z = THREE.MathUtils.lerp(en.bladePivotL.rotation.z, -0.45, 10 * dt);
          en.bladePivotR.rotation.x = THREE.MathUtils.lerp(en.bladePivotR.rotation.x, -0.72 - bladeSway, 10 * dt);
          en.bladePivotR.rotation.y = THREE.MathUtils.lerp(en.bladePivotR.rotation.y, -0.28, 10 * dt);
          en.bladePivotR.rotation.z = THREE.MathUtils.lerp(en.bladePivotR.rotation.z, 0.45, 10 * dt);
        }
      }
      if (en.shieldGroup) {
        const targetShieldRotY = en.staggerTimer > 0 ? 0.95 : 0;
        const targetShieldRotZ = en.staggerTimer > 0 ? -0.55 : 0;
        const targetShieldZ = en.attackState === 'shield_bash_windup' ? 0.82 : 0.66;
        en.shieldGroup.rotation.y = THREE.MathUtils.lerp(
          en.shieldGroup.rotation.y,
          targetShieldRotY,
          10 * dt
        );
        en.shieldGroup.rotation.z = THREE.MathUtils.lerp(
          en.shieldGroup.rotation.z,
          targetShieldRotZ,
          10 * dt
        );
        en.shieldGroup.position.z = THREE.MathUtils.lerp(
          en.shieldGroup.position.z,
          targetShieldZ,
          10 * dt
        );
      }
      if (en.staffPivot) {
        en.staffPivot.position.y = 0.08 + Math.sin(elapsed * 3.4 + en.phase) * 0.09;
        en.staffPivot.rotation.z = Math.sin(elapsed * 1.8 + en.phase) * 0.1;
        if (en.staffOrbMat && en.attackState !== 'ranged_windup') {
          en.staffOrbMat.emissive.setHex(0xf97316);
          en.staffOrbMat.emissiveIntensity = 2.6 + Math.sin(elapsed * 4.2 + en.phase) * 0.5;
        }
      }

      const dx = playerPos.x - en.root.position.x;
      const dz = playerPos.z - en.root.position.z;
      const dist = Math.hypot(dx, dz);
      const aggroRange = en.archetype === 'ranged' ? 21.0 : 16.5;

      if (en.airY > 0 || en.airVy > 0) {
        en.airVy -= 25 * dt;
        en.airY += en.airVy * dt;
        if (en.airY <= 0) {
          en.airY = 0;
          en.airVy = 0;
        }
      }

      if (en.staggerTimer > 0) {
        // 破防 2 秒大硬直：無法移動／攻擊，承受 1.5 倍易傷
        en.staggerTimer = Math.max(0, en.staggerTimer - dt);
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(en.bodyPivot.rotation.x, 0.36, 12 * dt);
        en.bodyPivot.rotation.z = THREE.MathUtils.lerp(en.bodyPivot.rotation.z, 0, 12 * dt);
        en.bodyPivot.position.y = 0.84 * en.baseScale;
        en.bodyPivot.position.z = 0;
        if (en.flashTimer <= 0) {
          en.eyeMat.emissive.setHex(0xfacc15);
          en.eyeMat.emissiveIntensity = 2.0 + Math.sin(elapsed * 18) * 1.2;
          en.auraRing.material.color.setHex(0xfacc15);
          en.auraRing.material.opacity = 0.72;
        }
        if (en.staggerTimer <= 0) {
          en.poise = en.maxPoise;
          en.bodyPivot.rotation.x = 0;
          en.auraRing.material.color.setHex(getBaseAuraColor(en));
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;
          syncHpUi(en);
        }
      } else if (en.stunTimer > 0) {
        // C3 末段震暈硬直：暈眩期間無法移動與攻擊，承受 1.25 倍易傷
        en.stunTimer = Math.max(0, en.stunTimer - dt);
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(en.bodyPivot.rotation.x, 0.24, 12 * dt);
        en.bodyPivot.rotation.z = Math.sin(elapsed * 18 + en.phase) * 0.16;
        en.bodyPivot.position.y = 0.92 * en.baseScale;
        en.bodyPivot.position.z = 0;
        if (en.flashTimer <= 0) {
          en.eyeMat.emissive.setHex(0xfacc15);
          en.eyeMat.emissiveIntensity = 2.2 + Math.sin(elapsed * 20) * 1.3;
          en.auraRing.material.color.setHex(0xfacc15);
          en.auraRing.material.opacity = 0.68;
        }
        if (en.stunTimer <= 0) {
          en.bodyPivot.rotation.x = 0;
          en.bodyPivot.rotation.z = 0;
          en.auraRing.material.color.setHex(getBaseAuraColor(en));
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;
        }
      } else if (en.attackState === 'dash_windup') {
        // 衝鋒型蓄力：鎖定直線路徑並在地面動態填充紅色衝鋒預警帶
        en.stateTimer -= dt;
        const p = 1 - Math.max(0, en.stateTimer) / ENEMY_DASH_WINDUP_TIME;
        en.bodyPivot.position.y = 1.05 * en.baseScale - Math.sin(p * Math.PI * 0.5) * 0.24;
        en.bodyPivot.position.z = -p * 0.34;
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(0, -0.34, p);
        en.bodyPivot.scale.set(
          en.baseScale * (1 + p * 0.14),
          en.baseScale * (1 - p * 0.18),
          en.baseScale * (1 + p * 0.16)
        );
        if (en.lineTelegraph) {
          en.lineTelegraph.fillStrip.scale.z = Math.max(0.05, p * en.lineTelegraph.length);
          en.lineTelegraph.fillStrip.material.opacity = 0.36 + p * 0.38;
          en.lineTelegraph.borderLeft.material.opacity = 0.72 + Math.sin(p * Math.PI * 8) * 0.22;
          en.lineTelegraph.borderRight.material.opacity = en.lineTelegraph.borderLeft.material.opacity;
        }
        if (en.flashTimer <= 0) {
          en.armorMat.emissive.setHex(0xef4444);
          en.armorMat.emissiveIntensity = 1.4 + p * 2.4;
          en.eyeMat.emissive.setHex(0xff1e42);
          en.eyeMat.emissiveIntensity = 5.5 + p * 2.5;
          en.auraRing.material.color.setHex(0xef4444);
          en.auraRing.material.opacity = 0.55 + p * 0.35;
        }

        if (en.stateTimer <= 0) {
          clearEnemyLineTelegraph(en);
          en.attackState = 'dash_execute';
          en.stateTimer = ENEMY_DASH_EXECUTE_TIME;
          en.dashHitDealt = false;
          en.bodyPivot.position.z = 0;
          en.bodyPivot.scale.set(
            en.baseScale * 0.88,
            en.baseScale * 0.9,
            en.baseScale * 1.28
          );
          en.bodyPivot.rotation.x = 0.28;
          spawnBurst(
            en.root.position.x,
            en.root.position.y + 0.9,
            en.root.position.z,
            0xef4444,
            10,
            5.5,
            0.3
          );
          soundManager.playDodge();
        }
      } else if (en.attackState === 'dash_execute') {
        // 高速直線突進衝鋒，路徑命中玩家造成傷害與擊退
        en.stateTimer -= dt;
        const dashSpeed = en.slowTimer > 0 ? ENEMY_DASH_SPEED * 0.66 : ENEMY_DASH_SPEED;
        en.root.position.x += en.lockedDirX * dashSpeed * dt;
        en.root.position.z += en.lockedDirZ * dashSpeed * dt;

        if (Math.random() < 0.7) {
          spawnBurst(
            en.root.position.x - en.lockedDirX * 0.3,
            en.root.position.y + 0.85,
            en.root.position.z - en.lockedDirZ * 0.3,
            0xff2a3c,
            1,
            2.6,
            0.22
          );
        }

        if (
          !en.dashHitDealt &&
          !playerInvulnerable &&
          dist < 1.38 &&
          playerPos.y - en.root.position.y < 0.95
        ) {
          en.dashHitDealt = true;
          playerDamaged += Math.round(enemyAttackDamage * 1.2);
          if (!attackerPos) {
            attackerPos = en.root.position.clone();
          }
          spawnBurst(
            playerPos.x,
            playerPos.y + 0.85,
            playerPos.z,
            0xef4444,
            10,
            5.0,
            0.32
          );
        }

        if (en.stateTimer <= 0) {
          en.attackState = 'none';
          en.stateTimer = 0;
          en.attackCooldown = 1.15;
          en.vx = en.lockedDirX * 3.4;
          en.vz = en.lockedDirZ * 3.4;
          en.bodyPivot.scale.setScalar(en.baseScale);
          en.bodyPivot.rotation.x = 0;
          if (en.flashTimer <= 0) {
            en.armorMat.emissive.copy(coreBaseEmissive);
            en.armorMat.emissiveIntensity = coreBaseEmissiveIntensity;
            en.eyeMat.emissive.setHex(getBaseEyeColor(en));
            en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.2;
            en.auraRing.material.color.setHex(getBaseAuraColor(en));
            en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;
          }
        }
      } else if (en.attackState === 'blademaster_slash_windup') {
        // 月影劍衛蓄力拔刀：鎖定直線斬擊路徑並在地面填充緋紅預警帶
        en.stateTimer -= dt;
        const p = 1 - Math.max(0, en.stateTimer) / ENEMY_BLADEMASTER_WINDUP_TIME;
        en.bodyPivot.position.y = 1.05 * en.baseScale - Math.sin(p * Math.PI * 0.5) * 0.28;
        en.bodyPivot.position.z = -p * 0.38;
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(0, -0.38, p);
        if (en.lineTelegraph) {
          en.lineTelegraph.fillStrip.scale.z = Math.max(0.05, p * en.lineTelegraph.length);
          en.lineTelegraph.fillStrip.material.opacity = 0.38 + p * 0.42;
          en.lineTelegraph.borderLeft.material.opacity = 0.78 + Math.sin(p * Math.PI * 10) * 0.2;
          en.lineTelegraph.borderRight.material.opacity = en.lineTelegraph.borderLeft.material.opacity;
        }
        if (en.flashTimer <= 0) {
          en.armorMat.emissive.setHex(0xe11d48);
          en.armorMat.emissiveIntensity = 1.8 + p * 2.8;
          en.eyeMat.emissive.setHex(0xffe4e6);
          en.eyeMat.emissiveIntensity = 5.6 + p * 2.8;
          en.auraRing.material.color.setHex(0xe11d48);
          en.auraRing.material.opacity = 0.62 + p * 0.34;
        }

        if (en.stateTimer <= 0) {
          clearEnemyLineTelegraph(en);
          en.attackState = 'blademaster_slash_execute';
          en.stateTimer = ENEMY_BLADEMASTER_EXECUTE_TIME;
          en.dashHitDealt = false;
          en.bodyPivot.position.z = 0;
          en.bodyPivot.rotation.x = 0.34;
          spawnBurst(
            en.root.position.x,
            en.root.position.y + 0.95,
            en.root.position.z,
            0xe11d48,
            14,
            6.5,
            0.34
          );
          soundManager.playKatanaDraw();
        }
      } else if (en.attackState === 'blademaster_slash_execute') {
        // 月影劍衛高速突進交叉雙斬
        en.stateTimer -= dt;
        const dashSpeed =
          en.slowTimer > 0 ? ENEMY_BLADEMASTER_DASH_SPEED * 0.68 : ENEMY_BLADEMASTER_DASH_SPEED;
        en.root.position.x += en.lockedDirX * dashSpeed * dt;
        en.root.position.z += en.lockedDirZ * dashSpeed * dt;

        if (Math.random() < 0.85) {
          spawnBurst(
            en.root.position.x - en.lockedDirX * 0.35,
            en.root.position.y + 0.9,
            en.root.position.z - en.lockedDirZ * 0.35,
            Math.random() < 0.5 ? 0xe11d48 : 0x7dd3fc,
            2,
            3.2,
            0.22
          );
        }

        if (
          !en.dashHitDealt &&
          !playerInvulnerable &&
          dist < 1.85 &&
          playerPos.y - en.root.position.y < 1.05
        ) {
          en.dashHitDealt = true;
          playerDamaged += Math.round(enemyAttackDamage * 1.45);
          if (!attackerPos) {
            attackerPos = en.root.position.clone();
          }
          spawnEnemyShockwave(
            playerPos.x,
            sampleGroundY(playerPos.x, playerPos.z),
            playerPos.z,
            0xe11d48,
            2.6
          );
          spawnBurst(playerPos.x, playerPos.y + 0.9, playerPos.z, 0xfb7185, 14, 5.8, 0.34);
          soundManager.playKatanaSlash(3);
        }

        if (en.stateTimer <= 0) {
          en.attackState = 'none';
          en.stateTimer = 0;
          en.attackCooldown = 0.85;
          en.vx = en.lockedDirX * 3.8;
          en.vz = en.lockedDirZ * 3.8;
          en.bodyPivot.rotation.x = 0;
          if (en.flashTimer <= 0) {
            en.armorMat.emissive.setHex(0x9f1239);
            en.armorMat.emissiveIntensity = 1.45;
            en.eyeMat.emissive.setHex(getBaseEyeColor(en));
            en.eyeMat.emissiveIntensity = 4.4;
            en.auraRing.material.color.setHex(getBaseAuraColor(en));
            en.auraRing.material.opacity = 0.54;
          }
        }
      } else if (en.attackState === 'ranged_windup') {
        // 遠程投射蓄力：前半段微幅追蹤瞄準、末段鎖定射線並填滿地面警示軌跡
        en.stateTimer -= dt;
        const p = 1 - Math.max(0, en.stateTimer) / ENEMY_RANGED_WINDUP_TIME;
        if (en.stateTimer > ENEMY_RANGED_LOCK_WINDOW && dist > 0.1) {
          const aimX = dx / dist;
          const aimZ = dz / dist;
          en.lockedDirX = THREE.MathUtils.lerp(en.lockedDirX, aimX, 9 * dt);
          en.lockedDirZ = THREE.MathUtils.lerp(en.lockedDirZ, aimZ, 9 * dt);
          const nLen = Math.hypot(en.lockedDirX, en.lockedDirZ) || 1;
          en.lockedDirX /= nLen;
          en.lockedDirZ /= nLen;
          en.root.rotation.y = Math.atan2(en.lockedDirX, en.lockedDirZ);
          updateEnemyLineTelegraphTransform(en, en.lockedDirX, en.lockedDirZ);
        }

        en.bodyPivot.position.y = 1.05 * en.baseScale + Math.sin(p * Math.PI) * 0.22;
        if (en.staffOrbMat) {
          en.staffOrbMat.emissive.setHex(p > 0.6 ? 0xef4444 : 0xf97316);
          en.staffOrbMat.emissiveIntensity = 3.2 + p * 4.5;
        }
        if (en.lineTelegraph) {
          en.lineTelegraph.fillStrip.scale.z = Math.max(0.05, p * en.lineTelegraph.length);
          en.lineTelegraph.fillStrip.material.opacity = 0.3 + p * 0.42;
          en.lineTelegraph.originRing.rotation.z += dt * 4.2;
        }
        if (en.flashTimer <= 0) {
          en.eyeMat.emissive.setHex(0xf97316);
          en.eyeMat.emissiveIntensity = 4.5 + p * 3.5;
          en.auraRing.material.color.setHex(0xf97316);
          en.auraRing.material.opacity = 0.55 + p * 0.35;
        }

        if (en.stateTimer <= 0) {
          clearEnemyLineTelegraph(en);
          en.attackState = 'none';
          en.stateTimer = 0;
          en.attackCooldown = 1.1;

          const launchX = en.root.position.x + en.lockedDirX * 0.72;
          const launchZ = en.root.position.z + en.lockedDirZ * 0.72;
          const launchY = en.root.position.y + 1.05;
          spawnEnemyProjectile(
            en.id,
            launchX,
            launchY,
            launchZ,
            en.lockedDirX,
            en.lockedDirZ,
            Math.round(enemyAttackDamage * 0.95)
          );
          spawnBurst(launchX, launchY, launchZ, 0xf97316, 10, 4.6, 0.3);
          soundManager.playMagicCast();
        }
      } else if (en.attackState === 'slam_windup' || en.attackState === 'shield_bash_windup') {
        // 重裝砸地 / 持盾重擊蓄力：地面紅色/橘紅預警圈動態填滿
        const windupDur =
          en.attackState === 'shield_bash_windup'
            ? ENEMY_SHIELD_BASH_WINDUP_TIME
            : ENEMY_SLAM_WINDUP_TIME;
        const isBash = en.attackState === 'shield_bash_windup';
        en.stateTimer -= dt;
        const p = 1 - Math.max(0, en.stateTimer) / windupDur;
        en.bodyPivot.position.y =
          1.05 * en.baseScale + Math.sin(p * Math.PI * 0.5) * (isBash ? 0.32 : 0.95);
        en.bodyPivot.rotation.x = (isBash ? -0.18 : -0.35) * p;

        if (en.slamTelegraph) {
          const fillScale = Math.max(0.01, p);
          en.slamTelegraph.fillCircle.scale.set(fillScale, fillScale, 1);
          en.slamTelegraph.fillCircle.material.opacity = 0.32 + p * 0.28;
          en.slamTelegraph.outerRing.material.opacity = 0.78 + Math.sin(p * Math.PI * 8) * 0.16;
        }
        if (en.flashTimer <= 0) {
          const warnHex = isBash ? 0xf97316 : 0xef4444;
          en.armorMat.emissive.setHex(warnHex);
          en.armorMat.emissiveIntensity = 1.5 + p * 2.5;
          en.eyeMat.emissive.setHex(0xff1e42);
          en.eyeMat.emissiveIntensity = 5.5 + p * 2.5;
          en.auraRing.material.color.setHex(warnHex);
          en.auraRing.material.opacity = 0.55 + p * 0.35;
        }

        if (en.stateTimer <= 0) {
          const impactRadius = en.slamRadius;
          clearEnemySlamTelegraph(en);
          en.attackState = 'none';
          en.stateTimer = 0;
          en.attackCooldown = isBash ? 1.2 : 1.35;

          en.root.position.x = THREE.MathUtils.lerp(en.root.position.x, en.slamTargetX, 0.45);
          en.root.position.z = THREE.MathUtils.lerp(en.root.position.z, en.slamTargetZ, 0.45);
          en.bodyPivot.position.y = 0.78 * en.baseScale;
          en.bodyPivot.rotation.x = 0.25;
          en.flashTimer = 0.24;
          en.armorMat.emissive.setHex(isBash ? 0xf97316 : 0xef4444);
          en.armorMat.emissiveIntensity = 3.2;

          spawnEnemyShockwave(
            en.slamTargetX,
            en.slamTargetY,
            en.slamTargetZ,
            isBash ? 0xf97316 : 0xef4444,
            impactRadius * 1.06
          );
          spawnBurst(
            en.slamTargetX,
            en.slamTargetY + 0.3,
            en.slamTargetZ,
            isBash ? 0xfb923c : 0xff2a3c,
            isBash ? 14 : 18,
            isBash ? 6.4 : 7.4,
            0.42
          );
          soundManager.playBossSlam();

          const slamDist = Math.hypot(playerPos.x - en.slamTargetX, playerPos.z - en.slamTargetZ);
          if (
            !playerInvulnerable &&
            slamDist <= impactRadius &&
            playerPos.y - en.slamTargetY < 1.15
          ) {
            const mult = isBash ? 1.3 : en.isElite ? 1.8 : 1.55;
            playerDamaged += Math.round(enemyAttackDamage * mult);
            if (!attackerPos) {
              attackerPos = new THREE.Vector3(en.slamTargetX, en.slamTargetY, en.slamTargetZ);
            }
          }
        }
      } else if (dist < aggroRange) {
        // 一般追擊 / 站位走位 + 特殊攻擊觸發 + 近戰普通揮擊
        en.bodyPivot.position.y =
          1.05 * en.baseScale + Math.sin(elapsed * 2.6 + en.phase) * 0.16;
        en.bodyPivot.position.z = THREE.MathUtils.lerp(en.bodyPivot.position.z, 0, 10 * dt);
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(en.bodyPivot.rotation.x, 0, 10 * dt);
        en.bodyPivot.rotation.z = THREE.MathUtils.lerp(en.bodyPivot.rotation.z, 0, 10 * dt);
        const curS = en.bodyPivot.scale.x;
        if (Math.abs(curS - en.baseScale) > 0.005) {
          const nextS = THREE.MathUtils.lerp(curS, en.baseScale, 10 * dt);
          en.bodyPivot.scale.setScalar(nextS);
        }

        const dirX = dist > 0.05 ? dx / dist : Math.sin(en.root.rotation.y);
        const dirZ = dist > 0.05 ? dz / dist : Math.cos(en.root.rotation.y);
        if (dist > 0.05) {
          const targetYaw = Math.atan2(dx, dz);
          // 持盾型轉向速度較慢，鼓勵玩家側翼或繞背進攻
          const turnRate = en.archetype === 'shielded' ? 1.65 : 6.0;
          en.root.rotation.y = lerpAngle(en.root.rotation.y, targetYaw, 1 - Math.exp(-turnRate * dt));
        }

        if (en.archetype === 'ranged') {
          const slowScale = en.slowTimer > 0 ? 0.45 : 1.0;
          if (dist > 12.5) {
            en.root.position.x += dirX * 2.0 * slowScale * dt;
            en.root.position.z += dirZ * 2.0 * slowScale * dt;
          } else if (dist < 5.2) {
            en.root.position.x -= dirX * 1.65 * slowScale * dt;
            en.root.position.z -= dirZ * 1.65 * slowScale * dt;
          } else {
            const strafe = Math.sin(elapsed * 1.35 + en.phase) * 1.25 * slowScale;
            en.root.position.x += -dirZ * strafe * dt;
            en.root.position.z += dirX * strafe * dt;
          }
        } else if (dist > 1.15) {
          const baseChase =
            en.archetype === 'blademaster'
              ? 3.25
              : en.archetype === 'dasher'
                ? 2.65
                : en.archetype === 'slammer'
                  ? 2.05
                  : en.archetype === 'shielded'
                    ? 1.78
                    : 2.35;
          const chaseSpeed = en.slowTimer > 0 ? baseChase * 0.45 : baseChase;
          en.root.position.x += dirX * chaseSpeed * dt;
          en.root.position.z += dirZ * chaseSpeed * dt;
        }

        if (
          en.archetype === 'blademaster' &&
          en.specialCooldown <= 0 &&
          dist >= 2.1 &&
          dist <= 10.2
        ) {
          // 月影劍衛精英：高速居合拔刀直線斬預警
          en.attackState = 'blademaster_slash_windup';
          en.stateTimer = ENEMY_BLADEMASTER_WINDUP_TIME;
          en.specialCooldown = ENEMY_BLADEMASTER_COOLDOWN + Math.random() * 0.6;
          en.lockedDirX = dirX;
          en.lockedDirZ = dirZ;
          en.root.rotation.y = Math.atan2(dirX, dirZ);
          en.vx = 0;
          en.vz = 0;
          spawnEnemyLineTelegraph(
            en,
            dirX,
            dirZ,
            ENEMY_BLADEMASTER_LENGTH,
            ENEMY_BLADEMASTER_LANE_WIDTH,
            0xe11d48,
            0xfde047
          );
          spawnBurst(en.root.position.x, en.root.position.y + 0.95, en.root.position.z, 0xe11d48, 8, 4.0, 0.28);
        } else if (
          en.archetype === 'ranged' &&
          en.specialCooldown <= 0 &&
          dist >= 3.8 &&
          dist <= 17.5
        ) {
          // 遠程投射型蓄力 + 地面橘紅瞄準警示線
          en.attackState = 'ranged_windup';
          en.stateTimer = ENEMY_RANGED_WINDUP_TIME;
          en.specialCooldown = ENEMY_RANGED_COOLDOWN + Math.random() * 0.8;
          en.lockedDirX = dirX;
          en.lockedDirZ = dirZ;
          en.root.rotation.y = Math.atan2(dirX, dirZ);
          en.vx = 0;
          en.vz = 0;
          spawnEnemyLineTelegraph(
            en,
            dirX,
            dirZ,
            ENEMY_PROJECTILE_RANGE,
            0.64,
            0xf97316,
            0xfef08a
          );
        } else if (
          en.archetype === 'dasher' &&
          en.specialCooldown <= 0 &&
          dist >= 2.8 &&
          dist <= 9.5
        ) {
          // 衝鋒型前搖 + 地面紅色直線衝鋒警示帶
          en.attackState = 'dash_windup';
          en.stateTimer = ENEMY_DASH_WINDUP_TIME;
          en.specialCooldown = ENEMY_DASH_COOLDOWN + Math.random() * 0.8;
          en.lockedDirX = dirX;
          en.lockedDirZ = dirZ;
          en.root.rotation.y = Math.atan2(dirX, dirZ);
          en.vx = 0;
          en.vz = 0;
          spawnEnemyLineTelegraph(
            en,
            dirX,
            dirZ,
            ENEMY_DASH_SPEED * ENEMY_DASH_EXECUTE_TIME + 0.5,
            ENEMY_DASH_LANE_WIDTH,
            0xef4444,
            0xff4d6d
          );
          spawnBurst(
            en.root.position.x,
            en.root.position.y + 0.9,
            en.root.position.z,
            0xef4444,
            6,
            3.5,
            0.3
          );
        } else if (
          en.archetype === 'shielded' &&
          en.specialCooldown <= 0 &&
          dist <= 3.1
        ) {
          // 持盾重擊前搖 + 前方地面橘紅圓圈預警
          en.attackState = 'shield_bash_windup';
          en.stateTimer = ENEMY_SHIELD_BASH_WINDUP_TIME;
          en.specialCooldown = ENEMY_SHIELD_BASH_COOLDOWN + Math.random() * 0.8;
          const fwdX = Math.sin(en.root.rotation.y);
          const fwdZ = Math.cos(en.root.rotation.y);
          _tmpSlamPos.set(
            en.root.position.x + fwdX * 1.15,
            en.root.position.y,
            en.root.position.z + fwdZ * 1.15
          );
          if (resolveWorldCollision) {
            resolveWorldCollision(_tmpSlamPos, 0.75);
          }
          en.slamTargetX = _tmpSlamPos.x;
          en.slamTargetZ = _tmpSlamPos.z;
          en.slamTargetY = sampleGroundY(en.slamTargetX, en.slamTargetZ);
          en.vx = 0;
          en.vz = 0;
          spawnEnemySlamTelegraph(
            en,
            en.slamTargetX,
            en.slamTargetY,
            en.slamTargetZ,
            ENEMY_SHIELD_BASH_RADIUS,
            0xf97316
          );
        } else if (
          en.archetype === 'slammer' &&
          en.specialCooldown <= 0 &&
          dist <= 4.3
        ) {
          // 重裝砸地蓄力 (0.85s) 並生成地面紅圈預警
          en.attackState = 'slam_windup';
          en.stateTimer = ENEMY_SLAM_WINDUP_TIME;
          en.specialCooldown = ENEMY_SLAM_COOLDOWN + Math.random() * 0.9;
          const reach = Math.min(dist, 2.3);
          _tmpSlamPos.set(
            en.root.position.x + dirX * reach,
            en.root.position.y,
            en.root.position.z + dirZ * reach
          );
          if (resolveWorldCollision) {
            resolveWorldCollision(_tmpSlamPos, 0.85);
          }
          en.slamTargetX = _tmpSlamPos.x;
          en.slamTargetZ = _tmpSlamPos.z;
          en.slamTargetY = sampleGroundY(en.slamTargetX, en.slamTargetZ);
          en.root.rotation.y = Math.atan2(dirX, dirZ);
          en.vx = 0;
          en.vz = 0;
          spawnEnemySlamTelegraph(
            en,
            en.slamTargetX,
            en.slamTargetY,
            en.slamTargetZ,
            ENEMY_SLAM_RADIUS,
            0xef4444
          );
        } else if (en.archetype !== 'ranged' && dist < (en.archetype === 'blademaster' ? 1.65 : 1.35)) {
          if (en.attackCooldown > 0 && en.attackCooldown <= 0.25 && en.flashTimer <= 0) {
            en.eyeMat.emissiveIntensity = 5.2;
            en.auraRing.material.opacity = 0.62;
          }

          if (en.attackCooldown <= 0) {
            en.attackCooldown =
              en.archetype === 'blademaster' ? 0.92 : en.archetype === 'shielded' ? 1.65 : 1.4;
            en.telegraphTimer = 0;

            // 既有近戰普通揮擊：向前微幅突刺並發出紅光閃爍
            en.vx = dirX * 5.2;
            en.vz = dirZ * 5.2;
            en.flashTimer = 0.22;
            en.armorMat.emissive.setHex(0xef4444);
            en.armorMat.emissiveIntensity = 3.2;
            en.spikeMat.emissive.setHex(0xef4444);
            en.spikeMat.emissiveIntensity = 2.6;
            en.eyeMat.emissive.setHex(0xff1e42);
            en.eyeMat.emissiveIntensity = 6.2;
            en.auraRing.material.color.setHex(0xef4444);
            en.auraRing.material.opacity = 0.85;
            spawnBurst(
              en.root.position.x + dirX * 0.35,
              en.root.position.y + 1.0,
              en.root.position.z + dirZ * 0.35,
              0xef4444,
              8,
              4.2,
              0.28
            );

            if (!playerInvulnerable && playerPos.y - en.root.position.y < 0.85) {
              playerDamaged += en.isElite
                ? Math.round(enemyAttackDamage * 1.35)
                : enemyAttackDamage;
              if (!attackerPos) {
                attackerPos = en.root.position.clone();
              }
            }
          }
        } else if (en.flashTimer <= 0) {
          en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.2;
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;
        }
      } else {
        // 巡邏模式：在重生區域附近緩慢巡邏遊走
        en.bodyPivot.position.y =
          1.05 * en.baseScale + Math.sin(elapsed * 2.6 + en.phase) * 0.16;
        en.bodyPivot.position.z = THREE.MathUtils.lerp(en.bodyPivot.position.z, 0, 8 * dt);
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(en.bodyPivot.rotation.x, 0, 8 * dt);
        en.bodyPivot.scale.setScalar(en.baseScale);

        if (en.attackState !== 'none') {
          en.attackState = 'none';
          en.stateTimer = 0;
          clearEnemyTelegraphs(en);
        }

        if (en.telegraphTimer > 0) {
          en.telegraphTimer = 0;
          if (en.flashTimer <= 0) {
            en.eyeMat.emissive.setHex(getBaseEyeColor(en));
            en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.2;
            en.auraRing.material.color.setHex(getBaseAuraColor(en));
            en.auraRing.material.opacity = en.isElite ? 0.54 : 0.36;
          }
        }

        if (en.patrolWaitTimer > 0) {
          en.patrolWaitTimer -= dt;
        } else {
          const pdx = en.patrolTargetX - en.root.position.x;
          const pdz = en.patrolTargetZ - en.root.position.z;
          const pDist = Math.hypot(pdx, pdz);
          if (pDist < 0.35) {
            en.patrolWaitTimer = 0.9 + Math.random() * 1.1;
            pickPatrolTarget(en);
          } else {
            const patrolYaw = Math.atan2(pdx, pdz);
            en.root.rotation.y = lerpAngle(en.root.rotation.y, patrolYaw, 1 - Math.exp(-4 * dt));
            const patrolSpeed = en.slowTimer > 0 ? 0.56 : 1.25;
            en.root.position.x += (pdx / pDist) * patrolSpeed * dt;
            en.root.position.z += (pdz / pDist) * patrolSpeed * dt;
          }
        }
      }

      if (en.airY > 0) {
        en.bodyPivot.position.y += en.airY;
      }

      // 受擊擊退物理
      if (Math.abs(en.vx) > 0.05 || Math.abs(en.vz) > 0.05) {
        en.root.position.x += en.vx * dt;
        en.root.position.z += en.vz * dt;
        const damp = Math.exp(-10 * dt);
        en.vx *= damp;
        en.vz *= damp;
      }

      resolveCollisions(en);

      // 血條 UI 更新：若有提供 camera 且存在 #enemy-hud-layer 則收集投影座標；否則啟用 3D 頭頂血條
      if (activeCamera && enemyHud.hasLayer()) {
        en.hpBarSprite.visible = false;
        const idx = hudProjectionBatch.length;
        let item = hudProjectionPool[idx];
        if (!item) {
          item = { id: en.id, x: 0, y: 0, z: 0, visible: true };
          hudProjectionPool.push(item);
        } else {
          item.id = en.id;
          item.visible = true;
        }
        item.x = en.root.position.x;
        item.y = en.root.position.y + en.bodyPivot.position.y + 1.05 * en.baseScale;
        item.z = en.root.position.z;
        hudProjectionBatch.push(item);
      } else {
        en.hpBarSprite.visible = true;
        en.hpBarSprite.position.y = en.bodyPivot.position.y + 1.05 * en.baseScale;
      }
    }

    if (enemyHud.hasLayer()) {
      enemyHud.updateEnemyHuds(hudProjectionBatch, activeCamera, {
        width: screenW,
        height: screenH,
      });
    }

    const projHit = updateEnemyProjectiles(dt, playerPos, playerInvulnerable);
    if (projHit.damage > 0) {
      playerDamaged += projHit.damage;
      if (!attackerPos && projHit.attackerPos) {
        attackerPos = projHit.attackerPos;
      }
    }

    updateParticles(dt);
    const collectedShards = updateDroppedShards(dt, playerPos, shardMagnetRadius);

    return {
      didHit: hitRes.didHit,
      didHeavyHit: hitRes.didHeavyHit,
      didCritHit: hitRes.didCritHit,
      didUltHit: hitRes.didUltHit,
      didUltFinaleHit: hitRes.didUltFinaleHit,
      hitCount: hitRes.hitCount,
      killedCount: hitRes.killedCount + ringOutKilledCount,
      eliteKilledCount: hitRes.eliteKilledCount + ringOutEliteKilledCount,
      guardBrokenCount: hitRes.guardBrokenCount,
      playerDamaged,
      attackerPos,
      collectedShards,
    };
  }

  function getImminentAttackerPos(playerPos: THREE.Vector3): THREE.Vector3 | null {
    for (let i = 0; i < enemyProjectiles.length; i++) {
      const proj = enemyProjectiles[i];
      if (
        Math.hypot(playerPos.x - proj.x, playerPos.z - proj.z) <= 3.8 &&
        Math.abs(proj.y - (playerPos.y + 0.85)) <= 1.35
      ) {
        return new THREE.Vector3(proj.x, proj.y, proj.z);
      }
    }

    for (let i = 0; i < enemies.length; i++) {
      const en = enemies[i];
      if (!en.alive || en.dying || en.fallingOff || en.staggerTimer > 0 || en.stunTimer > 0) continue;

      const dist = Math.hypot(playerPos.x - en.root.position.x, playerPos.z - en.root.position.z);
      if (en.attackState === 'dash_execute' && dist <= 4.8) {
        return en.root.position.clone();
      }
      if (en.attackState === 'dash_windup' && en.stateTimer <= 0.28 && dist <= 8.5) {
        return en.root.position.clone();
      }
      if (en.attackState === 'blademaster_slash_execute' && dist <= 5.6) {
        return en.root.position.clone();
      }
      if (en.attackState === 'blademaster_slash_windup' && en.stateTimer <= 0.28 && dist <= 10.6) {
        return en.root.position.clone();
      }
      if (
        en.attackState === 'ranged_windup' &&
        en.stateTimer <= 0.28 &&
        dist <= ENEMY_PROJECTILE_RANGE
      ) {
        const laneDist = distanceToSegmentXZ(
          playerPos.x,
          playerPos.z,
          en.root.position.x,
          en.root.position.z,
          en.root.position.x + en.lockedDirX * ENEMY_PROJECTILE_RANGE,
          en.root.position.z + en.lockedDirZ * ENEMY_PROJECTILE_RANGE
        );
        if (laneDist <= 1.65) {
          return en.root.position.clone();
        }
      }
      if (
        (en.attackState === 'slam_windup' || en.attackState === 'shield_bash_windup') &&
        en.stateTimer <= 0.28 &&
        Math.hypot(playerPos.x - en.slamTargetX, playerPos.z - en.slamTargetZ) <=
          en.slamRadius + 0.7
      ) {
        return en.root.position.clone();
      }
      if (en.attackState === 'none' && dist <= 2.25 && en.attackCooldown <= 0.26) {
        return en.root.position.clone();
      }
    }
    return null;
  }

  function dispose(): void {
    for (let i = 0; i < enemies.length; i++) {
      const en = enemies[i];
      clearEnemyTelegraphs(en);
      scene.remove(en.root);
      en.armorMat.dispose();
      en.spikeMat.dispose();
      en.eyeMat.dispose();
      en.auraRing.material.dispose();
      if (en.eliteRing) en.eliteRing.material.dispose();
      if (en.eliteCrown) en.eliteCrown.material.dispose();
      for (let m = 0; m < en.extraMats.length; m++) {
        en.extraMats[m].dispose();
      }
      (en.hpBarSprite.material as THREE.SpriteMaterial).dispose();
      const barData = hpBarCanvases.get(en);
      if (barData) {
        barData.tex.dispose();
      }
    }
    enemyHud.clear();
    hpBarCanvases.clear();
    enemies.length = 0;

    for (let i = 0; i < enemyProjectiles.length; i++) {
      scene.remove(enemyProjectiles[i].group);
    }
    enemyProjectiles.length = 0;
    projCoreMat.dispose();
    projGlowMat.dispose();

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      scene.remove(p.mesh);
      p.mesh.material.dispose();
    }
    particles.length = 0;

    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      scene.remove(sw.mesh);
      sw.mesh.material.dispose();
    }
    shockwaves.length = 0;

    for (let i = 0; i < droppedShards.length; i++) {
      scene.remove(droppedShards[i].mesh);
    }
    droppedShards.length = 0;

    lootShardMat.dispose();
    shadowMat.dispose();
    Object.values(sharedGeos).forEach((geo) => geo.dispose());
  }

  return {
    update,
    getImminentAttackerPos,
    spawnWave,
    getEnemies: () => enemies,
    setCamera: (camera: THREE.Camera | null) => {
      activeCamera = camera;
    },
    setObstacles: (obstacles: readonly EnemyObstacle[]) => {
      worldObstacles = obstacles;
    },
    dispose,
  };
}
