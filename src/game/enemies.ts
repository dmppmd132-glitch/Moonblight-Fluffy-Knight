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
  /** 本幀擊殺的怪物數量 */
  killedCount: number;
  /** 本幀怪物攻擊對玩家造成的總傷害 */
  playerDamaged: number;
  /** 本幀命中玩家的怪物世界座標（無命中時為 null） */
  attackerPos: THREE.Vector3 | null;
  /** 本幀磁吸拾取到的微光碎片數量 */
  collectedShards: number;
}

export interface EnemyEntity {
  id: number;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  mantlePivot: THREE.Group;
  armorMat: THREE.MeshStandardMaterial;
  spikeMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  auraRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  hpWrap: HTMLDivElement | null;
  hpFill: HTMLDivElement | null;
  hpBarSprite: THREE.Sprite;
  hp: number;
  maxHp: number;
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
    playerInvulnerable?: boolean
  ) => EnemyUpdateResult;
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

const _projVec = new THREE.Vector3();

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
  ratio: number
): void {
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(9, 13, 23, 0.88)';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, w - 2, h - 2);

  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped > 0) {
    const grad = ctx.createLinearGradient(3, 0, w - 3, 0);
    grad.addColorStop(0, '#dc2626');
    grad.addColorStop(1, '#fb7185');
    ctx.fillStyle = grad;
    ctx.fillRect(3, 3, (w - 6) * clamped, h - 6);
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

  // 共用幾何體（統一於 dispose() 釋放）
  const sharedGeos = {
    core: new THREE.IcosahedronGeometry(0.48, 1),
    spike: new THREE.ConeGeometry(0.11, 0.52, 5),
    shard: new THREE.ConeGeometry(0.14, 0.65, 4),
    eye: new THREE.SphereGeometry(0.068, 10, 8),
    aura: new THREE.RingGeometry(0.48, 0.62, 24),
    shadow: new THREE.CircleGeometry(0.55, 20),
    particle: new THREE.OctahedronGeometry(0.08, 0),
    lootShard: new THREE.OctahedronGeometry(0.14, 0),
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
  const droppedShards: DroppedShard[] = [];
  const enemies: EnemyEntity[] = [];
  const hpBarCanvases = new Map<
    EnemyEntity,
    { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: THREE.CanvasTexture }
  >();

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
  }

  function spawnDroppedShards(x: number, z: number): void {
    const baseCount = 3 + Math.floor(Math.random() * 3); // 基礎 3~5 顆微光碎片
    const count = Math.max(1, Math.ceil(baseCount * activeMapConfig.shardDropMultiplier));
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
    if (en.hpFill) {
      en.hpFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    }
    const barData = hpBarCanvases.get(en);
    if (barData) {
      drawWorldHpBar(barData.ctx, barData.canvas, ratio);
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
    waveOpts?: { tag?: string; noRespawn?: boolean }
  ): EnemyEntity {
    const root = new THREE.Group();
    root.position.set(spawnX, sampleGroundY(spawnX, spawnZ), spawnZ);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 1.05;
    root.add(bodyPivot);

    const armorMat = new THREE.MeshStandardMaterial({
      color: coreBaseColor,
      emissive: coreBaseEmissive,
      emissiveIntensity: coreBaseEmissiveIntensity,
      roughness: 0.35,
      metalness: 0.75,
    });
    const spikeMat = new THREE.MeshStandardMaterial({
      color: 0x1c192b,
      roughness: 0.25,
      metalness: 0.88,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: eyeBrightColor,
      emissive: activeMapConfig.crystalColor,
      emissiveIntensity: 3.1,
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

    const contactShadow = new THREE.Mesh(sharedGeos.shadow, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.014;
    root.add(contactShadow);

    const auraRing = new THREE.Mesh(
      sharedGeos.aura,
      new THREE.MeshBasicMaterial({
        color: activeMapConfig.crystalColor,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.022;
    root.add(auraRing);

    // 3D 頭頂公告板血條（當未提供 camera 進行 DOM 投影時自動顯示）
    const hpCanvas = document.createElement('canvas');
    hpCanvas.width = 128;
    hpCanvas.height = 18;
    const hpCtx = hpCanvas.getContext('2d')!;
    drawWorldHpBar(hpCtx, hpCanvas, 1);
    const hpTex = new THREE.CanvasTexture(hpCanvas);
    hpTex.colorSpace = THREE.SRGBColorSpace;
    const hpSpriteMat = new THREE.SpriteMaterial({
      map: hpTex,
      transparent: true,
      depthTest: false,
    });
    const hpBarSprite = new THREE.Sprite(hpSpriteMat);
    hpBarSprite.position.set(0, 2.08, 0);
    hpBarSprite.scale.set(1.25, 0.18, 1);
    hpBarSprite.visible = activeCamera === null;
    root.add(hpBarSprite);

    scene.add(root);

    let hpWrap: HTMLDivElement | null = null;
    let hpFill: HTMLDivElement | null = null;
    if (enemyHudLayer) {
      hpWrap = document.createElement('div');
      hpWrap.className = 'enemy-hp-wrap';
      hpWrap.innerHTML = `<div class="enemy-hp-track"><div class="enemy-hp-fill"></div></div>`;
      hpWrap.style.opacity = activeCamera ? '1' : '0';
      enemyHudLayer.appendChild(hpWrap);
      hpFill = hpWrap.querySelector('.enemy-hp-fill') as HTMLDivElement;
    }

    const entity: EnemyEntity = {
      id,
      root,
      bodyPivot,
      mantlePivot,
      armorMat,
      spikeMat,
      eyeMat,
      auraRing,
      hpWrap,
      hpFill,
      hpBarSprite,
      hp: scaledMaxHp,
      maxHp: scaledMaxHp,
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
      });
      resolveCollisions(en);
      spawnBurst(
        en.root.position.x,
        en.root.position.y + 0.9,
        en.root.position.z,
        activeMapConfig.crystalColor,
        10,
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
    enemies.push(createShadowFiend(nextEnemyId++, sx, sz));
  }

  function applyDamageToEnemy(
    en: EnemyEntity,
    hitbox: SwordHitbox,
    dx: number,
    dz: number,
    dist: number
  ): boolean {
    en.hp = Math.max(0, en.hp - hitbox.damage);
    syncHpUi(en);

    const nx = dist > 0.01 ? dx / dist : hitbox.forward.x;
    const nz = dist > 0.01 ? dz / dist : hitbox.forward.z;
    const baseKnock = hitbox.comboStep === 3 ? 13.5 : 10.0;
    const knockPower = baseKnock * (hitbox.knockbackScale ?? 1);
    en.vx = nx * knockPower;
    en.vz = nz * knockPower;
    en.telegraphTimer = 0;
    if (hitbox.slowDuration && hitbox.slowDuration > 0) {
      en.slowTimer = Math.max(en.slowTimer, hitbox.slowDuration);
    }
    en.eyeMat.emissive.setHex(activeMapConfig.crystalColor);
    en.eyeMat.emissiveIntensity = 3.1;
    en.auraRing.material.color.setHex(activeMapConfig.crystalColor);
    en.auraRing.material.opacity = 0.32;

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
      0x7dd3fc,
      hitbox.comboStep === 3 ? 18 : 13,
      6.8,
      0.38
    );

    soundManager.playHit();

    if (en.hp <= 0) {
      en.dying = true;
      en.deathTimer = 0.34;
      en.telegraphTimer = 0;
      if (en.hpWrap) {
        en.hpWrap.style.opacity = '0';
      }
      en.hpBarSprite.visible = false;

      spawnBurst(
        en.root.position.x,
        en.root.position.y + 1.05,
        en.root.position.z,
        activeMapConfig.crystalColor,
        18,
        7.2,
        0.55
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
      spawnDroppedShards(en.root.position.x, en.root.position.z);
      return true;
    }

    return false;
  }

  function checkSwordHits(
    swordHitbox: SwordHitbox | readonly SwordHitbox[]
  ): { didHit: boolean; killedCount: number } {
    const hitboxes: readonly SwordHitbox[] = Array.isArray(swordHitbox)
      ? swordHitbox
      : [swordHitbox];

    let didHit = false;
    let killedCount = 0;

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
        const hitByArc = hb.reach > 0 && dist < hb.reach && (hb.isRadial ? true : dot > -0.2);
        const hitByBlade = bladeDist < hb.radius + 0.55;

        if (hitByArc || hitByBlade) {
          hitSet.add(en);
          didHit = true;
          hb.onHit?.(ex, ez);
          const killed = applyDamageToEnemy(en, hb, dx, dz, dist);
          if (killed) {
            killedCount += 1;
          }
        }
      }
    }

    return { didHit, killedCount };
  }

  function update(
    delta: number,
    playerPos: THREE.Vector3,
    swordHitbox: SwordHitbox | readonly SwordHitbox[],
    camera?: THREE.Camera,
    playerInvulnerable = false
  ): EnemyUpdateResult {
    const dt = Math.min(Math.max(delta, 0), 0.05);
    if (camera) {
      activeCamera = camera;
    }

    if (dt <= 0) {
      return { didHit: false, killedCount: 0, playerDamaged: 0, attackerPos: null, collectedShards: 0 };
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
        en.bodyPivot.scale.setScalar(Math.max(0.01, ratio));
        en.bodyPivot.position.y = 1.05 + (1 - ratio) * 0.65;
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
          en.bodyPivot.scale.setScalar(1);
          en.armorMat.emissive.copy(coreBaseEmissive);
          en.armorMat.emissiveIntensity = coreBaseEmissiveIntensity;
          en.spikeMat.emissive.setHex(0x000000);
          en.spikeMat.emissiveIntensity = 0;
          en.eyeMat.emissive.setHex(activeMapConfig.crystalColor);
          en.eyeMat.emissiveIntensity = 3.1;
          en.auraRing.material.color.setHex(activeMapConfig.crystalColor);
          en.auraRing.material.opacity = 0.32;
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
          syncHpUi(en);
          en.vx = 0;
          en.vz = 0;
          en.flashTimer = 0;
          en.telegraphTimer = 0;
          en.slowTimer = 0;
          en.attackCooldown = 0.6;
          en.eyeMat.emissive.setHex(activeMapConfig.crystalColor);
          en.eyeMat.emissiveIntensity = 3.1;
          en.auraRing.material.color.setHex(activeMapConfig.crystalColor);
          en.auraRing.material.opacity = 0.32;
          en.bodyPivot.scale.setScalar(1);
          en.alive = true;
          en.root.visible = true;
          spawnBurst(
            en.root.position.x,
            en.root.position.y + 0.9,
            en.root.position.z,
            activeMapConfig.crystalColor,
            12,
            4.5,
            0.45
          );
        }
        continue;
      }

      // 閃光計時歸位（涵蓋受擊閃白與攻擊紅光閃爍）
      if (en.flashTimer > 0) {
        en.flashTimer -= dt;
        if (en.flashTimer <= 0) {
          en.armorMat.emissive.copy(coreBaseEmissive);
          en.armorMat.emissiveIntensity = coreBaseEmissiveIntensity;
          en.spikeMat.emissive.setHex(0x000000);
          en.spikeMat.emissiveIntensity = 0;
          en.eyeMat.emissive.setHex(activeMapConfig.crystalColor);
          en.eyeMat.emissiveIntensity = 3.1;
          en.auraRing.material.color.setHex(activeMapConfig.crystalColor);
          en.auraRing.material.opacity = 0.32;
        }
      }

      // 懸浮呼吸與暗影披風旋轉
      en.bodyPivot.position.y = 1.05 + Math.sin(elapsed * 2.6 + en.phase) * 0.16;
      en.mantlePivot.rotation.y += dt * 1.4;

      const dx = playerPos.x - en.root.position.x;
      const dz = playerPos.z - en.root.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 16) {
        // 主動追擊模式
        const dirX = dist > 0.05 ? dx / dist : Math.sin(en.root.rotation.y);
        const dirZ = dist > 0.05 ? dz / dist : Math.cos(en.root.rotation.y);
        if (dist > 0.05) {
          const targetYaw = Math.atan2(dx, dz);
          en.root.rotation.y = lerpAngle(en.root.rotation.y, targetYaw, 1 - Math.exp(-6 * dt));
        }

        if (en.slowTimer > 0) {
          en.slowTimer = Math.max(0, en.slowTimer - dt);
        }

        if (dist > 1.15) {
          const chaseSpeed = en.slowTimer > 0 ? 1.05 : 2.35;
          en.root.position.x += dirX * chaseSpeed * dt;
          en.root.position.z += dirZ * chaseSpeed * dt;
        }

        if (en.attackCooldown > 0) {
          en.attackCooldown = Math.max(0, en.attackCooldown - dt);
        }

        if (dist < 1.35) {
          if (en.attackCooldown > 0 && en.attackCooldown <= 0.25 && en.flashTimer <= 0) {
            en.eyeMat.emissiveIntensity = 5.2;
            en.auraRing.material.opacity = 0.62;
          }

          if (en.attackCooldown <= 0) {
            en.attackCooldown = 1.4;
            en.telegraphTimer = 0;

            // 攻擊瞬間向前微幅突刺並發出紅光閃爍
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
              playerDamaged += enemyAttackDamage;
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
          en.root.position.y + en.bodyPivot.position.y + 1.05,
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
        en.hpBarSprite.position.y = en.bodyPivot.position.y + 1.05;
      }
    }

    updateParticles(dt);
    const collectedShards = updateDroppedShards(dt, playerPos);

    return {
      didHit: hitRes.didHit,
      killedCount: hitRes.killedCount,
      playerDamaged,
      attackerPos,
      collectedShards,
    };
  }

  function dispose(): void {
    for (let i = 0; i < enemies.length; i++) {
      const en = enemies[i];
      scene.remove(en.root);
      en.armorMat.dispose();
      en.spikeMat.dispose();
      en.eyeMat.dispose();
      en.auraRing.material.dispose();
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
