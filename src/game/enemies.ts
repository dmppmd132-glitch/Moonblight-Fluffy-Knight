import * as THREE from 'three';
import { MAP_CONFIGS, type MapConfig } from './maps';
import { soundManager } from './sound';
import type { SwordHitbox } from './player';

export interface EnemyObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface EnemyUpdateResult {
  /** 本幀是否有劍刃命中任一怪物 */
  didHit: boolean;
  /** 本幀是否命中重擊終結技或無雙大招（觸發 0.035 秒微頓幀） */
  didHeavyHit: boolean;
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

export type EnemyArchetype = 'melee' | 'dasher' | 'slammer';
export type EnemyAttackState = 'none' | 'dash_windup' | 'dash_execute' | 'slam_windup';

export interface EnemySlamTelegraph {
  group: THREE.Group;
  outerRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  baseCircle: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  fillCircle: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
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
  hpWrap: HTMLDivElement | null;
  hpFill: HTMLDivElement | null;
  poiseFill: HTMLDivElement | null;
  hpBarSprite: THREE.Sprite;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggerTimer: number;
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
  slamTelegraph: EnemySlamTelegraph | null;
  patrolAnchorX: number;
  patrolAnchorZ: number;
  patrolTargetX: number;
  patrolTargetZ: number;
  patrolWaitTimer: number;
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
}

export interface EnemyManager {
  /** 每幀更新怪物巡邏／追擊 AI、劍刃命中判定、閃白擊退、血條 UI、死亡消散與重生 */
  update: (
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    camera?: THREE.Camera,
    playerInvulnerable?: boolean,
    shardBonusMultiplier?: number
  ) => EnemyUpdateResult;
  /** 查詢當前是否有即將命中玩家的怪物攻擊來源（約 0.22 秒極限閃避窗口） */
  getImminentAttackerPos: (playerPos: THREE.Vector3) => THREE.Vector3 | null;
  /** 在指定座標周圍生成一波守衛怪物（支援標記與關閉自動重生） */
  spawnWave: (
    centerX: number,
    centerZ: number,
    count: number,
    opts?: { radius?: number; tag?: string; noRespawn?: boolean }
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
  life: number;
  maxLife: number;
  maxScale: number;
}

const ENEMY_DASH_WINDUP_TIME = 0.55;
const ENEMY_DASH_EXECUTE_TIME = 0.3;
const ENEMY_DASH_SPEED = 19.5;
const ENEMY_DASH_COOLDOWN = 3.8;

const ENEMY_SLAM_WINDUP_TIME = 0.85;
const ENEMY_SLAM_RADIUS = 3.75;
const ENEMY_SLAM_COOLDOWN = 4.5;

const _projVec = new THREE.Vector3();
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
  let nextEnemyId = 1;
  let elapsed = 0;
  const attackHitMap = new Map<number, Set<EnemyEntity>>();

  const enemyHudLayer =
    typeof document !== 'undefined' ? document.getElementById('enemy-hud-layer') : null;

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
    shadow: new THREE.CircleGeometry(0.55, 20),
    particle: new THREE.OctahedronGeometry(0.08, 0),
    lootShard: new THREE.OctahedronGeometry(0.14, 0),
    slamRing: new THREE.RingGeometry(ENEMY_SLAM_RADIUS - 0.16, ENEMY_SLAM_RADIUS, 44),
    slamDisc: new THREE.CircleGeometry(ENEMY_SLAM_RADIUS, 44),
    shockwave: new THREE.RingGeometry(0.65, 1.0, 36),
  };

  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x020409,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });

  const lootShardMat = new THREE.MeshStandardMaterial({
    color: 0x67e8f9,
    emissive: 0x06b6d4,
    emissiveIntensity: 2.6,
    roughness: 0.14,
    metalness: 0.25,
  });

  const particles: EnemyBurstParticle[] = [];
  const shockwaves: EnemyShockwave[] = [];
  const droppedShards: DroppedShard[] = [];
  const enemies: EnemyEntity[] = [];
  const hpBarCanvases = new Map<
    EnemyEntity,
    { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }
  >();

  function clearEnemySlamTelegraph(en: EnemyEntity): void {
    if (!en.slamTelegraph) return;
    const t = en.slamTelegraph;
    scene.remove(t.group);
    t.outerRing.material.dispose();
    t.baseCircle.material.dispose();
    t.fillCircle.material.dispose();
    en.slamTelegraph = null;
  }

  function spawnEnemySlamTelegraph(en: EnemyEntity, cx: number, cy: number, cz: number): void {
    clearEnemySlamTelegraph(en);
    const group = new THREE.Group();
    group.position.set(cx, cy, cz);

    const outerRing = new THREE.Mesh(
      sharedGeos.slamRing,
      new THREE.MeshBasicMaterial({
        color: 0xff2244,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.06;
    group.add(outerRing);

    const baseCircle = new THREE.Mesh(
      sharedGeos.slamDisc,
      new THREE.MeshBasicMaterial({
        color: 0xb91c1c,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    baseCircle.rotation.x = -Math.PI / 2;
    baseCircle.position.y = 0.06;
    group.add(baseCircle);

    const fillCircle = new THREE.Mesh(
      sharedGeos.slamDisc,
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.44,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    fillCircle.rotation.x = -Math.PI / 2;
    fillCircle.position.y = 0.08;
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

  function spawnEnemyShockwave(x: number, y: number, z: number, colorHex: number, maxScale: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(sharedGeos.shockwave, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + 0.08, z);
    scene.add(mesh);
    shockwaves.push({
      mesh,
      life: 0.38,
      maxLife: 0.38,
      maxScale,
    });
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
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(sharedGeos.particle, mat);
      mesh.position.set(x, y, z);
      const theta = Math.random() * Math.PI * 2;
      const up = 0.35 + Math.random() * 0.9;
      const spd = speed * (0.45 + Math.random() * 0.75);
      scene.add(mesh);
      particles.push({
        mesh,
        vx: Math.cos(theta) * spd,
        vy: up * spd * 0.75,
        vz: Math.sin(theta) * spd,
        life,
        maxLife: life,
        gravity: 11,
      });
    }
  }

  function updateParticles(dt: number): void {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.mesh);
        p.mesh.material.dispose();
        particles.splice(i, 1);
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

    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        scene.remove(sw.mesh);
        sw.mesh.material.dispose();
        shockwaves.splice(i, 1);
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

  function updateDroppedShards(dt: number, playerPos: THREE.Vector3): number {
    let collected = 0;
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

      if (!s.magnetized && (distToPlayer < 3.2 || distToChest < 3.2)) {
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
    const rad = 1.4 + Math.random() * 2.2;
    if (resolveWorldCollision) {
      en.patrolTargetX = en.patrolAnchorX + Math.cos(ang) * rad;
      en.patrolTargetZ = en.patrolAnchorZ + Math.sin(ang) * rad;
    } else {
      en.patrolTargetX = THREE.MathUtils.clamp(en.patrolAnchorX + Math.cos(ang) * rad, -19.5, 19.5);
      en.patrolTargetZ = THREE.MathUtils.clamp(en.patrolAnchorZ + Math.sin(ang) * rad, -19.5, 19.5);
    }
  }

  function syncHpUi(en: EnemyEntity): void {
    const ratio = Math.max(0, Math.min(1, en.hp / en.maxHp));
    const poiseRatio = en.isElite
      ? Math.max(0, Math.min(1, en.poise / Math.max(1, en.maxPoise)))
      : undefined;
    if (en.hpFill) {
      en.hpFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    }
    if (en.poiseFill && poiseRatio !== undefined) {
      en.poiseFill.style.width = `${(poiseRatio * 100).toFixed(1)}%`;
      en.poiseFill.classList.toggle('broken', en.staggerTimer > 0);
    }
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
      if (other === en || !other.alive || other.dying) continue;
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
  }

  function createShadowFiend(
    id: number,
    spawnX: number,
    spawnZ: number,
    waveOpts?: { tag?: string; noRespawn?: boolean; isElite?: boolean }
  ): EnemyEntity {
    const isElite = Boolean(waveOpts?.isElite);
    const archetypeCycle: readonly EnemyArchetype[] = ['melee', 'dasher', 'slammer'];
    const archetype: EnemyArchetype = isElite
      ? 'slammer'
      : archetypeCycle[(id - 1) % archetypeCycle.length];
    const baseScale = isElite
      ? 1.4
      : archetype === 'slammer'
        ? 1.24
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
      color: isElite ? new THREE.Color(0x1e102e) : coreBaseColor,
      emissive: isElite ? new THREE.Color(0x6b21a8) : coreBaseEmissive,
      emissiveIntensity: isElite ? 1.55 : coreBaseEmissiveIntensity,
      roughness: isElite ? 0.28 : 0.35,
      metalness: isElite ? 0.85 : 0.75,
    });
    const spikeMat = new THREE.MeshStandardMaterial({
      color: isElite
        ? 0x4a1d66
        : archetype === 'slammer'
          ? 0x2d1624
          : archetype === 'dasher'
            ? 0x162436
            : 0x1c192b,
      roughness: 0.25,
      metalness: 0.88,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: isElite ? 0xfef08a : eyeBrightColor,
      emissive: isElite ? 0xfacc15 : activeMapConfig.crystalColor,
      emissiveIntensity: isElite ? 4.2 : 3.1,
      roughness: 0.15,
    });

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

    let eliteCrown: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial> | null = null;
    if (isElite) {
      const crownMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xa855f7,
        emissiveIntensity: 1.65,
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
    contactShadow.position.y = 0.014;
    contactShadow.scale.setScalar(baseScale);
    root.add(contactShadow);

    const auraRing = new THREE.Mesh(
      sharedGeos.aura,
      new THREE.MeshBasicMaterial({
        color: isElite ? 0xa855f7 : activeMapConfig.crystalColor,
        transparent: true,
        opacity: isElite ? 0.54 : 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.022;
    auraRing.scale.setScalar(baseScale);
    root.add(auraRing);

    let eliteRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
    if (isElite) {
      eliteRing = new THREE.Mesh(
        sharedGeos.eliteHalo,
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
      );
      eliteRing.rotation.x = -Math.PI / 2;
      eliteRing.position.y = 0.036;
      eliteRing.scale.setScalar(baseScale);
      root.add(eliteRing);
    }

    const maxHpForEntity = isElite ? Math.round(scaledMaxHp * 2.25) : scaledMaxHp;
    const maxPoiseForEntity = isElite ? 100 : 0;

    // 3D 頭頂公告板血條（當未提供 camera 進行 DOM 投影時自動顯示）
    const hpCanvas = document.createElement('canvas');
    hpCanvas.width = 128;
    hpCanvas.height = isElite ? 26 : 18;
    const hpCtx = hpCanvas.getContext('2d')!;
    drawWorldHpBar(hpCtx, hpCanvas, 1, isElite ? 1 : undefined);
    const hpTex = new THREE.CanvasTexture(hpCanvas);
    hpTex.colorSpace = THREE.SRGBColorSpace;
    const hpSpriteMat = new THREE.SpriteMaterial({
      map: hpTex,
      transparent: true,
      depthTest: false,
    });
    const hpBarSprite = new THREE.Sprite(hpSpriteMat);
    hpBarSprite.position.set(0, 1.05 * baseScale + 1.03 * baseScale, 0);
    hpBarSprite.scale.set(isElite ? 1.55 : 1.25, isElite ? 0.25 : 0.18, 1);
    hpBarSprite.visible = activeCamera === null;
    root.add(hpBarSprite);

    scene.add(root);

    let hpWrap: HTMLDivElement | null = null;
    let hpFill: HTMLDivElement | null = null;
    let poiseFill: HTMLDivElement | null = null;
    if (enemyHudLayer) {
      hpWrap = document.createElement('div');
      hpWrap.className = isElite ? 'enemy-hp-wrap is-elite' : 'enemy-hp-wrap';
      hpWrap.innerHTML = isElite
        ? `<div class="enemy-elite-tag">👑 小隊長</div><div class="enemy-hp-track"><div class="enemy-hp-fill"></div></div><div class="enemy-poise-track"><div class="enemy-poise-fill"></div></div>`
        : `<div class="enemy-hp-track"><div class="enemy-hp-fill"></div></div>`;
      hpWrap.style.opacity = activeCamera ? '1' : '0';
      enemyHudLayer.appendChild(hpWrap);
      hpFill = hpWrap.querySelector('.enemy-hp-fill') as HTMLDivElement;
      poiseFill = hpWrap.querySelector('.enemy-poise-fill') as HTMLDivElement | null;
    }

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
      hpWrap,
      hpFill,
      poiseFill,
      hpBarSprite,
      hp: maxHpForEntity,
      maxHp: maxHpForEntity,
      poise: maxPoiseForEntity,
      maxPoise: maxPoiseForEntity,
      staggerTimer: 0,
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
      specialCooldown: 1.0 + Math.random() * 1.1,
      lockedDirX: 0,
      lockedDirZ: 1,
      dashHitDealt: false,
      slamTargetX: spawnX,
      slamTargetY: root.position.y,
      slamTargetZ: spawnZ,
      slamTelegraph: null,
      patrolAnchorX: spawnX,
      patrolAnchorZ: spawnZ,
      patrolTargetX: spawnX,
      patrolTargetZ: spawnZ,
      patrolWaitTimer: 0.4 + Math.random() * 0.8,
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
    opts: { radius?: number; tag?: string; noRespawn?: boolean } = {}
  ): EnemyEntity[] {
    const radius = opts.radius ?? 7.5;
    const spawned: EnemyEntity[] = [];
    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const dist = radius * (0.45 + Math.random() * 0.45);
      const sx = centerX + Math.cos(ang) * dist;
      const sz = centerZ + Math.sin(ang) * dist;
      const en = createShadowFiend(nextEnemyId++, sx, sz, {
        tag: opts.tag,
        noRespawn: opts.noRespawn ?? true,
        isElite: i === 0,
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
    enemies.push(
      createShadowFiend(nextEnemyId++, sx, sz, {
        isElite: i === eliteSpawnIndex,
      })
    );
  }

  function applyDamageToEnemy(
    en: EnemyEntity,
    hitbox: SwordHitbox,
    dx: number,
    dz: number,
    dist: number
  ): { killed: boolean; guardBroken: boolean } {
    const isStaggered = en.isElite && en.staggerTimer > 0;
    const finalDamage = isStaggered ? Math.ceil(hitbox.damage * 1.5) : hitbox.damage;
    en.hp = Math.max(0, en.hp - finalDamage);

    const nx = dist > 0.01 ? dx / dist : hitbox.forward.x;
    const nz = dist > 0.01 ? dz / dist : hitbox.forward.z;
    const baseKnock = hitbox.comboStep === 3 ? 13.5 : 10.0;
    const knockPower = baseKnock * (hitbox.knockbackScale ?? 1);

    let guardBroken = false;
    const hasHyperArmor = en.isElite && en.poise > 0 && en.staggerTimer <= 0;

    if (hasHyperArmor) {
      // 精英怪霸體未歸零前不被普通攻擊打斷，僅承受輕微後仰並扣除黃色霸體條
      en.vx = nx * knockPower * 0.18;
      en.vz = nz * knockPower * 0.18;
      const poiseDmg = hitbox.poiseDamage ?? (hitbox.comboStep >= 3 ? 42 : 16);
      en.poise = Math.max(0, en.poise - poiseDmg);
      if (en.poise <= 0) {
        guardBroken = true;
        en.staggerTimer = 2.0;
        en.attackState = 'none';
        en.stateTimer = 0;
        en.dashHitDealt = false;
        en.telegraphTimer = 0;
        clearEnemySlamTelegraph(en);
        en.vx = nx * knockPower * 1.15;
        en.vz = nz * knockPower * 1.15;
        en.bodyPivot.scale.setScalar(en.baseScale);
        soundManager.playGuardBreak();
        spawnEnemyShockwave(
          en.root.position.x,
          en.root.position.y,
          en.root.position.z,
          0xfacc15,
          2.9
        );
        spawnBurst(
          en.root.position.x,
          en.root.position.y + 1.25,
          en.root.position.z,
          0xfacc15,
          20,
          7.8,
          0.46
        );
      }
    } else {
      en.vx = nx * knockPower;
      en.vz = nz * knockPower;
      en.telegraphTimer = 0;
      if (en.attackState === 'dash_windup' || en.attackState === 'dash_execute') {
        en.attackState = 'none';
        en.stateTimer = 0;
        en.dashHitDealt = false;
        en.bodyPivot.scale.setScalar(en.baseScale);
        en.bodyPivot.rotation.x = 0;
      } else if (en.attackState === 'slam_windup' && hitbox.comboStep === 3) {
        en.attackState = 'none';
        en.stateTimer = 0;
        clearEnemySlamTelegraph(en);
        en.bodyPivot.scale.setScalar(en.baseScale);
        en.bodyPivot.rotation.x = 0;
      }
    }

    syncHpUi(en);

    if (hitbox.slowDuration && hitbox.slowDuration > 0) {
      en.slowTimer = Math.max(en.slowTimer, hitbox.slowDuration);
    }
    en.eyeMat.emissive.setHex(en.isElite ? 0xfacc15 : activeMapConfig.crystalColor);
    en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.1;
    en.auraRing.material.color.setHex(en.isElite ? 0xa855f7 : activeMapConfig.crystalColor);
    en.auraRing.material.opacity = en.isElite ? 0.54 : 0.32;

    // 受擊閃白回饋
    en.flashTimer = 0.13;
    en.armorMat.emissive.setHex(0xffffff);
    en.armorMat.emissiveIntensity = 2.8;
    en.spikeMat.emissive.setHex(0xffffff);
    en.spikeMat.emissiveIntensity = 2.8;

    spawnBurst(
      en.root.position.x,
      en.root.position.y + 1.05,
      en.root.position.z,
      isStaggered ? 0xfde047 : 0x7dd3fc,
      hitbox.comboStep === 3 ? 18 : 13,
      6.8,
      0.38
    );

    soundManager.playHit();

    if (en.hp <= 0) {
      en.dying = true;
      en.deathTimer = 0.34;
      en.telegraphTimer = 0;
      en.staggerTimer = 0;
      en.attackState = 'none';
      en.stateTimer = 0;
      en.dashHitDealt = false;
      clearEnemySlamTelegraph(en);
      en.bodyPivot.rotation.set(0, 0, 0);
      if (en.hpWrap) {
        en.hpWrap.style.opacity = '0';
      }
      en.hpBarSprite.visible = false;

      spawnBurst(
        en.root.position.x,
        en.root.position.y + 1.05,
        en.root.position.z,
        en.isElite ? 0xfacc15 : activeMapConfig.crystalColor,
        en.isElite ? 26 : 18,
        7.8,
        0.58
      );
      spawnBurst(
        en.root.position.x,
        en.root.position.y + 1.05,
        en.root.position.z,
        0x1e1b4b,
        12,
        5.0,
        0.5
      );
      spawnDroppedShards(en.root.position.x, en.root.position.z, en.isElite);
      return { killed: true, guardBroken };
    }

    return { killed: false, guardBroken };
  }

  function checkSwordHits(
    swordHitbox: SwordHitbox | readonly SwordHitbox[]
  ): {
    didHit: boolean;
    didHeavyHit: boolean;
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
        if (!en.alive || en.dying || hitSet.has(en)) continue;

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

    return { didHit, didHeavyHit, hitCount, killedCount, eliteKilledCount, guardBrokenCount };
  }

  function update(
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    camera?: THREE.Camera,
    playerInvulnerable = false,
    shardBonusMultiplier = 1.0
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

    const screenW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const screenH = typeof window !== 'undefined' ? window.innerHeight : 720;

    // 2. 更新每隻怪物的死亡消散、重生、巡邏／追擊 AI 與血條 UI
    for (let i = 0; i < enemies.length; i++) {
      const en = enemies[i];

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
          clearEnemySlamTelegraph(en);
          en.bodyPivot.scale.setScalar(en.baseScale);
          en.bodyPivot.rotation.set(0, 0, 0);
          en.armorMat.emissive.copy(coreBaseEmissive);
          en.armorMat.emissiveIntensity = coreBaseEmissiveIntensity;
          en.spikeMat.emissive.setHex(0x000000);
          en.spikeMat.emissiveIntensity = 0;
          en.eyeMat.emissive.setHex(activeMapConfig.crystalColor);
          en.eyeMat.emissiveIntensity = 3.1;
          en.auraRing.material.color.setHex(en.isElite ? 0xa855f7 : activeMapConfig.crystalColor);
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.32;
        }
        continue;
      }

      // 死亡等待重生（據點守衛 noRespawn 不重生）
      if (!en.alive) {
        if (en.noRespawn) {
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
          syncHpUi(en);
          en.vx = 0;
          en.vz = 0;
          en.flashTimer = 0;
          en.telegraphTimer = 0;
          en.slowTimer = 0;
          en.attackState = 'none';
          en.stateTimer = 0;
          en.specialCooldown = 1.0 + Math.random() * 1.0;
          en.dashHitDealt = false;
          clearEnemySlamTelegraph(en);
          en.attackCooldown = 0.6;
          en.eyeMat.emissive.setHex(en.isElite ? 0xfacc15 : activeMapConfig.crystalColor);
          en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.1;
          en.auraRing.material.color.setHex(en.isElite ? 0xa855f7 : activeMapConfig.crystalColor);
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.32;
          en.bodyPivot.scale.setScalar(en.baseScale);
          en.bodyPivot.rotation.set(0, 0, 0);
          en.alive = true;
          en.root.visible = true;
          spawnBurst(
            en.root.position.x,
            en.root.position.y + 0.9,
            en.root.position.z,
            en.isElite ? 0xfacc15 : activeMapConfig.crystalColor,
            12,
            4.5,
            0.4
          );
        }
        continue;
      }

      // 閃光計時歸位（涵蓋受擊閃白與攻擊紅光閃爍）
      if (en.flashTimer > 0) {
        en.flashTimer -= dt;
        if (en.flashTimer <= 0) {
          en.armorMat.emissive.setHex(en.isElite ? 0x6b21a8 : coreBaseEmissive.getHex());
          en.armorMat.emissiveIntensity = en.isElite ? 1.55 : coreBaseEmissiveIntensity;
          en.spikeMat.emissive.setHex(0x000000);
          en.spikeMat.emissiveIntensity = 0;
          en.eyeMat.emissive.setHex(en.isElite ? 0xfacc15 : activeMapConfig.crystalColor);
          en.eyeMat.emissiveIntensity = en.isElite ? 4.2 : 3.1;
          en.auraRing.material.color.setHex(en.isElite ? 0xa855f7 : activeMapConfig.crystalColor);
          en.auraRing.material.opacity = en.isElite ? 0.54 : 0.32;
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

      // 懸浮呼吸與暗影披風／精英暗紫金光環旋轉
      en.mantlePivot.rotation.y += dt * (en.attackState === 'none' ? 1.4 : 4.2);
      if (en.eliteCrown) {
        en.eliteCrown.rotation.z += dt * 1.8;
      }
      if (en.eliteRing) {
        en.eliteRing.rotation.z -= dt * 1.25;
      }

      const dx = playerPos.x - en.root.position.x;
      const dz = playerPos.z - en.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (en.staggerTimer > 0) {
        // 精英怪破防 2 秒大硬直：無法移動／攻擊，承受 1.5 倍易傷
        en.staggerTimer = Math.max(0, en.staggerTimer - dt);
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(en.bodyPivot.rotation.x, 0.36, 12 * dt);
        en.bodyPivot.position.y = 0.84 * en.baseScale;
        if (en.flashTimer <= 0) {
          en.eyeMat.emissive.setHex(0xfacc15);
          en.eyeMat.emissiveIntensity = 2.0 + Math.sin(elapsed * 18) * 1.2;
          en.auraRing.material.color.setHex(0xfacc15);
          en.auraRing.material.opacity = 0.72;
        }
        if (en.staggerTimer <= 0) {
          en.poise = en.maxPoise;
          en.bodyPivot.rotation.x = 0;
          en.auraRing.material.color.setHex(0xa855f7);
          en.auraRing.material.opacity = 0.54;
          syncHpUi(en);
        }
      } else if (en.attackState === 'dash_windup') {
        // 迅捷突進前搖：壓低蓄力並微幅後撤、眼瞳與光環閃耀紅光
        en.stateTimer -= dt;
        const p = 1 - Math.max(0, en.stateTimer) / ENEMY_DASH_WINDUP_TIME;
        en.bodyPivot.position.y = 1.05 * en.baseScale - Math.sin(p * Math.PI * 0.5) * 0.24;
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(0, -0.32, p);
        en.bodyPivot.scale.set(
          en.baseScale * (1 + p * 0.14),
          en.baseScale * (1 - p * 0.18),
          en.baseScale * (1 + p * 0.16)
        );
        en.root.position.x -= en.lockedDirX * 1.45 * dt;
        en.root.position.z -= en.lockedDirZ * 1.45 * dt;
        if (en.flashTimer <= 0) {
          en.armorMat.emissive.setHex(0xef4444);
          en.armorMat.emissiveIntensity = 1.4 + p * 2.4;
          en.eyeMat.emissive.setHex(0xff1e42);
          en.eyeMat.emissiveIntensity = 5.5 + p * 2.5;
          en.auraRing.material.color.setHex(0xef4444);
          en.auraRing.material.opacity = 0.55 + p * 0.35;
        }

        if (en.stateTimer <= 0) {
          en.attackState = 'dash_execute';
          en.stateTimer = ENEMY_DASH_EXECUTE_TIME;
          en.dashHitDealt = false;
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
        // 高速直線突進衝鋒，路徑命中玩家造成傷害與硬直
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
          dist < 1.32 &&
          playerPos.y - en.root.position.y < 0.95
        ) {
          en.dashHitDealt = true;
          playerDamaged += Math.round(enemyAttackDamage * 1.15);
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
          en.vx = en.lockedDirX * 3.2;
          en.vz = en.lockedDirZ * 3.2;
          en.bodyPivot.scale.setScalar(en.baseScale);
          en.bodyPivot.rotation.x = 0;
          if (en.flashTimer <= 0) {
            en.armorMat.emissive.copy(coreBaseEmissive);
            en.armorMat.emissiveIntensity = coreBaseEmissiveIntensity;
            en.eyeMat.emissive.setHex(activeMapConfig.crystalColor);
            en.eyeMat.emissiveIntensity = 3.1;
            en.auraRing.material.color.setHex(activeMapConfig.crystalColor);
            en.auraRing.material.opacity = 0.32;
          }
        }
      } else if (en.attackState === 'slam_windup') {
        // 重裝砸地蓄力：高高躍起蓄力並在地面動態填充紅色預警圈
        en.stateTimer -= dt;
        const p = 1 - Math.max(0, en.stateTimer) / ENEMY_SLAM_WINDUP_TIME;
        en.bodyPivot.position.y = 1.05 * en.baseScale + Math.sin(p * Math.PI * 0.5) * 0.95;
        en.bodyPivot.rotation.x = -0.35 * p;

        if (en.slamTelegraph) {
          const fillScale = Math.max(0.01, p);
          en.slamTelegraph.fillCircle.scale.set(fillScale, fillScale, 1);
          en.slamTelegraph.fillCircle.material.opacity = 0.32 + p * 0.28;
          en.slamTelegraph.outerRing.material.opacity = 0.78 + Math.sin(p * Math.PI * 8) * 0.16;
        }
        if (en.flashTimer <= 0) {
          en.armorMat.emissive.setHex(0xef4444);
          en.armorMat.emissiveIntensity = 1.5 + p * 2.5;
          en.eyeMat.emissive.setHex(0xff1e42);
          en.eyeMat.emissiveIntensity = 5.5 + p * 2.5;
          en.auraRing.material.color.setHex(0xef4444);
          en.auraRing.material.opacity = 0.55 + p * 0.35;
        }

        if (en.stateTimer <= 0) {
          clearEnemySlamTelegraph(en);
          en.attackState = 'none';
          en.stateTimer = 0;
          en.attackCooldown = 1.35;

          en.root.position.x = THREE.MathUtils.lerp(en.root.position.x, en.slamTargetX, 0.45);
          en.root.position.z = THREE.MathUtils.lerp(en.root.position.z, en.slamTargetZ, 0.45);
          en.bodyPivot.position.y = 0.78 * en.baseScale;
          en.bodyPivot.rotation.x = 0.25;
          en.flashTimer = 0.24;
          en.armorMat.emissive.setHex(0xef4444);
          en.armorMat.emissiveIntensity = 3.2;

          spawnEnemyShockwave(
            en.slamTargetX,
            en.slamTargetY,
            en.slamTargetZ,
            0xef4444,
            ENEMY_SLAM_RADIUS * 1.06
          );
          spawnBurst(
            en.slamTargetX,
            en.slamTargetY + 0.3,
            en.slamTargetZ,
            0xff2a3c,
            18,
            7.4,
            0.42
          );
          soundManager.playBossSlam();

          const slamDist = Math.hypot(playerPos.x - en.slamTargetX, playerPos.z - en.slamTargetZ);
          if (
            !playerInvulnerable &&
            slamDist <= ENEMY_SLAM_RADIUS &&
            playerPos.y - en.slamTargetY < 1.15
          ) {
            playerDamaged += Math.round(enemyAttackDamage * (en.isElite ? 1.8 : 1.55));
            if (!attackerPos) {
              attackerPos = new THREE.Vector3(en.slamTargetX, en.slamTargetY, en.slamTargetZ);
            }
          }
        }
      } else if (dist < 16) {
        // 一般追擊 + 特殊攻擊觸發 + 近戰普通揮擊
        en.bodyPivot.position.y =
          1.05 * en.baseScale + Math.sin(elapsed * 2.6 + en.phase) * 0.16;
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(en.bodyPivot.rotation.x, 0, 10 * dt);
        const curS = en.bodyPivot.scale.x;
        if (Math.abs(curS - en.baseScale) > 0.005) {
          const nextS = THREE.MathUtils.lerp(curS, en.baseScale, 10 * dt);
          en.bodyPivot.scale.setScalar(nextS);
        }

        const dirX = dist > 0.05 ? dx / dist : Math.sin(en.root.rotation.y);
        const dirZ = dist > 0.05 ? dz / dist : Math.cos(en.root.rotation.y);
        if (dist > 0.05) {
          const targetYaw = Math.atan2(dx, dz);
          en.root.rotation.y = lerpAngle(en.root.rotation.y, targetYaw, 1 - Math.exp(-6 * dt));
        }

        if (dist > 1.15) {
          const baseChase = en.archetype === 'dasher' ? 2.65 : en.archetype === 'slammer' ? 2.05 : 2.35;
          const chaseSpeed = en.slowTimer > 0 ? baseChase * 0.45 : baseChase;
          en.root.position.x += dirX * chaseSpeed * dt;
          en.root.position.z += dirZ * chaseSpeed * dt;
        }

        if (
          en.archetype === 'dasher' &&
          en.specialCooldown <= 0 &&
          dist >= 2.8 &&
          dist <= 8.5
        ) {
          // 進入迅捷突進前搖 (0.55s)
          en.attackState = 'dash_windup';
          en.stateTimer = ENEMY_DASH_WINDUP_TIME;
          en.specialCooldown = ENEMY_DASH_COOLDOWN + Math.random() * 0.8;
          en.lockedDirX = dirX;
          en.lockedDirZ = dirZ;
          en.root.rotation.y = Math.atan2(dirX, dirZ);
          en.vx = 0;
          en.vz = 0;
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
          en.archetype === 'slammer' &&
          en.specialCooldown <= 0 &&
          dist <= 4.2
        ) {
          // 進入重裝砸地蓄力 (0.85s) 並生成地面紅圈預警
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
          spawnEnemySlamTelegraph(en, en.slamTargetX, en.slamTargetY, en.slamTargetZ);
        } else if (dist < 1.35) {
          if (en.attackCooldown > 0 && en.attackCooldown <= 0.25 && en.flashTimer <= 0) {
            en.eyeMat.emissiveIntensity = 5.2;
            en.auraRing.material.opacity = 0.62;
          }

          if (en.attackCooldown <= 0) {
            en.attackCooldown = 1.4;
            en.telegraphTimer = 0;

            // 既有近戰普通揮擊：向前微幅突刺並發出紅光閃爍
            en.vx = dirX * 5.6;
            en.vz = dirZ * 5.6;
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
          en.eyeMat.emissiveIntensity = 3.1;
          en.auraRing.material.opacity = 0.32;
        }
      } else {
        // 巡邏模式：在重生區域附近緩慢巡邏遊走
        en.bodyPivot.position.y =
          1.05 * en.baseScale + Math.sin(elapsed * 2.6 + en.phase) * 0.16;
        en.bodyPivot.rotation.x = THREE.MathUtils.lerp(en.bodyPivot.rotation.x, 0, 8 * dt);
        en.bodyPivot.scale.setScalar(en.baseScale);

        if (en.attackState !== 'none') {
          en.attackState = 'none';
          en.stateTimer = 0;
          clearEnemySlamTelegraph(en);
        }

        if (en.telegraphTimer > 0) {
          en.telegraphTimer = 0;
          if (en.flashTimer <= 0) {
            en.eyeMat.emissive.setHex(activeMapConfig.crystalColor);
            en.eyeMat.emissiveIntensity = 3.1;
            en.auraRing.material.color.setHex(activeMapConfig.crystalColor);
            en.auraRing.material.opacity = 0.32;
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

      // 受擊擊退物理
      if (Math.abs(en.vx) > 0.05 || Math.abs(en.vz) > 0.05) {
        en.root.position.x += en.vx * dt;
        en.root.position.z += en.vz * dt;
        const damp = Math.exp(-10 * dt);
        en.vx *= damp;
        en.vz *= damp;
      }

      resolveCollisions(en);

      // 血條 UI 更新：若有提供 camera 且存在 #enemy-hud-layer 則用螢幕投影；否則啟用 3D 頭頂血條
      if (en.hpWrap && activeCamera) {
        en.hpBarSprite.visible = false;
        _projVec.set(
          en.root.position.x,
          en.root.position.y + en.bodyPivot.position.y + 1.05 * en.baseScale,
          en.root.position.z
        );
        _projVec.project(activeCamera);

        if (_projVec.z > 1 || _projVec.z < -1) {
          en.hpWrap.style.opacity = '0';
        } else {
          const sx = (_projVec.x + 1) * 0.5 * screenW;
          const sy = (-_projVec.y + 1) * 0.5 * screenH;
          en.hpWrap.style.opacity = '1';
          en.hpWrap.style.left = `${sx.toFixed(1)}px`;
          en.hpWrap.style.top = `${sy.toFixed(1)}px`;
        }
      } else {
        if (en.hpWrap) {
          en.hpWrap.style.opacity = '0';
        }
        en.hpBarSprite.visible = true;
        en.hpBarSprite.position.y = en.bodyPivot.position.y + 1.05 * en.baseScale;
      }
    }

    updateParticles(dt);
    const collectedShards = updateDroppedShards(dt, playerPos);

    return {
      didHit: hitRes.didHit,
      didHeavyHit: hitRes.didHeavyHit,
      hitCount: hitRes.hitCount,
      killedCount: hitRes.killedCount,
      eliteKilledCount: hitRes.eliteKilledCount,
      guardBrokenCount: hitRes.guardBrokenCount,
      playerDamaged,
      attackerPos,
      collectedShards,
    };
  }

  function getImminentAttackerPos(playerPos: THREE.Vector3): THREE.Vector3 | null {
    for (let i = 0; i < enemies.length; i++) {
      const en = enemies[i];
      if (!en.alive || en.dying || en.staggerTimer > 0) continue;

      const dist = Math.hypot(playerPos.x - en.root.position.x, playerPos.z - en.root.position.z);
      if (en.attackState === 'dash_execute' && dist <= 4.5) {
        return en.root.position.clone();
      }
      if (en.attackState === 'dash_windup' && en.stateTimer <= 0.24 && dist <= 7.5) {
        return en.root.position.clone();
      }
      if (
        en.attackState === 'slam_windup' &&
        en.stateTimer <= 0.26 &&
        Math.hypot(playerPos.x - en.slamTargetX, playerPos.z - en.slamTargetZ) <=
          ENEMY_SLAM_RADIUS + 0.65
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
      clearEnemySlamTelegraph(en);
      scene.remove(en.root);
      en.armorMat.dispose();
      en.spikeMat.dispose();
      en.eyeMat.dispose();
      en.auraRing.material.dispose();
      if (en.eliteRing) en.eliteRing.material.dispose();
      if (en.eliteCrown) en.eliteCrown.material.dispose();
      (en.hpBarSprite.material as THREE.SpriteMaterial).dispose();
      const barData = hpBarCanvases.get(en);
      if (barData) {
        barData.tex.dispose();
      }
      if (en.hpWrap && en.hpWrap.parentNode) {
        en.hpWrap.parentNode.removeChild(en.hpWrap);
      }
    }
    hpBarCanvases.clear();
    enemies.length = 0;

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
