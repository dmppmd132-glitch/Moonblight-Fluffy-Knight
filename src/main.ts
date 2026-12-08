import React from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BattleResultOverlay,
  type BattleResult,
  type BossRushResultSummary,
} from './components/BattleResultOverlay';
import { BossRushChoiceOverlay } from './components/BossRushChoiceOverlay';
import { CampfireMenu, type CampfireMenuMode } from './components/CampfireMenu';
import {
  createCampfireScene,
  type CampfireSceneController,
} from './game/campfireScene';
import { createBoss, type BossController, type BossType } from './game/boss';
import {
  applySpiritBlessingToStats,
  BossRushManager,
  calculateBossRushRewards,
  formatBossRushTime,
  getBossRushWaveSpec,
  type BossRushTrialCompletionSummary,
  type BossRushWaveSpec,
} from './game/bossRush';
import {
  createEnemyManager,
  type EnemyArchetype,
  type EnemyEntity,
  type EnemyManager,
} from './game/enemies';
import { MAP_CONFIGS, type MapId } from './game/maps';
import {
  createPlayer,
  type CloakId,
  type PlayerController,
  type SkinId,
  type WeaponType,
} from './game/player';
import { CLOAK_CONFIGS, SKIN_CONFIGS, resolveTrailColors } from './game/skinConfigs';
import type { SpiritCosmeticId, SpiritSkillId } from './game/forgeAndSpirits';
import { WEAPON_CONFIGS } from './game/weapons';
import { saveManager } from './game/saveData';
import { soundManager } from './game/sound';
import { createWorld, type WorldController } from './game/world';
import {
  disposeCombatPopups,
  initCombatPopups,
  updateCombatPopups,
} from './game/combatPopups';
import './index.css';
import './pwa';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
} else if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      registration.unregister().catch(() => {});
    }
  });
  if ('caches' in window) {
    caches.keys().then((keys) => {
      for (const key of keys) {
        if (key.includes('workbox') || key.includes('threejs')) {
          caches.delete(key).catch(() => {});
        }
      }
    });
  }
}

// =========================================================================
// 1. 離線狀態與 PWA 新版本一鍵更新通知
// =========================================================================
const offlineBanner = document.getElementById('offline-banner') as HTMLElement;
function syncOnlineStatus(): void {
  offlineBanner.classList.toggle('visible', !navigator.onLine);
}
window.addEventListener('online', syncOnlineStatus);
window.addEventListener('offline', syncOnlineStatus);
syncOnlineStatus();

const updateBanner = document.getElementById('update-banner') as HTMLElement;
const btnApplyUpdate = document.getElementById('btn-apply-update') as HTMLButtonElement;
const btnDismissUpdate = document.getElementById('btn-dismiss-update') as HTMLButtonElement;

window.addEventListener('pwa:update-available', () => {
  updateBanner.classList.add('visible');
});

btnApplyUpdate.addEventListener('click', () => {
  btnApplyUpdate.textContent = '更新中…';
  btnApplyUpdate.disabled = true;
  window.dispatchEvent(new CustomEvent('pwa:apply-update'));
});

btnDismissUpdate.addEventListener('click', () => {
  updateBanner.classList.remove('visible');
});

// =========================================================================
// 2. Web Audio 解鎖與背景恢復已由 soundManager 統一防重複掛載管理
// =========================================================================

// =========================================================================
// 3. WebGL Renderer & Software WebGL Guard (iPhone 15 Retina 最佳化)
// =========================================================================
const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;
const loadingStatus = document.getElementById('loading-status') as HTMLElement;

const isSoftwareGl = (() => {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (!probe) return true;
  const ext = probe.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
  const gpu = String(probe.getParameter(param));
  probe.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
})();

function getTargetPixelRatio(): number {
  if (isSoftwareGl) return 1;
  return Math.min(window.devicePixelRatio || 1, 2);
}

const container = document.getElementById('game-container') as HTMLElement;
const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
  logarithmicDepthBuffer: false,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setPixelRatio(getTargetPixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !isSoftwareGl;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  loadingStatus.textContent = 'WebGL 畫面已暫停，正在恢復渲染…';
  loadingOverlay.classList.remove('hidden');
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  loadingOverlay.classList.add('hidden');
});

renderer.domElement.addEventListener(
  'pointerdown',
  (e) => {
    if (gamePhase !== 'campfire' || !campfire) return;
    soundManager.unlock();
    campfire.handleTap(e.clientX, e.clientY, renderer.domElement);
  },
  { passive: true }
);

// =========================================================================
// 4. 階段狀態管理（篝火營地主選單 vs 戰鬥關卡）與共用環境反射貼圖
// =========================================================================
type GamePhase = 'campfire' | 'combat';

interface LockOnReticle {
  group: THREE.Group;
  outerRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  innerRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  dispose: () => void;
}

type LockedTargetRef =
  | { kind: 'boss'; boss: BossController }
  | { kind: 'enemy'; enemy: EnemyEntity };

interface OutpostGuardState {
  triggered: boolean;
  completed: boolean;
  guards: EnemyEntity[];
}

interface CombatSession {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: WorldController;
  player: PlayerController;
  enemyManager: EnemyManager | null;
  boss: BossController | null;
  prewarmedBoss: BossController | null;
  lockReticle: LockOnReticle;
  outpostGuards: Map<string, OutpostGuardState>;
}

const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
pmremGenerator.dispose();

let saveData = saveManager.load();
let gamePhase: GamePhase = 'campfire';
let menuMode: CampfireMenuMode = 'menu';
let combatMode: 'stage' | 'boss_rush' = 'stage';
let selectedWeapon: WeaponType = saveData.equippedWeapon;
let selectedMapId: MapId = 'moonlight_ruins';
let campfire: CampfireSceneController | null = null;
let combatSession: CombatSession | null = null;
const bossRushManager = new BossRushManager();

const campfireMenuRoot = createRoot(document.getElementById('campfire-menu-root') as HTMLElement);

// =========================================================================
// 7. 粒子特效系統（預先配置物件池，戰鬥中不反覆建立與銷毀材質）
// =========================================================================
interface BurstParticle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}
const BURST_POOL_SIZE = 72;
const particles: BurstParticle[] = [];
const particleGeo = new THREE.OctahedronGeometry(0.08, 0);
let burstPoolCursor = 0;

function initBurstParticlePool(scene: THREE.Scene): void {
  clearBurstParticles();
  for (let i = 0; i < BURST_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(particleGeo, mat);
    mesh.visible = false;
    scene.add(mesh);
    particles.push({
      mesh,
      active: false,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.45,
      gravity: 11,
    });
  }
  burstPoolCursor = 0;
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
  if (particles.length === 0) return;

  for (let i = 0; i < count; i++) {
    let p: BurstParticle | null = null;
    for (let j = 0; j < particles.length; j++) {
      const idx = (burstPoolCursor + j) % particles.length;
      if (!particles[idx].active) {
        burstPoolCursor = (idx + 1) % particles.length;
        p = particles[idx];
        break;
      }
    }
    if (!p) {
      p = particles[burstPoolCursor];
      burstPoolCursor = (burstPoolCursor + 1) % particles.length;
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

function clearBurstParticles(): void {
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.mesh.parent?.remove(p.mesh);
    p.mesh.material.dispose();
  }
  particles.length = 0;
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
    const floorY = combatSession?.world.getGroundHeight(p.mesh.position.x, p.mesh.position.z) ?? 0;
    p.mesh.position.y = Math.max(floorY + 0.04, p.mesh.position.y + p.vy * dt);
    p.mesh.position.z += p.vz * dt;
    p.mesh.rotation.x += 7 * dt;
    p.mesh.rotation.y += 6 * dt;
    const t = p.life / p.maxLife;
    p.mesh.scale.setScalar(t);
    p.mesh.material.opacity = t;
  }
}

// =========================================================================
// 8. HUD、戰鬥狀態、虛擬搖桿、攝影機環繞與按鈕綁定
// =========================================================================
const ULTIMATE_COOLDOWN_SEC = 15;

const combatState = {
  playerHp: 100,
  maxHp: 100,
  potions: 3,
  ultimateCooldownTimer: 0,
  sessionShards: 0,
  sessionKills: 0,
  bankedShards: 0,
  battleResult: 'playing' as BattleResult,
  hitstopTimer: 0,
  bulletTimeTimer: 0,
  comboCount: 0,
  maxCombo: 0,
  comboTimer: 0,
  stageCleared: false,
  defeatedBossType: null as BossType | null,
  newlyUnlockedCosmetics: [] as string[],
  bossHp: 0,
  bossMaxHp: 650,
  bossPoise: 210,
  bossMaxPoise: 210,
  bossStaggered: false,
  bossShielded: false,
  bossName: '',
  bossSpawned: false,
  bossVictoryDelayTimer: -1,
  bossRushTransitionTimer: -1,
  bossRushChoiceOpen: false,
  bossRushSummary: null as BossRushResultSummary | null,
  lockedTarget: null as LockedTargetRef | null,
};

const cameraState = {
  yaw: 0,
  pitch: 0.42,
  distance: 6.4,
  targetX: 0,
  targetY: 0.9,
  targetZ: 4.5,
  shakeTimer: 0,
  shakeDuration: 0.1,
  shakeIntensity: 0,
  shakePhase: 0,
};

function triggerCameraShake(duration: number, intensity: number): void {
  const currentRem =
    cameraState.shakeTimer > 0 && cameraState.shakeDuration > 0
      ? (cameraState.shakeTimer / cameraState.shakeDuration) * cameraState.shakeIntensity
      : 0;
  if (intensity >= currentRem || cameraState.shakeTimer <= 0) {
    cameraState.shakeDuration = duration;
    cameraState.shakeTimer = duration;
    cameraState.shakeIntensity = intensity;
  } else {
    cameraState.shakeTimer = Math.max(cameraState.shakeTimer, duration * 0.6);
  }
}

const playerHpFill = document.getElementById('player-hp-fill') as HTMLElement;
const playerHpText = document.getElementById('player-hp-text') as HTMLElement;
const playerStaminaFill = document.getElementById('player-stamina-fill') as HTMLElement;
const playerUltFill = document.getElementById('player-ult-fill') as HTMLElement;
const playerUltText = document.getElementById('player-ult-text') as HTMLElement;
const killCounterEl = document.getElementById('kill-counter') as HTMLElement;
const sessionShardCountEl = document.getElementById('session-shard-count') as HTMLElement;
const stageStatusHudEl = document.getElementById('stage-status-hud') as HTMLElement;
const stageStatusTextEl = document.getElementById('stage-status-text') as HTMLElement;
const bossRushWaveTextEl = document.getElementById('boss-rush-wave-text') as HTMLElement;
const bossRushTimerTextEl = document.getElementById('boss-rush-timer-text') as HTMLElement;
const btnPotion = document.getElementById('btn-potion') as HTMLElement;
const potionLabelEl = document.getElementById('potion-label') as HTMLElement;
const potionCooldownMask = document.getElementById('potion-cooldown-mask') as HTMLElement;
const dodgeCooldownMask = document.getElementById('dodge-cooldown-mask') as HTMLElement;
const btnUltimate = document.getElementById('btn-ultimate') as HTMLElement;
const ultimateLabelEl = document.getElementById('ultimate-label') as HTMLElement;
const ultimateCooldownMask = document.getElementById('ultimate-cooldown-mask') as HTMLElement;
const damageVignette = document.getElementById('damage-vignette') as HTMLElement;
const bulletTimeVignette = document.getElementById('bullet-time-vignette') as HTMLElement;
const bossHudEl = document.getElementById('boss-hud') as HTMLElement;
const bossHudName = document.getElementById('boss-hud-name') as HTMLElement;
const bossHpFill = document.getElementById('boss-hp-fill') as HTMLElement;
const bossPoiseFill = document.getElementById('boss-poise-fill') as HTMLElement;
const bossHpText = document.getElementById('boss-hud-hp-text') as HTMLElement;
const bossAlertBanner = document.getElementById('boss-alert-banner') as HTMLElement;
const musouComboBadge = document.getElementById('musou-combo-badge') as HTMLElement;
const comboHudEl = document.getElementById('combo-counter-hud') as HTMLElement;
const comboNumEl = document.getElementById('combo-num') as HTMLElement;
const comboRankEl = document.getElementById('combo-rank') as HTMLElement;
const buffResonanceEl = document.getElementById('buff-resonance') as HTMLElement;
const buffSkyResonanceEl = document.getElementById('buff-sky-resonance') as HTMLElement;
const buffArmorEl = document.getElementById('buff-armor') as HTMLElement;
const buffComboBonusEl = document.getElementById('buff-combo-bonus') as HTMLElement;
let bossAlertHideTimeout: number | null = null;
let comboPopTimeout: number | null = null;
let lastComboLabel = '';
let lastStageStatusText = '';
let lastBossRushWaveLabel = '';
let lastBossRushTimerLabel = '';
let lastStaminaPctStr = '';
let lastInvulnUi = false;
let lastResonanceUi = false;
let lastSkyBuffUi = false;
const lastSafePlayerPos = new THREE.Vector3(0, 0, 70);
let altarHintShown = false;
let bossCrystalResonanceActive = false;
let bossRushPickupShards = 0;

// 78x78 半透明圓形 2D 雷達小地圖（緊貼左上角三條狀態細條下方，靜態地形快取於離屏 Canvas）
const MINIMAP_SIZE = 78;
const minimapCanvas = document.createElement('canvas');
const minimapDpr = Math.min(window.devicePixelRatio || 1, 2);
minimapCanvas.id = 'combat-minimap';
minimapCanvas.width = Math.round(MINIMAP_SIZE * minimapDpr);
minimapCanvas.height = Math.round(MINIMAP_SIZE * minimapDpr);
Object.assign(minimapCanvas.style, {
  position: 'fixed',
  top: 'max(48px, calc(var(--safe-top) + 46px))',
  left: 'max(10px, var(--safe-left))',
  width: `${MINIMAP_SIZE}px`,
  height: `${MINIMAP_SIZE}px`,
  borderRadius: '50%',
  background: 'rgba(9, 13, 23, 0.68)',
  border: '1px solid rgba(148, 163, 184, 0.3)',
  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.42)',
  opacity: '0.88',
  pointerEvents: 'none',
  zIndex: '20',
  display: 'none',
});
document.body.appendChild(minimapCanvas);
const minimapCtx = minimapCanvas.getContext('2d');

const MINIMAP_HALF = MINIMAP_SIZE * 0.5;
const MINIMAP_SCALE = 34 / 88; // 覆蓋 Z ∈ [-81, +88] 三層神域戰場
const toMapX = (wx: number) => MINIMAP_HALF + wx * MINIMAP_SCALE;
const toMapY = (wz: number) => MINIMAP_HALF + (wz - 4) * MINIMAP_SCALE;

const minimapStaticCanvas = document.createElement('canvas');
minimapStaticCanvas.width = minimapCanvas.width;
minimapStaticCanvas.height = minimapCanvas.height;
const minimapStaticCtx = minimapStaticCanvas.getContext('2d');

function redrawMinimapStatic(mapId: MapId): void {
  if (!minimapStaticCtx) return;
  const sctx = minimapStaticCtx;
  sctx.save();
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.clearRect(0, 0, minimapStaticCanvas.width, minimapStaticCanvas.height);
  sctx.setTransform(minimapDpr, 0, 0, minimapDpr, 0, 0);
  sctx.beginPath();
  sctx.arc(MINIMAP_HALF, MINIMAP_HALF, MINIMAP_HALF - 1, 0, Math.PI * 2);
  sctx.clip();

  // 背景淡十字輔助線
  sctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  sctx.lineWidth = 0.8;
  sctx.beginPath();
  sctx.moveTo(MINIMAP_HALF, 3);
  sctx.lineTo(MINIMAP_HALF, MINIMAP_SIZE - 3);
  sctx.moveTo(3, MINIMAP_HALF);
  sctx.lineTo(MINIMAP_SIZE - 3, MINIMAP_HALF);
  sctx.stroke();

  sctx.fillStyle =
    mapId === 'abyssal_throne' ? 'rgba(203, 213, 225, 0.24)' : 'rgba(148, 163, 184, 0.2)';
  sctx.strokeStyle =
    mapId === 'abyssal_throne' ? 'rgba(125, 211, 252, 0.42)' : 'rgba(203, 213, 225, 0.28)';
  sctx.lineWidth = 0.75;

  const drawCircleArea = (wx: number, wz: number, r: number) => {
    sctx.beginPath();
    sctx.arc(toMapX(wx), toMapY(wz), r * MINIMAP_SCALE, 0, Math.PI * 2);
    sctx.fill();
    sctx.stroke();
  };
  const drawRectArea = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const x = toMapX(minX);
    const y = toMapY(minZ);
    const w = (maxX - minX) * MINIMAP_SCALE;
    const h = (maxZ - minZ) * MINIMAP_SCALE;
    sctx.fillRect(x, y, w, h);
    sctx.strokeRect(x, y, w, h);
  };

  if (mapId === 'abyssal_throne') {
    drawCircleArea(0, 66, 16.5); // 第一座浮空島：碎月前庭
    drawRectArea(-4.5, 4.5, 44.5, 52.8); // 南側斷橋起跳台
    drawRectArea(-4.5, 4.5, 28.5, 36.5); // 中島南端接橋台
    drawRectArea(-15.5, 15.5, -4.5, 29.5); // 第二座浮空島：雙翼神殿廣場
    drawRectArea(-22.2, -14.2, 7.5, 16.5); // 西翼斜坡
    drawCircleArea(-29.5, 12.0, 11.5); // 西翼碎月高台
    drawRectArea(14.2, 22.2, 7.5, 16.5); // 東翼斜坡
    drawCircleArea(29.5, 12.0, 11.5); // 東翼星環高台
    drawRectArea(-4.5, 4.5, -10.0, -2.8); // 北側斷橋起跳台
    drawRectArea(-5.2, 5.2, -26.5, -19.5); // 終焉聖壇落地石板
    drawCircleArea(0, -47.0, 25.0); // 第三座浮空島：月蝕終焉聖壇
  } else {
    drawCircleArea(0, 70, 18); // 第一層水鏡前庭
    drawRectArea(-7, 7, 32, 52); // 第一段斜坡
    drawRectArea(-11, 11, -5, 32); // 第二層中央十字廣場
    drawRectArea(-24, 24, 4, 20); // 東西向石橋
    drawCircleArea(-30, 12, 17); // 西側鳥居據點
    drawCircleArea(30, 12, 17); // 東側星象台據點
    drawRectArea(-7, 7, -30, -5); // 第二段發光神橋
    drawCircleArea(0, -56, 25); // 第三層神殿本陣
  }
  sctx.restore();
}
redrawMinimapStatic(selectedMapId);

function drawMinimap(session: CombatSession, elapsed: number): void {
  if (!minimapCtx) return;
  const ctx = minimapCtx;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, minimapCanvas.width, minimapCanvas.height);
  ctx.drawImage(minimapStaticCanvas, 0, 0);

  ctx.setTransform(minimapDpr, 0, 0, minimapDpr, 0, 0);
  ctx.beginPath();
  ctx.arc(MINIMAP_HALF, MINIMAP_HALF, MINIMAP_HALF - 1, 0, Math.PI * 2);
  ctx.clip();

  // 第 3 關「光之橋」與「共鳴水晶塔」即時狀態
  const lightBridges = session.world.getLightBridges?.() ?? [];
  for (let i = 0; i < lightBridges.length; i++) {
    const lb = lightBridges[i];
    const x = toMapX(lb.minX);
    const y = toMapY(lb.minZ);
    const w = (lb.maxX - lb.minX) * MINIMAP_SCALE;
    const h = (lb.maxZ - lb.minZ) * MINIMAP_SCALE;
    ctx.save();
    if (lb.activated) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.56)';
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 1;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    } else {
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.36)';
      ctx.lineWidth = 0.85;
      ctx.strokeRect(x, y, w, h);
    }
    ctx.restore();
  }

  const pylons = session.world.getResonancePylons?.() ?? [];
  for (let i = 0; i < pylons.length; i++) {
    const py = pylons[i];
    ctx.beginPath();
    ctx.arc(toMapX(py.x), toMapY(py.z), py.activated ? 2.4 : 2.1, 0, Math.PI * 2);
    ctx.fillStyle = py.activated ? '#fde047' : '#7dd3fc';
    ctx.fill();
  }

  // 繪製第二層雙據點狀態（未佔領紅點 / 已佔領藍點）
  const outposts = session.world.getOutposts();
  const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.0);
  for (let i = 0; i < outposts.length; i++) {
    const op = outposts[i];
    const ox = toMapX(op.position.x);
    const oy = toMapY(op.position.z);
    ctx.beginPath();
    ctx.arc(ox, oy, op.captured ? 5.2 : 5.5 + pulse * 1.8, 0, Math.PI * 2);
    ctx.fillStyle = op.captured ? 'rgba(56, 189, 248, 0.28)' : 'rgba(239, 68, 68, 0.28)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(ox, oy, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = op.captured ? '#38bdf8' : '#ef4444';
    ctx.fill();
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  // 繪製場上一般怪物微小光點
  if (session.enemyManager) {
    const enemies = session.enemyManager.getEnemies();
    ctx.fillStyle = 'rgba(251, 113, 133, 0.85)';
    for (let i = 0; i < enemies.length; i++) {
      const en = enemies[i];
      if (!en.alive || en.dying || en.hp <= 0) continue;
      ctx.beginPath();
      ctx.arc(toMapX(en.root.position.x), toMapY(en.root.position.z), 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 繪製 Boss 位置（閃耀金點）
  if (session.boss) {
    const bState = session.boss.getState();
    if (bState.alive && !bState.dying && bState.hp > 0) {
      const bx = toMapX(session.boss.root.position.x);
      const by = toMapY(session.boss.root.position.z);
      ctx.beginPath();
      ctx.arc(bx, by, 6 + pulse * 1.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.34)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#fef08a';
      ctx.stroke();
    }
  }

  // 繪製兔子主角座標與面朝方向箭頭
  const pPos = session.player.mesh.position;
  const px = toMapX(pPos.x);
  const py = toMapY(pPos.z);
  const facing = session.player.mesh.rotation.y;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(Math.atan2(fx, -fz));
  ctx.beginPath();
  ctx.moveTo(0, -4.6);
  ctx.lineTo(3.1, 3.4);
  ctx.lineTo(0, 1.8);
  ctx.lineTo(-3.1, 3.4);
  ctx.closePath();
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = '#34d399';
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function showBossAlertBanner(message: string, durationMs = 3000): void {
  bossAlertBanner.textContent = message;
  bossAlertBanner.classList.add('visible');
  if (bossAlertHideTimeout !== null) {
    window.clearTimeout(bossAlertHideTimeout);
  }
  bossAlertHideTimeout = window.setTimeout(() => {
    bossAlertBanner.classList.remove('visible');
    bossAlertHideTimeout = null;
  }, durationMs);
}

function hideBossAlertBanner(): void {
  if (bossAlertHideTimeout !== null) {
    window.clearTimeout(bossAlertHideTimeout);
    bossAlertHideTimeout = null;
  }
  bossAlertBanner.classList.remove('visible');
}

function formatBossRushWaveLabel(spec: BossRushWaveSpec | null): string {
  if (!spec) return 'WAVE 1/3';
  return spec.isEndlessLoop
    ? `無盡第 ${spec.waveNumber} 波`
    : `WAVE ${spec.waveNumber}/3`;
}

function updateBossRushHud(): void {
  if (gamePhase !== 'combat' || combatMode !== 'boss_rush') return;
  const snap = bossRushManager.getSnapshot();
  const waveText = formatBossRushWaveLabel(snap.currentWaveSpec);
  const timerText = formatBossRushTime(snap.elapsedSec);
  if (waveText !== lastBossRushWaveLabel) {
    lastBossRushWaveLabel = waveText;
    bossRushWaveTextEl.textContent = waveText;
  }
  if (timerText !== lastBossRushTimerLabel) {
    lastBossRushTimerLabel = timerText;
    bossRushTimerTextEl.textContent = timerText;
  }
}

function updateStageStatusHud(session: CombatSession | null): void {
  const showStage =
    gamePhase === 'combat' &&
    combatMode === 'stage' &&
    Boolean(session) &&
    !Boolean(session?.boss && combatState.bossHp > 0) &&
    combatState.battleResult === 'playing';
  stageStatusHudEl.classList.toggle('visible', showStage);
  if (!showStage || !session) return;

  const outposts = session.world.getOutposts();
  let capturedCount = 0;
  for (let i = 0; i < outposts.length; i++) {
    if (outposts[i].captured) capturedCount += 1;
  }
  const mapName = MAP_CONFIGS[selectedMapId].name;
  const altarText =
    selectedMapId === 'abyssal_throne'
      ? `${mapName} · 飛越或點亮光之橋前往北側月蝕終焉聖壇`
      : `${mapName} · 前往第三層神殿喚醒首領`;
  const nextText =
    outposts.length > 0 && capturedCount >= outposts.length
      ? altarText
      : `${mapName} · 據點 ${capturedCount}/${outposts.length}`;
  if (nextText !== lastStageStatusText) {
    lastStageStatusText = nextText;
    stageStatusTextEl.textContent = nextText;
  }
}

function updateBossHud(): void {
  const showBoss =
    gamePhase === 'combat' &&
    Boolean(combatSession?.boss) &&
    combatState.bossHp > 0 &&
    combatState.battleResult === 'playing';
  bossHudEl.classList.toggle('visible', showBoss);
  updateStageStatusHud(combatSession);
  if (!showBoss) {
    bossHpFill.classList.remove('shielded');
    return;
  }
  bossHudName.textContent = combatState.bossShielded
    ? `${combatState.bossName} · 月蝕護盾`
    : combatState.bossName;
  const pct = Math.max(
    0,
    Math.min(100, (combatState.bossHp / Math.max(1, combatState.bossMaxHp)) * 100)
  );
  bossHpFill.style.width = `${pct}%`;
  bossHpFill.classList.toggle('shielded', combatState.bossShielded);
  bossHpText.textContent = combatState.bossShielded
    ? `免疫護盾 · ${Math.ceil(combatState.bossHp)} / ${combatState.bossMaxHp}`
    : `${Math.ceil(combatState.bossHp)} / ${combatState.bossMaxHp}`;

  const poisePct = combatState.bossStaggered
    ? 0
    : Math.max(
        0,
        Math.min(100, (combatState.bossPoise / Math.max(1, combatState.bossMaxPoise)) * 100)
      );
  bossPoiseFill.style.width = `${poisePct}%`;
  bossPoiseFill.classList.toggle('broken', combatState.bossStaggered);
}

function updatePlayerHud(): void {
  const pct = Math.max(0, Math.min(100, (combatState.playerHp / combatState.maxHp) * 100));
  playerHpFill.style.width = `${pct}%`;
  playerHpText.textContent = `${Math.ceil(combatState.playerHp)}/${combatState.maxHp}`;
  killCounterEl.textContent = `⚔️ ${combatState.sessionKills}`;
  sessionShardCountEl.textContent = `+${combatState.sessionShards}`;
  potionLabelEl.textContent = String(combatState.potions);
  btnPotion.classList.toggle('empty', combatState.potions <= 0);
}

function syncUltimateUi(): void {
  const cd = combatState.ultimateCooldownTimer;
  const ready = cd <= 0.001;
  const chargePct = ready
    ? 100
    : Math.max(0, Math.min(100, (1 - cd / ULTIMATE_COOLDOWN_SEC) * 100));
  btnUltimate.classList.toggle('ult-ready', ready);
  ultimateLabelEl.textContent = ready ? '無雙' : `${Math.ceil(cd)}s`;
  ultimateCooldownMask.style.transform = `scaleY(${Math.min(1, cd / ULTIMATE_COOLDOWN_SEC).toFixed(3)})`;
  playerUltFill.style.width = `${chargePct.toFixed(1)}%`;
  playerUltFill.classList.toggle('ready', ready);
  playerUltText.classList.toggle('ready', ready);
  playerUltText.textContent = ready ? 'MAX' : `${Math.ceil(cd)}s`;
}

function syncPlayerStatusBars(player: PlayerController, inResonance: boolean): void {
  const staminaPct = Math.max(
    0,
    Math.min(100, (1 - player.getDodgeCooldownRatio()) * 100)
  );
  const staminaStr = `${staminaPct.toFixed(0)}%`;
  if (staminaStr !== lastStaminaPctStr) {
    lastStaminaPctStr = staminaStr;
    playerStaminaFill.style.width = staminaStr;
  }

  const invuln = player.isInvulnerable();
  if (invuln !== lastInvulnUi) {
    lastInvulnUi = invuln;
    playerStaminaFill.classList.toggle('invuln', invuln);
    buffArmorEl.classList.toggle('active', invuln);
  }

  if (inResonance !== lastResonanceUi) {
    lastResonanceUi = inResonance;
    buffResonanceEl.classList.toggle('active', inResonance);
  }

  const hasSkyBuff = player.getSkyBuffRemaining() > 0;
  if (hasSkyBuff !== lastSkyBuffUi) {
    lastSkyBuffUi = hasSkyBuff;
    buffSkyResonanceEl.classList.toggle('active', hasSkyBuff);
  }
}

function getComboShardMultiplier(combo: number): number {
  if (combo >= 100) return 1.5;
  if (combo >= 50) return 1.35;
  if (combo >= 20) return 1.2;
  return 1.0;
}

function syncComboUi(pop = false): void {
  const count = combatState.comboCount;
  const visible = gamePhase === 'combat' && count > 0 && combatState.battleResult === 'playing';
  comboHudEl.classList.toggle('visible', visible);
  if (!visible) {
    comboHudEl.classList.remove('tier-graceful', 'tier-frenzy', 'tier-musou', 'combo-pop');
    comboRankEl.classList.remove('visible');
    buffComboBonusEl.classList.remove('active');
    return;
  }

  comboNumEl.textContent = String(count);
  comboHudEl.classList.toggle('tier-graceful', count >= 20 && count < 50);
  comboHudEl.classList.toggle('tier-frenzy', count >= 50 && count < 100);
  comboHudEl.classList.toggle('tier-musou', count >= 100);

  let rankText = '';
  let bonusText = '';
  if (count >= 100) {
    rankText = '✧ 無雙 ✧';
    bonusText = '✦ 碎片 ×1.5';
  } else if (count >= 50) {
    rankText = '★ 狂熱 ★';
    bonusText = '✦ 碎片 ×1.35';
  } else if (count >= 20) {
    rankText = '✦ 優雅 ✦';
    bonusText = '✦ 碎片 ×1.2';
  }
  comboRankEl.textContent = rankText;
  comboRankEl.classList.toggle('visible', rankText.length > 0);
  buffComboBonusEl.textContent = bonusText;
  buffComboBonusEl.classList.toggle('active', bonusText.length > 0);

  if (pop) {
    comboHudEl.classList.remove('combo-pop');
    void comboHudEl.offsetWidth;
    comboHudEl.classList.add('combo-pop');
    if (comboPopTimeout !== null) window.clearTimeout(comboPopTimeout);
    comboPopTimeout = window.setTimeout(() => {
      comboHudEl.classList.remove('combo-pop');
      comboPopTimeout = null;
    }, 110);
  }
}

updatePlayerHud();
updateBossHud();
syncUltimateUi();
syncComboUi();

function flashDamageVignette(): void {
  damageVignette.style.opacity = '1';
  window.setTimeout(() => {
    damageVignette.style.opacity = '0';
  }, 160);
}

// 虛擬移動搖桿
const joyState = {
  pointerId: null as number | null,
  centerX: 0,
  centerY: 0,
  maxRadius: 46,
  moveX: 0,
  moveY: 0,
};

const joystickZone = document.getElementById('joystick-zone') as HTMLElement;
const joystickBase = document.getElementById('joystick-base') as HTMLElement;
const joystickKnob = document.getElementById('joystick-knob') as HTMLElement;

function updateJoystickFromPointer(clientX: number, clientY: number): void {
  const dx = clientX - joyState.centerX;
  const dy = clientY - joyState.centerY;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, joyState.maxRadius);
  const angle = Math.atan2(dy, dx);
  const kx = Math.cos(angle) * clamped;
  const ky = Math.sin(angle) * clamped;

  joystickKnob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;
  if (dist < 6) {
    joyState.moveX = 0;
    joyState.moveY = 0;
  } else {
    joyState.moveX = kx / joyState.maxRadius;
    joyState.moveY = ky / joyState.maxRadius;
  }
}

joystickZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  soundManager.unlock();
  if (joyState.pointerId !== null) return;
  joyState.pointerId = e.pointerId;
  try {
    joystickZone.setPointerCapture(e.pointerId);
  } catch {
    // 部分 iOS WebKit 環境不支援非直接觸發目標的 pointer capture，交由 window 監聽接手
  }
  const rect = joystickBase.getBoundingClientRect();
  joyState.centerX = rect.left + rect.width / 2;
  joyState.centerY = rect.top + rect.height / 2;
  joystickZone.classList.add('active');
  updateJoystickFromPointer(e.clientX, e.clientY);
});

window.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyState.pointerId) return;
  updateJoystickFromPointer(e.clientX, e.clientY);
});

function clearJoystickState(): void {
  joyState.pointerId = null;
  joyState.moveX = 0;
  joyState.moveY = 0;
  joystickZone.classList.remove('active');
  joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
}

function resetJoystick(e: PointerEvent): void {
  if (e.pointerId !== joyState.pointerId) return;
  clearJoystickState();
}
window.addEventListener('pointerup', resetJoystick);
window.addEventListener('pointercancel', resetJoystick);
window.addEventListener('blur', clearJoystickState);

// 右半邊攝影機觸控旋轉
const camTouch = {
  pointerId: null as number | null,
  lastX: 0,
  lastY: 0,
};
const cameraOrbitZone = document.getElementById('camera-orbit-zone') as HTMLElement;

cameraOrbitZone.addEventListener('pointerdown', (e) => {
  soundManager.unlock();
  if (camTouch.pointerId !== null) return;
  camTouch.pointerId = e.pointerId;
  camTouch.lastX = e.clientX;
  camTouch.lastY = e.clientY;
  cameraOrbitZone.setPointerCapture(e.pointerId);
});

cameraOrbitZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== camTouch.pointerId) return;
  if (combatState.lockedTarget) return;
  const dx = e.clientX - camTouch.lastX;
  const dy = e.clientY - camTouch.lastY;
  camTouch.lastX = e.clientX;
  camTouch.lastY = e.clientY;

  cameraState.yaw -= dx * 0.0062;
  cameraState.pitch = THREE.MathUtils.clamp(cameraState.pitch + dy * 0.0048, 0.18, 1.08);
});

const endCamTouch = (e: PointerEvent) => {
  if (e.pointerId === camTouch.pointerId) {
    camTouch.pointerId = null;
  }
};
cameraOrbitZone.addEventListener('pointerup', endCamTouch);
cameraOrbitZone.addEventListener('pointercancel', endCamTouch);

// 右下角戰鬥按鈕：弱攻 / 閃避 / 跳躍 / 鎖定目標 / 重擊派生 C1~C5
const btnLock = document.getElementById('btn-lock') as HTMLElement;
const lockLabel = document.getElementById('lock-label') as HTMLElement;
const btnSwitchWeapon = document.getElementById('btn-switch-weapon') as HTMLElement;
const switchWeaponLabel = document.getElementById('switch-weapon-label') as HTMLElement;
const skillCooldownMask = document.getElementById('skill-cooldown-mask') as HTMLElement | null;

function createLockOnReticle(scene: THREE.Scene): LockOnReticle {
  const group = new THREE.Group();
  group.visible = false;

  const outerGeo = new THREE.RingGeometry(0.84, 1.0, 24);
  const outerMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(outerGeo, outerMat);
  outerRing.rotation.x = -Math.PI / 2;
  group.add(outerRing);

  const innerGeo = new THREE.RingGeometry(0.54, 0.66, 6);
  const innerMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const innerRing = new THREE.Mesh(innerGeo, innerMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.02;
  group.add(innerRing);

  scene.add(group);

  return {
    group,
    outerRing,
    innerRing,
    dispose: () => {
      scene.remove(group);
      outerGeo.dispose();
      outerMat.dispose();
      innerGeo.dispose();
      innerMat.dispose();
    },
  };
}

function getLockedTargetPosition(target: LockedTargetRef | null): THREE.Vector3 | null {
  if (!target) return null;
  if (target.kind === 'boss') {
    const bState = target.boss.getState();
    return bState.alive && !bState.dying && bState.hp > 0 ? target.boss.root.position : null;
  }
  const en = target.enemy;
  return en.alive && !en.dying && en.hp > 0 ? en.root.position : null;
}

function findBestLockTarget(session: CombatSession, maxRange = 28): LockedTargetRef | null {
  if (session.boss) {
    const bState = session.boss.getState();
    if (bState.alive && !bState.dying && bState.hp > 0) {
      return { kind: 'boss', boss: session.boss };
    }
  }
  if (session.enemyManager) {
    const pPos = session.player.mesh.position;
    const list = session.enemyManager.getEnemies();
    let bestEnemy: EnemyEntity | null = null;
    let bestDistSq = maxRange * maxRange;
    for (let i = 0; i < list.length; i++) {
      const en = list[i];
      if (!en.alive || en.dying || en.hp <= 0) continue;
      const dx = en.root.position.x - pPos.x;
      const dz = en.root.position.z - pPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestEnemy = en;
      }
    }
    if (bestEnemy) {
      return { kind: 'enemy', enemy: bestEnemy };
    }
  }
  return null;
}

function syncLockOnUi(): void {
  const active = Boolean(combatState.lockedTarget);
  btnLock.classList.toggle('locked', active);
  lockLabel.textContent = active ? '鎖定中' : '鎖定';
}

function isCombatInputActive(): boolean {
  return (
    gamePhase === 'combat' &&
    Boolean(combatSession) &&
    combatState.battleResult === 'playing' &&
    !combatState.bossRushChoiceOpen
  );
}

function toggleLockOn(): void {
  if (!isCombatInputActive() || !combatSession) return;
  soundManager.unlock();
  if (combatState.lockedTarget) {
    combatState.lockedTarget = null;
  } else {
    combatState.lockedTarget = findBestLockTarget(combatSession);
  }
  syncLockOnUi();
}

function setWeaponType(next: WeaponType): void {
  selectedWeapon = next;
  const cfg = WEAPON_CONFIGS[selectedWeapon];
  const hex = `#${cfg.themeColor.toString(16).padStart(6, '0')}`;
  switchWeaponLabel.textContent = '重擊';
  btnSwitchWeapon.style.setProperty('--skill-color', hex);
  btnSwitchWeapon.classList.add('skill-ready');
  musouComboBadge.style.borderColor = hex;
}

function handleHeavyPress(): void {
  if (!isCombatInputActive() || !combatSession) return;
  soundManager.unlock();
  combatSession.player.setHeavyHeld(true);
  if (combatSession.player.triggerHeavyAttack()) {
    const pos = combatSession.player.mesh.position;
    const cfg = WEAPON_CONFIGS[combatSession.player.getCurrentWeapon()];
    spawnBurst(pos.x, pos.y + 0.9, pos.z, cfg.themeColor, 14, 4.6, 0.36);
  }
}

function handleHeavyRelease(): void {
  combatSession?.player.setHeavyHeld(false);
}

function handleAttack(): void {
  if (!isCombatInputActive() || !combatSession) return;
  soundManager.unlock();
  combatSession.player.triggerLightAttack();
}

function handleJump(): void {
  if (!isCombatInputActive() || !combatSession) return;
  soundManager.unlock();
  if (combatSession.player.triggerJump()) {
    const pos = combatSession.player.mesh.position;
    spawnBurst(pos.x, pos.y + 0.08, pos.z, 0x94a3b8, 6, 2.2, 0.28);
  }
}

function handleDodge(): void {
  if (!isCombatInputActive() || !combatSession) return;
  soundManager.unlock();
  const pos = combatSession.player.mesh.position;
  const threatPos =
    combatSession.boss?.getImminentAttackOrigin(pos) ??
    combatSession.enemyManager?.getImminentAttackerPos(pos) ??
    null;
  const { trailColor, accentColor } = resolveTrailColors(
    saveData.equippedSkin,
    saveData.equippedCloak
  );
  if (threatPos && combatSession.player.triggerPerfectDodge(threatPos)) {
    combatState.bulletTimeTimer = 0.45;
    bulletTimeVignette.classList.add('active');
    spawnBurst(pos.x, pos.y + 0.65, pos.z, accentColor, 16, 5.2, 0.4);
    showBossAlertBanner('⚡ 極限閃避 · 月光反擊！', 1400);
    return;
  }
  if (combatSession.player.triggerDodge()) {
    spawnBurst(pos.x, pos.y + 0.45, pos.z, trailColor, 10, 3.8, 0.32);
  }
}

const ultTargetsBuffer: THREE.Vector3[] = [];

function triggerUltimate(): void {
  if (!isCombatInputActive() || !combatSession) return;
  if (combatState.ultimateCooldownTimer > 0) return;
  soundManager.unlock();

  ultTargetsBuffer.length = 0;
  if (combatSession.enemyManager) {
    const enemies = combatSession.enemyManager.getEnemies();
    for (let i = 0; i < enemies.length; i++) {
      if (enemies[i].alive && !enemies[i].dying && enemies[i].hp > 0) {
        ultTargetsBuffer.push(enemies[i].root.position);
      }
    }
  }
  const bossUltState = combatSession.boss?.getState();
  if (combatSession.boss && bossUltState && bossUltState.alive && !bossUltState.dying && bossUltState.hp > 0) {
    ultTargetsBuffer.push(combatSession.boss.root.position);
  }

  combatState.ultimateCooldownTimer = ULTIMATE_COOLDOWN_SEC;
  combatSession.player.triggerUltimate(ultTargetsBuffer);

  cameraState.shakeDuration = 0.42;
  cameraState.shakeTimer = 0.42;
  cameraState.shakeIntensity = 0.48;

  const pos = combatSession.player.mesh.position;
  const cfg = WEAPON_CONFIGS[combatSession.player.getCurrentWeapon()];
  spawnBurst(pos.x, pos.y + 1.0, pos.z, 0xfacc15, 18, 6.0, 0.48);
  spawnBurst(pos.x, pos.y + 0.85, pos.z, cfg.themeColor, 14, 5.2, 0.42);
  syncUltimateUi();
}

function handlePotion(): void {
  if (!isCombatInputActive() || !combatSession) return;
  soundManager.unlock();
  if (combatSession.player.usePotion()) {
    const health = combatSession.player.getHealthState();
    combatState.playerHp = health.hp;
    combatState.potions = health.potions;
    updatePlayerHud();
    const pos = combatSession.player.mesh.position;
    spawnBurst(pos.x, pos.y + 0.85, pos.z, 0x34d399, 14, 3.8, 0.4);
  }
}

function bindActionBtn(id: string, onDown: () => void, onUp?: () => void): void {
  const btn = document.getElementById(id) as HTMLElement;
  btn.addEventListener(
    'touchstart',
    () => {
      btn.classList.add('pressed');
    },
    { passive: true }
  );
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    btn.classList.add('pressed');
    onDown();
  });
  const release = (e: PointerEvent) => {
    e.stopPropagation();
    btn.classList.remove('pressed');
    onUp?.();
  };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
  btn.addEventListener('pointerleave', release);
  btn.addEventListener('touchend', () => btn.classList.remove('pressed'), { passive: true });
  btn.addEventListener('touchcancel', () => btn.classList.remove('pressed'), { passive: true });
}

bindActionBtn('btn-attack', handleAttack);
bindActionBtn('btn-jump', handleJump);
bindActionBtn('btn-dodge', handleDodge);
bindActionBtn('btn-potion', handlePotion);
bindActionBtn('btn-lock', toggleLockOn);
bindActionBtn('btn-ultimate', triggerUltimate);
bindActionBtn('btn-switch-weapon', handleHeavyPress, handleHeavyRelease);

// 桌面鍵盤輔助操作
const keys: Record<string, boolean> = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (!isCombatInputActive()) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) handleJump();
  } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    if (!e.repeat) handleDodge();
  } else if (e.code === 'KeyJ' || e.code === 'KeyK' || e.code === 'Enter') {
    if (!e.repeat) handleAttack();
  } else if (e.code === 'KeyH' || e.code === 'KeyR') {
    if (!e.repeat) handlePotion();
  } else if (e.code === 'KeyU') {
    if (!e.repeat) triggerUltimate();
  } else if (e.code === 'KeyQ' || e.code === 'KeyE') {
    e.preventDefault();
    if (!e.repeat) handleHeavyPress();
  } else if (e.code === 'KeyF' || e.code === 'Tab') {
    e.preventDefault();
    if (!e.repeat) toggleLockOn();
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyQ' || e.code === 'KeyE') {
    handleHeavyRelease();
  }
});

// 右上角音效開關與返回篝火
const btnAudio = document.getElementById('btn-audio') as HTMLElement;
const audioLabel = document.getElementById('audio-label') as HTMLElement;
const audioWave = document.getElementById('audio-wave') as HTMLElement;
const audioMuteLine = document.getElementById('audio-mute-line') as HTMLElement;

function syncAudioUi(): void {
  const muted = soundManager.isMuted();
  audioLabel.textContent = muted ? '靜音' : '音效';
  btnAudio.setAttribute('aria-label', muted ? '開啟音效' : '靜音音效');
  audioWave.style.opacity = muted ? '0.18' : '1';
  audioMuteLine.style.display = muted ? 'block' : 'none';
}
syncAudioUi();

function toggleAudioMute(): void {
  soundManager.unlock();
  soundManager.setMuted(!soundManager.isMuted());
  syncAudioUi();
  if (gamePhase === 'campfire') {
    renderCampfireMenu();
  }
}

btnAudio.addEventListener('click', toggleAudioMute);

const btnReturnCampfire = document.getElementById('btn-return-campfire') as HTMLElement;
btnReturnCampfire.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  soundManager.unlock();
  if (gamePhase === 'combat' && combatState.battleResult === 'playing') {
    if (combatMode === 'boss_rush') {
      combatState.bossRushChoiceOpen = false;
      const summary = bossRushManager.failTrial();
      settleBossRushBattle(summary);
    } else {
      settleBattle('victory');
    }
  }
});

const portraitBanner = document.getElementById('portrait-banner') as HTMLElement;
document
  .getElementById('dismiss-portrait')
  ?.addEventListener('click', () => portraitBanner.classList.remove('visible'));

// =========================================================================
// 9. 篝火主選單與戰鬥場景生命週期切換 + 主迴圈
// =========================================================================
function renderCampfireMenu(): void {
  if (gamePhase !== 'campfire') {
    campfireMenuRoot.render(null);
    return;
  }

  campfireMenuRoot.render(
    React.createElement(CampfireMenu, {
      mode: menuMode,
      saveData,
      currentWeapon: selectedWeapon,
      selectedMapId,
      isMuted: soundManager.isMuted(),
      onStartGame: (mapId?: MapId) => {
        soundManager.unlock();
        if (mapId) {
          selectedMapId = mapId;
        }
        enterCombatPhase({ bossRush: false });
      },
      onStartBossRush: () => {
        soundManager.unlock();
        enterCombatPhase({ bossRush: true });
      },
      onChangeMode: (nextMode: CampfireMenuMode) => {
        soundManager.unlock();
        menuMode = nextMode;
        if (nextMode === 'wardrobe') {
          campfire?.setCameraMode('wardrobe');
        } else if (nextMode === 'forge') {
          campfire?.setCameraMode('forge');
        } else {
          campfire?.setCameraMode('main');
        }
        renderCampfireMenu();
      },
      onUnlockOrEquipSkin: (skinId: SkinId) => {
        soundManager.unlock();
        const wasUnlocked = saveData.unlockedSkins.includes(skinId);
        const result = saveManager.unlockAndEquipSkin(skinId);
        saveData = result.data;
        if (result.success) {
          if (!wasUnlocked) {
            soundManager.playUnlockSkin();
          } else {
            soundManager.playSwitchWeapon();
          }
          campfire?.setSkin(saveData.equippedSkin);
        }
        renderCampfireMenu();
      },
      onUnlockOrEquipCloak: (cloakId: CloakId) => {
        soundManager.unlock();
        const wasUnlocked = saveData.unlockedCloaks.includes(cloakId);
        const result = saveManager.unlockAndEquipCloak(cloakId);
        saveData = result.data;
        if (result.success) {
          if (!wasUnlocked) {
            soundManager.playUnlockSkin();
          } else {
            soundManager.playSwitchWeapon();
          }
          campfire?.setCloak(saveData.equippedCloak);
        }
        renderCampfireMenu();
      },
      onUnlockOrEquipWeapon: (weaponId: WeaponType) => {
        soundManager.unlock();
        const wasUnlocked = saveData.unlockedWeapons.includes(weaponId);
        const result = saveManager.unlockAndEquipWeapon(weaponId);
        saveData = result.data;
        if (result.success) {
          selectedWeapon = saveData.equippedWeapon;
          if (!wasUnlocked) {
            soundManager.playUnlockSkin();
          } else if (saveData.equippedWeapon === 'katana') {
            soundManager.playKatanaDraw();
          } else {
            soundManager.playSwitchWeapon();
          }
          campfire?.setWeapon(saveData.equippedWeapon);
        }
        renderCampfireMenu();
      },
      onUnlockMap: (mapId: MapId) => {
        soundManager.unlock();
        const wasUnlocked = saveData.unlockedMaps.includes(mapId);
        const result = saveManager.unlockMap(mapId);
        saveData = result.data;
        if (result.success) {
          if (!wasUnlocked) {
            soundManager.playUnlockSkin();
          }
          selectedMapId = mapId;
        }
        renderCampfireMenu();
      },
      onUpgradeMaxHp: () => {
        soundManager.unlock();
        const result = saveManager.upgradeMaxHp();
        saveData = result.data;
        if (result.success) {
          soundManager.playForgeUpgrade();
        }
        renderCampfireMenu();
      },
      onUpgradeWeapon: (weaponId: WeaponType) => {
        soundManager.unlock();
        const result = saveManager.upgradeWeapon(weaponId);
        saveData = result.data;
        if (result.success) {
          soundManager.playForgeUpgrade();
        }
        renderCampfireMenu();
      },
      onUnlockOrEquipSpiritCosmetic: (cosmeticId: SpiritCosmeticId) => {
        soundManager.unlock();
        const wasUnlocked = saveData.unlockedSpiritCosmetics.includes(cosmeticId);
        const result = saveManager.unlockAndEquipSpiritCosmetic(cosmeticId);
        saveData = result.data;
        if (result.success) {
          if (!wasUnlocked) {
            soundManager.playUnlockSkin();
          } else {
            soundManager.playSwitchWeapon();
          }
        }
        renderCampfireMenu();
      },
      onEquipSpiritSkill: (skillId: SpiritSkillId) => {
        soundManager.unlock();
        const result = saveManager.equipSpiritSkill(skillId);
        saveData = result.data;
        if (result.success) {
          soundManager.playSwitchWeapon();
        }
        renderCampfireMenu();
      },
      onSelectWeapon: (weapon: WeaponType) => {
        soundManager.unlock();
        const result = saveManager.unlockAndEquipWeapon(weapon);
        saveData = result.data;
        if (result.success) {
          selectedWeapon = saveData.equippedWeapon;
          campfire?.setWeapon(selectedWeapon);
          if (selectedWeapon === 'katana') {
            soundManager.playKatanaDraw();
          } else {
            soundManager.playSwitchWeapon();
          }
        }
        renderCampfireMenu();
      },
      onToggleMute: toggleAudioMute,
    })
  );
}

function renderBattleResultOverlay(): void {
  if (gamePhase !== 'combat' || combatState.battleResult === 'playing') {
    campfireMenuRoot.render(null);
    return;
  }

  campfireMenuRoot.render(
    React.createElement(BattleResultOverlay, {
      battleResult: combatState.battleResult,
      mapName: combatMode === 'boss_rush' ? '月蝕無盡試煉' : MAP_CONFIGS[selectedMapId].name,
      sessionKills: combatState.sessionKills,
      sessionShards: combatState.sessionShards,
      bankedShards: combatState.bankedShards,
      newlyUnlockedCosmetics: combatState.newlyUnlockedCosmetics,
      bossRushSummary: combatState.bossRushSummary,
      onReturnToCampfire: () => {
        soundManager.unlock();
        enterCampfirePhase();
      },
    })
  );
}

function clearCombatInputsForOverlay(): void {
  joyState.pointerId = null;
  joyState.moveX = 0;
  joyState.moveY = 0;
  joystickZone.classList.remove('active');
  joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
  camTouch.pointerId = null;
  Object.keys(keys).forEach((code) => {
    keys[code] = false;
  });
  combatSession?.player.setHeavyHeld(false);
}

function spawnBossRushWaveBoss(session: CombatSession, spec: BossRushWaveSpec): void {
  if (session.boss) {
    session.boss.dispose();
    session.boss = null;
  }
  bossCrystalResonanceActive = false;
  combatState.bossShielded = false;
  combatState.lockedTarget = null;
  syncLockOnUi();
  session.lockReticle.group.visible = false;

  session.boss = createBoss(session.scene, spec.bossType, {
    spawnPosition: { x: 0, y: 9, z: -61 },
    obstacles: session.world.getObstacles(),
    getGroundHeight: (x, z) => session.world.getGroundHeight(x, z),
    resolveWorldCollision: (pos, r) => session.world.resolveCollisions(pos, r),
    hpMultiplier: spec.hpMultiplier,
    damageMultiplier: spec.damageMultiplier,
    titleOverride: spec.title,
  });

  const spawnedState = session.boss.getState();
  combatState.bossHp = spawnedState.hp;
  combatState.bossMaxHp = spawnedState.maxHp;
  combatState.bossPoise = spawnedState.poise;
  combatState.bossMaxPoise = spawnedState.maxPoise;
  combatState.bossStaggered = spawnedState.staggered;
  combatState.bossShielded = Boolean(spawnedState.shielded);
  combatState.bossName = spawnedState.name;
  combatState.bossSpawned = true;
  updateBossHud();
  updateBossRushHud();

  cameraState.shakeDuration = 0.42;
  cameraState.shakeTimer = 0.42;
  cameraState.shakeIntensity = 0.34;
  showBossAlertBanner(`⚔️ ${formatBossRushWaveLabel(spec)} · ${spec.title}降臨！`, 3000);
}

function renderBossRushChoiceOverlay(): void {
  if (
    gamePhase !== 'combat' ||
    combatMode !== 'boss_rush' ||
    !combatState.bossRushChoiceOpen ||
    combatState.battleResult !== 'playing'
  ) {
    return;
  }

  const snap = bossRushManager.getSnapshot();
  const settlementRewards = calculateBossRushRewards(snap.clearedWaves, true);
  const nextLoopWaveSpec = getBossRushWaveSpec(snap.currentWave + 1);

  campfireMenuRoot.render(
    React.createElement(BossRushChoiceOverlay, {
      clearedWaves: snap.clearedWaves,
      currentCycle: snap.currentCycle,
      elapsedSec: snap.elapsedSec,
      threeWaveClearTimeSec: snap.firstCycleClearTimeSec,
      settlementRewards,
      nextLoopWaveSpec,
      onSettle: () => {
        soundManager.unlock();
        combatState.bossRushChoiceOpen = false;
        const summary = bossRushManager.settleTrial();
        settleBossRushBattle(summary);
      },
      onContinueEndless: () => {
        soundManager.unlock();
        combatState.bossRushChoiceOpen = false;
        campfireMenuRoot.render(null);
        const nextSpec = bossRushManager.enterEndlessLoop();
        if (combatSession) {
          spawnBossRushWaveBoss(combatSession, nextSpec);
        }
      },
    })
  );
}

function finalizeOverlayUiCleanup(): void {
  clearCombatInputsForOverlay();
  combatState.lockedTarget = null;
  syncLockOnUi();
  if (combatSession) {
    combatSession.lockReticle.group.visible = false;
  }
  lastComboLabel = '';
  musouComboBadge.classList.remove('visible');
  musouComboBadge.textContent = '';
  buffResonanceEl.classList.remove('active');
  buffSkyResonanceEl.classList.remove('active');
  buffArmorEl.classList.remove('active');
  buffComboBonusEl.classList.remove('active');
  lastResonanceUi = false;
  lastSkyBuffUi = false;
  lastInvulnUi = false;

  hideBossAlertBanner();
  minimapCanvas.style.display = 'none';
  updateBossHud();
  renderBattleResultOverlay();
}

function settleBossRushBattle(summary: BossRushTrialCompletionSummary): void {
  if (combatState.battleResult !== 'playing') return;
  combatState.bossRushChoiceOpen = false;
  combatState.battleResult = summary.phase === 'victory_settled' ? 'victory' : 'defeat';

  const banked = summary.rewards.totalShards + bossRushPickupShards;
  combatState.sessionShards = banked;
  combatState.bankedShards = banked;

  const progressRes = saveManager.recordBossRushResult({
    clearedWaves: summary.clearedWaves,
    threeWaveClearTimeSec: summary.threeWaveClearTimeSec,
    shardsEarned: banked,
    defeatedBosses: summary.defeatedBosses,
    maxCombo: combatState.maxCombo,
  });
  saveData = progressRes.data;
  combatState.bossRushSummary = {
    clearedWaves: summary.clearedWaves,
    elapsedSec: summary.elapsedSec,
    threeWaveClearTimeSec: summary.threeWaveClearTimeSec,
    isNewBestWave: progressRes.isNewBestWave,
    isNewBestTime: progressRes.isNewBestTime,
  };
  combatState.newlyUnlockedCosmetics = [
    ...progressRes.newlyUnlockedSkins.map((id) => SKIN_CONFIGS[id].name),
    ...progressRes.newlyUnlockedCloaks.map((id) => CLOAK_CONFIGS[id].name),
  ];
  if (combatState.newlyUnlockedCosmetics.length > 0) {
    soundManager.playUnlockSkin();
  }

  finalizeOverlayUiCleanup();
}

function settleBattle(result: 'victory' | 'defeat'): void {
  if (combatState.battleResult !== 'playing') return;
  combatState.battleResult = result;
  const kept =
    result === 'victory'
      ? combatState.sessionShards
      : Math.floor(combatState.sessionShards * 0.5);
  combatState.bankedShards = kept;

  const progressRes = saveManager.recordBattleProgress({
    mapId: selectedMapId,
    victory: result === 'victory',
    stageCleared: combatState.stageCleared,
    bossDefeated: combatState.defeatedBossType,
    maxCombo: combatState.maxCombo,
    shardsEarned: kept,
  });
  saveData = progressRes.data;
  combatState.bossRushSummary = null;
  combatState.newlyUnlockedCosmetics = [
    ...progressRes.newlyUnlockedSkins.map((id) => SKIN_CONFIGS[id].name),
    ...progressRes.newlyUnlockedCloaks.map((id) => CLOAK_CONFIGS[id].name),
  ];
  if (combatState.newlyUnlockedCosmetics.length > 0) {
    soundManager.playUnlockSkin();
  }

  finalizeOverlayUiCleanup();
}

function disposeCombatSession(): void {
  if (!combatSession) return;
  clearBurstParticles();
  disposeCombatPopups();
  combatSession.lockReticle.dispose();
  combatSession.enemyManager?.dispose();
  combatSession.prewarmedBoss?.dispose();
  combatSession.boss?.dispose();
  combatSession.player.dispose();
  combatSession.world.dispose();
  combatSession = null;
}

function enterCampfirePhase(): void {
  combatSession?.player.setHeavyHeld(false);
  combatState.lockedTarget = null;
  syncLockOnUi();
  lastComboLabel = '';
  musouComboBadge.classList.remove('visible');
  musouComboBadge.textContent = '';
  buffResonanceEl.classList.remove('active');
  buffSkyResonanceEl.classList.remove('active');
  buffArmorEl.classList.remove('active');
  buffComboBonusEl.classList.remove('active');
  lastResonanceUi = false;
  lastSkyBuffUi = false;
  lastInvulnUi = false;
  bossCrystalResonanceActive = false;
  combatState.bossShielded = false;
  bossHpFill.classList.remove('shielded');
  lastStageStatusText = '';
  lastBossRushWaveLabel = '';
  lastBossRushTimerLabel = '';
  stageStatusHudEl.classList.remove('visible');
  combatState.bulletTimeTimer = 0;
  combatState.comboCount = 0;
  combatState.comboTimer = 0;
  combatState.bossRushChoiceOpen = false;
  combatState.bossRushTransitionTimer = -1;
  combatState.bossRushSummary = null;
  bossRushManager.reset();
  bulletTimeVignette.classList.remove('active');
  syncComboUi();
  disposeCombatSession();

  clearCombatInputsForOverlay();

  combatMode = 'stage';
  gamePhase = 'campfire';
  menuMode = 'menu';
  hideBossAlertBanner();
  minimapCanvas.style.display = 'none';
  document.body.classList.add('phase-campfire');
  document.body.classList.remove('phase-combat', 'mode-boss-rush');

  campfire?.dispose();
  campfire = createCampfireScene({
    initialSkin: saveData.equippedSkin,
    initialCloak: saveData.equippedCloak,
    initialWeapon: selectedWeapon,
    initialMode: menuMode,
    aspect: window.innerWidth / window.innerHeight,
  });
  campfire.scene.environment = envTexture;
  campfire.scene.environmentIntensity = 0.34;

  if (!isSoftwareGl) {
    renderer.compile(campfire.scene, campfire.camera);
  }
  renderCampfireMenu();
}

function enterCombatPhase(options: { bossRush?: boolean } = {}): void {
  campfire?.dispose();
  campfire = null;

  const isBossRush = Boolean(options.bossRush);
  combatMode = isBossRush ? 'boss_rush' : 'stage';
  gamePhase = 'combat';
  document.body.classList.remove('phase-campfire');
  document.body.classList.add('phase-combat');
  document.body.classList.toggle('mode-boss-rush', isBossRush);
  campfireMenuRoot.render(null);

  const combatScene = new THREE.Scene();
  combatScene.environment = envTexture;
  combatScene.environmentIntensity = 0.36;

  const combatCamera = new THREE.PerspectiveCamera(
    56,
    window.innerWidth / window.innerHeight,
    0.25,
    180
  );
  const effectiveMapId: MapId = isBossRush ? 'moonlight_ruins' : selectedMapId;
  const mapConfig = MAP_CONFIGS[effectiveMapId];
  const isSkyRuins = !isBossRush && effectiveMapId === 'abyssal_throne';
  redrawMinimapStatic(effectiveMapId);
  const world = createWorld(combatScene, mapConfig);
  initBurstParticlePool(combatScene);
  const player = createPlayer(combatScene);
  player.setSkin(saveData.equippedSkin);
  player.setCloak(saveData.equippedCloak);

  selectedWeapon = saveData.equippedWeapon;
  const equippedWeaponLevel = saveData.weaponLevels[selectedWeapon] || 0;
  player.setWeapon(selectedWeapon, equippedWeaponLevel);
  player.applyUpgrades(
    saveManager.getMaxHp(saveData),
    saveManager.getWeaponDamageMultiplier(saveData, selectedWeapon),
    equippedWeaponLevel
  );
  player.setSpiritLoadout(saveData.equippedSpiritCosmetic, saveData.equippedSpiritSkill);
  setWeaponType(selectedWeapon);

  const pathSpawnPoints: Array<[number, number]> = isSkyRuins
    ? [
        [-4.8, 61.5],
        [4.8, 61.5],
        [0, 50.5],
        [-6.5, 21.5],
        [6.5, 21.5],
        [0, 11.5],
      ]
    : [
        [-3.5, 57],
        [3.5, 57],
        [0, 42],
        [-6.5, 19],
        [6.5, 19],
        [0, 8],
      ];
  const skyCliffPlacements: ReadonlyArray<{
    x: number;
    z: number;
    archetype: EnemyArchetype;
    isElite?: boolean;
  }> = [
    { x: 0.0, z: 32.5, archetype: 'shielded' },
    { x: -25.5, z: 9.5, archetype: 'ranged' },
    { x: -30.5, z: 15.8, archetype: 'ranged' },
    { x: 25.5, z: 9.5, archetype: 'ranged' },
    { x: 30.5, z: 15.8, archetype: 'ranged' },
    { x: 0.0, z: 13.0, archetype: 'blademaster', isElite: true },
    { x: 0.0, z: -4.0, archetype: 'shielded' },
    { x: 0.0, z: -33.0, archetype: 'blademaster', isElite: true },
  ];
  const enemyManager = isBossRush
    ? null
    : createEnemyManager(combatScene, mapConfig, {
        camera: combatCamera,
        obstacles: world.getObstacles(),
        spawnPoints: pathSpawnPoints.slice(
          0,
          Math.min(pathSpawnPoints.length, mapConfig.enemyCount)
        ),
        cliffPlacements: isSkyRuins ? skyCliffPlacements : undefined,
        getGroundHeight: (x, z) => world.getGroundHeight(x, z),
        resolveWorldCollision: (pos, r) => world.resolveCollisions(pos, r),
        isWalkablePoint: world.isWalkablePoint,
      });

  const wave1Spec = isBossRush ? bossRushManager.startTrial() : null;
  if (!isBossRush) {
    bossRushManager.reset();
  }

  const prewarmedBoss = isBossRush
    ? null
    : createBoss(combatScene, mapConfig.bossType, {
        spawnPosition: mapConfig.bossSpawnPosition,
        obstacles: world.getObstacles(),
        getGroundHeight: (x, z) => world.getGroundHeight(x, z),
        resolveWorldCollision: (pos, r) => world.resolveCollisions(pos, r),
        initiallyActive: true,
      });
  const boss: BossController | null = wave1Spec
    ? createBoss(combatScene, wave1Spec.bossType, {
        spawnPosition: { x: 0, y: 9, z: -61 },
        obstacles: world.getObstacles(),
        getGroundHeight: (x, z) => world.getGroundHeight(x, z),
        resolveWorldCollision: (pos, r) => world.resolveCollisions(pos, r),
        initiallyActive: true,
        hpMultiplier: wave1Spec.hpMultiplier,
        damageMultiplier: wave1Spec.damageMultiplier,
        titleOverride: wave1Spec.title,
      })
    : null;

  const outpostGuards = new Map<string, OutpostGuardState>();
  for (const op of world.getOutposts()) {
    if (isBossRush) {
      world.setOutpostCaptured(op.id, true);
    }
    outpostGuards.set(op.id, {
      triggered: isBossRush,
      completed: isBossRush,
      guards: [],
    });
  }

  if (isBossRush) {
    player.setPosition(0, 9, -42, Math.PI);
  }

  const lockReticle = createLockOnReticle(combatScene);

  combatSession = {
    scene: combatScene,
    camera: combatCamera,
    world,
    player,
    enemyManager,
    boss,
    prewarmedBoss,
    lockReticle,
    outpostGuards,
  };

  const health = player.getHealthState();
  combatState.playerHp = health.hp;
  combatState.maxHp = health.maxHp;
  combatState.potions = health.potions;
  combatState.ultimateCooldownTimer = 0;
  combatState.sessionShards = 0;
  combatState.sessionKills = 0;
  combatState.bankedShards = 0;
  combatState.battleResult = 'playing';
  combatState.hitstopTimer = 0;
  combatState.bulletTimeTimer = 0;
  combatState.comboCount = 0;
  combatState.maxCombo = 0;
  combatState.comboTimer = 0;
  combatState.stageCleared = false;
  combatState.defeatedBossType = null;
  combatState.newlyUnlockedCosmetics = [];
  combatState.bossVictoryDelayTimer = -1;
  combatState.bossRushTransitionTimer = -1;
  combatState.bossRushChoiceOpen = false;
  combatState.bossRushSummary = null;
  combatState.lockedTarget = null;
  bossRushPickupShards = 0;

  if (boss) {
    const initialBossState = boss.getState();
    combatState.bossHp = initialBossState.hp;
    combatState.bossMaxHp = initialBossState.maxHp;
    combatState.bossPoise = initialBossState.poise;
    combatState.bossMaxPoise = initialBossState.maxPoise;
    combatState.bossStaggered = initialBossState.staggered;
    combatState.bossShielded = Boolean(initialBossState.shielded);
    combatState.bossName = initialBossState.name;
    combatState.bossSpawned = true;
  } else {
    combatState.bossHp = 0;
    combatState.bossMaxHp = 650;
    combatState.bossPoise = 210;
    combatState.bossMaxPoise = 210;
    combatState.bossStaggered = false;
    combatState.bossShielded = false;
    combatState.bossName = '';
    combatState.bossSpawned = false;
  }

  lastSafePlayerPos.set(0, isBossRush ? 9 : 0, isBossRush ? -42 : 70);
  altarHintShown = false;
  bossCrystalResonanceActive = false;
  syncLockOnUi();
  lastStageStatusText = '';
  lastBossRushWaveLabel = '';
  lastBossRushTimerLabel = '';
  lastStaminaPctStr = '';
  lastInvulnUi = false;
  lastResonanceUi = false;
  lastSkyBuffUi = false;
  playerStaminaFill.style.width = '100%';
  playerStaminaFill.classList.remove('invuln');
  buffResonanceEl.classList.remove('active');
  buffSkyResonanceEl.classList.remove('active');
  buffArmorEl.classList.remove('active');
  buffComboBonusEl.classList.remove('active');
  hideBossAlertBanner();
  bulletTimeVignette.classList.remove('active');
  minimapCanvas.style.display = 'block';
  updatePlayerHud();
  updateBossHud();
  updateBossRushHud();
  syncUltimateUi();
  syncComboUi();
  dodgeCooldownMask.style.transform = 'scaleY(0)';
  potionCooldownMask.style.transform = 'scaleY(0)';
  btnPotion.classList.remove('cooling');

  initCombatPopups();

  cameraState.yaw = 0;
  cameraState.pitch = 0.42;
  cameraState.targetX = 0;
  cameraState.targetY = isBossRush ? 9.92 : 0.92;
  cameraState.targetZ = isBossRush ? -42 : 70;
  cameraState.shakeTimer = 0;
  cameraState.shakeIntensity = 0;
  cameraState.shakePhase = 0;

  if (!isSoftwareGl) {
    renderer.compile(combatScene, combatCamera);
  }
  prewarmedBoss?.setActive(false);

  if (wave1Spec) {
    showBossAlertBanner(`⚔️ WAVE 1/3 · ${wave1Spec.title}降臨神殿競技場！`, 3200);
  }
}

const _moveInput = { x: 0, y: 0 };
const _targetPositions: THREE.Vector3[] = [];

function lerpAngleShortest(from: number, to: number, alpha: number): number {
  const diff = ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return from + diff * alpha;
}

function updateCamera(dt: number, session: CombatSession): void {
  const pPos = session.player.mesh.position;
  const lockedPos = getLockedTargetPosition(combatState.lockedTarget);
  const followRate = 1 - Math.exp(-11 * dt);

  let desiredFocusX = pPos.x;
  let desiredFocusY = pPos.y + 0.92;
  let desiredFocusZ = pPos.z;

  if (lockedPos) {
    const dx = lockedPos.x - pPos.x;
    const dz = lockedPos.z - pPos.z;
    if (dx * dx + dz * dz > 0.04) {
      const desiredYaw = Math.atan2(-dx, -dz);
      const yawAlpha = 1 - Math.exp(-7.5 * dt);
      cameraState.yaw = lerpAngleShortest(cameraState.yaw, desiredYaw, yawAlpha);
    }
    // 魂系過肩構圖：角色維持偏下，略微將焦點向鎖定目標推移
    desiredFocusX = THREE.MathUtils.lerp(pPos.x, lockedPos.x, 0.22);
    desiredFocusZ = THREE.MathUtils.lerp(pPos.z, lockedPos.z, 0.22);
    desiredFocusY = pPos.y + 1.05;
  }

  cameraState.targetX = THREE.MathUtils.lerp(cameraState.targetX, desiredFocusX, followRate);
  cameraState.targetY = THREE.MathUtils.lerp(cameraState.targetY, desiredFocusY, followRate);
  cameraState.targetZ = THREE.MathUtils.lerp(cameraState.targetZ, desiredFocusZ, followRate);

  const horizDist = Math.cos(cameraState.pitch) * cameraState.distance;
  const vertDist = Math.sin(cameraState.pitch) * cameraState.distance;

  let shakeX = 0;
  let shakeY = 0;
  if (cameraState.shakeTimer > 0) {
    cameraState.shakeTimer = Math.max(0, cameraState.shakeTimer - dt);
    cameraState.shakePhase += dt * 95;
    const norm =
      cameraState.shakeDuration > 0 ? cameraState.shakeTimer / cameraState.shakeDuration : 0;
    const amp = norm * norm * cameraState.shakeIntensity;
    shakeX = Math.sin(cameraState.shakePhase) * amp;
    shakeY = Math.cos(cameraState.shakePhase * 0.85) * amp * 0.72;
    if (cameraState.shakeTimer <= 0) {
      cameraState.shakeIntensity = 0;
    }
  }

  session.camera.position.set(
    cameraState.targetX + Math.sin(cameraState.yaw) * horizDist + shakeX,
    cameraState.targetY + vertDist + shakeY,
    cameraState.targetZ + Math.cos(cameraState.yaw) * horizDist
  );
  session.camera.lookAt(cameraState.targetX, cameraState.targetY, cameraState.targetZ);
}

const clock = new THREE.Clock();

function afterDraw(cb: () => void): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      window.setTimeout(cb, 80);
    }
  };
  window.setTimeout(poll, 5);
}

function getCombinedMoveInput(): { x: number; y: number } {
  let ix = joyState.moveX;
  let iy = joyState.moveY;
  if (keys['KeyA'] || keys['ArrowLeft']) ix -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) ix += 1;
  if (keys['KeyW'] || keys['ArrowUp']) iy -= 1;
  if (keys['KeyS'] || keys['ArrowDown']) iy += 1;
  _moveInput.x = ix;
  _moveInput.y = iy;
  return _moveInput;
}

function resetClockAfterBackground(): void {
  if (document.visibilityState === 'visible') {
    clock.getDelta();
  }
}
document.addEventListener('visibilitychange', resetClockAfterBackground);
window.addEventListener('pageshow', resetClockAfterBackground);

function tick(): void {
  if (document.hidden) {
    clock.getDelta();
    if (isSoftwareGl) afterDraw(tick);
    else requestAnimationFrame(tick);
    return;
  }

  const rawDt = Math.max(0, Math.min(clock.getDelta(), 0.05));
  const elapsed = clock.elapsedTime;

  if (gamePhase === 'campfire' && campfire) {
    campfire.update(rawDt);
    renderer.render(campfire.scene, campfire.camera);
  } else if (gamePhase === 'combat' && combatSession) {
    const session = combatSession;

    if (combatState.battleResult !== 'playing' || combatState.bossRushChoiceOpen) {
      combatState.bulletTimeTimer = 0;
      combatState.hitstopTimer = 0;
      bulletTimeVignette.classList.remove('active');
      syncComboUi();
      updateParticles(rawDt);
      updateCombatPopups(rawDt, session.camera);
      updateCamera(rawDt, session);
    } else {
      if (combatMode === 'boss_rush') {
        bossRushManager.tick(rawDt);
        updateBossRushHud();
      }

      let hitstopScale = 1.0;
      if (combatState.hitstopTimer > 0) {
        combatState.hitstopTimer = Math.max(0, combatState.hitstopTimer - rawDt);
        hitstopScale = 0.02;
      }
      if (combatState.bulletTimeTimer > 0) {
        combatState.bulletTimeTimer = Math.max(0, combatState.bulletTimeTimer - rawDt);
        if (combatState.bulletTimeTimer <= 0) {
          bulletTimeVignette.classList.remove('active');
        }
      }
      const worldDt = (combatState.bulletTimeTimer > 0 ? rawDt * 0.22 : rawDt) * hitstopScale;

      if (combatState.comboTimer > 0) {
        combatState.comboTimer = Math.max(0, combatState.comboTimer - rawDt);
        if (combatState.comboTimer <= 0 && combatState.comboCount > 0) {
          combatState.comboCount = 0;
          syncComboUi();
        }
      }
      const comboShardMult = getComboShardMultiplier(combatState.comboCount);

      session.world.update(worldDt, elapsed, session.player.mesh.position);

      _targetPositions.length = 0;
      if (session.enemyManager) {
        const enemyList = session.enemyManager.getEnemies();
        for (let i = 0; i < enemyList.length; i++) {
          const en = enemyList[i];
          if (en.alive && !en.dying && en.hp > 0) {
            _targetPositions.push(en.root.position);
          }
        }
      }
      if (session.boss) {
        const bState = session.boss.getState();
        if (bState.alive && !bState.dying && bState.hp > 0) {
          _targetPositions.push(session.boss.root.position);
        }
      }

      let lockedPos = getLockedTargetPosition(combatState.lockedTarget);
      if (combatState.lockedTarget && !lockedPos) {
        // 原目標死亡時自動無縫切換下一隻最近存活怪物（若無怪則自動解除鎖定）
        combatState.lockedTarget = findBestLockTarget(session);
        lockedPos = getLockedTargetPosition(combatState.lockedTarget);
        syncLockOnUi();
      }

      if (lockedPos && combatState.lockedTarget) {
        const isBossLock = combatState.lockedTarget.kind === 'boss';
        const pulse = 1 + Math.sin(elapsed * 5.2) * 0.05;
        const lockGroundY = session.world.getGroundHeight(lockedPos.x, lockedPos.z);
        session.lockReticle.group.visible = true;
        session.lockReticle.group.position.set(lockedPos.x, lockGroundY + 0.08, lockedPos.z);
        session.lockReticle.group.scale.setScalar((isBossLock ? 1.65 : 1.02) * pulse);
        session.lockReticle.outerRing.rotation.z += rawDt * 1.6;
        session.lockReticle.innerRing.rotation.z -= rawDt * 2.4;
      } else {
        session.lockReticle.group.visible = false;
      }

      const pPos = session.player.mesh.position;
      const groundY = session.world.getGroundHeight(pPos.x, pPos.z);
      session.player.update(
        worldDt,
        getCombinedMoveInput(),
        cameraState.yaw,
        lockedPos,
        groundY,
        _targetPositions
      );
      session.world.resolveCollisions(pPos, 0.45, !session.player.isGrounded());
      if (combatMode === 'boss_rush' && pPos.z > -33.5) {
        pPos.z = -33.5;
      }
      if (
        session.player.isGrounded() &&
        (!session.world.isWalkablePoint || session.world.isWalkablePoint(pPos.x, pPos.z, 0.55))
      ) {
        lastSafePlayerPos.copy(pPos);
      }
      if (combatMode === 'stage' && selectedMapId === 'abyssal_throne' && pPos.y < -4.2) {
        session.player.rescueToPosition(
          lastSafePlayerPos.x,
          lastSafePlayerPos.y,
          lastSafePlayerPos.z
        );
        showBossAlertBanner('💨 墜入星海裂隙，月風將你送回石台！', 1800);
      }

      const spiritParams = session.player.getSpiritSkillParams();
      const awakeningBonuses = session.player.getWeaponAwakeningBonuses();
      const hitboxes = session.player.getActiveHitboxes();
      const meleeHitbox = session.player.getSwordHitbox();
      const worldCombat = session.world.updateCombatInteractions(
        worldDt,
        elapsed,
        pPos,
        hitboxes,
        session.player.isInvulnerable(),
        spiritParams.shardMagnetRadius,
        spiritParams.crystalDamageMult
      );
      if (worldCombat.grantedSkyResonanceBuff) {
        session.player.setSkyResonanceBuff(14.0);
      }
      const totalMoonlightResonance =
        worldCombat.inMoonlightResonance || bossCrystalResonanceActive;
      session.player.setMoonlightResonance(totalMoonlightResonance);
      syncPlayerStatusBars(session.player, totalMoonlightResonance);

      if ((worldCombat.activatedBridgeCount ?? 0) > 0) {
        combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.045);
        triggerCameraShake(0.24, 0.28);
        const bridgeTitle = worldCombat.activatedBridgeNames?.[0] ?? '月光光之橋';
        showBossAlertBanner(`🌉 晶塔共鳴！${bridgeTitle}成形 · 暴擊與無雙充能提升`, 2800);
      } else if (worldCombat.hitDormantPylonWithoutResonance) {
        showBossAlertBanner('✨ 請先踩入身旁的「地面月光共鳴陣」，再揮斬引動晶塔！', 2100);
      }

      if (worldCombat.trapDamaged > 0) {
        const wasHit = session.player.takeDamage(
          worldCombat.trapDamaged,
          worldCombat.trapSourcePos ?? undefined,
          worldCombat.trapKnockbackSpeed
        );
        if (wasHit) {
          const health = session.player.getHealthState();
          combatState.playerHp = health.hp;
          combatState.potions = health.potions;
          triggerCameraShake(0.24, 0.34);
          flashDamageVignette();
          spawnBurst(pPos.x, pPos.y + 0.85, pPos.z, 0xf97316, 14, 5.2, 0.36);
          updatePlayerHud();

          if (health.isDead) {
            settleBattle('defeat');
          }
        }
      }

      if (worldCombat.pillarsDestroyedCount > 0) {
        const updatedObstacles = session.world.getObstacles();
        session.enemyManager?.setObstacles(updatedObstacles);
        session.boss?.setObstacles(updatedObstacles);
        combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.045);
        triggerCameraShake(0.22, 0.28);
      }

      if (worldCombat.collectedShards > 0) {
        combatState.sessionShards += worldCombat.collectedShards;
        updatePlayerHud();
      }

      dodgeCooldownMask.style.transform = `scaleY(${session.player
        .getDodgeCooldownRatio()
        .toFixed(3)})`;
      const potionCdRatio = session.player.getPotionCooldownRatio();
      potionCooldownMask.style.transform = `scaleY(${potionCdRatio.toFixed(3)})`;
      btnPotion.classList.toggle('cooling', potionCdRatio > 0.001);
      if (combatState.ultimateCooldownTimer > 0) {
        const hasSkyBuff = session.player.getSkyBuffRemaining() > 0;
        const ultCdRate =
          (worldCombat.inMoonlightResonance ? 2.0 : 1.0) + (hasSkyBuff ? 1.2 : 0);
        combatState.ultimateCooldownTimer = Math.max(
          0,
          combatState.ultimateCooldownTimer - rawDt * ultCdRate
        );
        syncUltimateUi();
      }
      const skillCdRatio = session.player.getSkillCooldownRatio();
      btnSwitchWeapon.classList.toggle('skill-ready', skillCdRatio <= 0.001);
      if (skillCooldownMask) {
        skillCooldownMask.style.transform = `scaleY(${skillCdRatio.toFixed(3)})`;
      }

      const comboLabel = session.player.getCurrentComboLabel();
      if (comboLabel !== lastComboLabel) {
        lastComboLabel = comboLabel;
        musouComboBadge.textContent = comboLabel;
        musouComboBadge.classList.toggle('visible', comboLabel.length > 0);
      }

      let frameHits = 0;
      let frameKills = 0;
      const activeHitboxes =
        worldCombat.crystalExplosionHitboxes.length > 0
          ? [...hitboxes, ...worldCombat.crystalExplosionHitboxes]
          : hitboxes;
      if (session.enemyManager) {
        const combatResult = session.enemyManager.update(
          worldDt,
          pPos,
          activeHitboxes,
          session.camera,
          session.player.isInvulnerable(),
          comboShardMult,
          spiritParams.shardMagnetRadius
        );

        // 同步怪物座標貼合三層立體地形高度（墜落懸崖時保留重力高度）
        const activeEnemies = session.enemyManager.getEnemies();
        for (let i = 0; i < activeEnemies.length; i++) {
          const en = activeEnemies[i];
          if ((en.alive || en.dying) && !en.fallingOff) {
            en.root.position.y = session.world.getGroundHeight(
              en.root.position.x,
              en.root.position.z
            );
          }
        }

        frameHits += combatResult.hitCount;
        if (combatResult.didHit) {
          let assistTarget: THREE.Vector3 | null =
            combatState.lockedTarget &&
            combatState.lockedTarget.kind === 'enemy' &&
            combatState.lockedTarget.enemy.alive
              ? combatState.lockedTarget.enemy.root.position
              : null;
          if (!assistTarget) {
            let bestDistSq = 18 * 18;
            for (let i = 0; i < activeEnemies.length; i++) {
              const en = activeEnemies[i];
              if (!en.alive) continue;
              const dx = en.root.position.x - pPos.x;
              const dz = en.root.position.z - pPos.z;
              const dSq = dx * dx + dz * dz;
              if (dSq < bestDistSq) {
                bestDistSq = dSq;
                assistTarget = en.root.position;
              }
            }
          }
          session.player.notifyCombatHit(assistTarget);

          if (combatResult.didUltFinaleHit) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.06);
            triggerCameraShake(0.26, 0.45);
          } else if (combatResult.guardBrokenCount > 0) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.056);
            triggerCameraShake(0.2, 0.33);
          } else if (combatResult.didCritHit) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.045);
            triggerCameraShake(0.16, 0.27);
          } else if (combatResult.didUltHit) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.042);
            triggerCameraShake(0.16, 0.28);
          } else if (combatResult.didHeavyHit || meleeHitbox.comboStep >= 3) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.04);
            triggerCameraShake(0.14, 0.22);
          } else {
            triggerCameraShake(0.09, 0.11);
          }
        }

        if (combatResult.guardBrokenCount > 0) {
          const hasStaggeredBlademaster = activeEnemies.some(
            (e) => e.alive && e.archetype === 'blademaster' && e.staggerTimer > 0
          );
          showBossAlertBanner(
            hasStaggeredBlademaster
              ? '💥 破防！月影劍衛陷入硬直'
              : '💥 破防！黑蝕守衛陷入硬直',
            1500
          );
        }

        if (combatResult.killedCount > 0) {
          frameKills += combatResult.killedCount;
          combatState.sessionKills += combatResult.killedCount;
          updatePlayerHud();
        }

        if (combatResult.eliteKilledCount > 0) {
          const addedPotions = session.player.refillPotion(combatResult.eliteKilledCount);
          const refreshedHealth = session.player.getHealthState();
          combatState.potions = refreshedHealth.potions;
          updatePlayerHud();
          spawnBurst(pPos.x, pPos.y + 1.0, pPos.z, 0xfacc15, 16, 4.6, 0.45);
          showBossAlertBanner(
            addedPotions > 0
              ? '👑 擊敗強敵！大量碎片掉落 · 藥水 +1'
              : '👑 擊敗強敵！大量微光碎片掉落',
            2200
          );
        }

        // 無雙雙據點佔領循環（踏入半徑 15 生成守衛，清光後壓制回血 +25）
        const outposts = session.world.getOutposts();
        for (let i = 0; i < outposts.length; i++) {
          const outpost = outposts[i];
          if (outpost.captured) continue;
          const tracker = session.outpostGuards.get(outpost.id);
          if (!tracker) continue;

          if (!tracker.triggered) {
            const distToOutpost = Math.hypot(
              pPos.x - outpost.position.x,
              pPos.z - outpost.position.z
            );
            if (distToOutpost <= 15) {
              tracker.triggered = true;
              const guardCount = selectedMapId === 'abyssal_throne' ? 4 : 3;
              tracker.guards = session.enemyManager.spawnWave(
                outpost.position.x,
                outpost.position.z,
                guardCount,
                {
                  radius: 8.0,
                  tag: outpost.id,
                  noRespawn: true,
                  eliteArchetype:
                    selectedMapId === 'abyssal_throne' ? 'blademaster' : 'slammer',
                }
              );
              showBossAlertBanner(`⚔️ 突入${outpost.name}！清光守衛以壓制據點`, 2400);
            }
          } else if (
            !tracker.completed &&
            tracker.guards.length > 0 &&
            tracker.guards.every((g) => !g.alive && !g.dying && g.hp <= 0)
          ) {
            tracker.completed = true;
            session.world.setOutpostCaptured(outpost.id, true);
            session.player.heal(25);
            const healed = session.player.getHealthState();
            combatState.playerHp = healed.hp;
            updatePlayerHud();
            spawnBurst(pPos.x, pPos.y + 0.95, pPos.z, 0x34d399, 18, 4.4, 0.46);
            showBossAlertBanner('🚩 據點壓制成功！HP +25', 2800);
          }
        }

        if (
          selectedMapId === 'abyssal_throne' &&
          !altarHintShown &&
          !combatState.bossSpawned &&
          pPos.z <= -22 &&
          !outposts.every((o) => o.captured)
        ) {
          altarHintShown = true;
          showBossAlertBanner('⚠️ 須先壓制東西雙翼據點，方能喚醒蒼白聖女！', 2600);
        }

        // 雙據點皆壓制完成後，於北側聖壇召喚關卡首領
        if (
          outposts.length > 0 &&
          outposts.every((o) => o.captured) &&
          !combatState.bossSpawned
        ) {
          combatState.bossSpawned = true;
          const mapBossCfg = MAP_CONFIGS[selectedMapId];
          if (session.prewarmedBoss) {
            session.boss = session.prewarmedBoss;
            session.prewarmedBoss = null;
            session.boss.setObstacles(session.world.getObstacles());
            session.boss.setActive(true);
          } else {
            session.boss = createBoss(session.scene, mapBossCfg.bossType, {
              spawnPosition: mapBossCfg.bossSpawnPosition,
              obstacles: session.world.getObstacles(),
              getGroundHeight: (x, z) => session.world.getGroundHeight(x, z),
              resolveWorldCollision: (pos, r) => session.world.resolveCollisions(pos, r),
            });
          }
          const spawnedState = session.boss.getState();
          combatState.bossHp = spawnedState.hp;
          combatState.bossMaxHp = spawnedState.maxHp;
          combatState.bossPoise = spawnedState.poise;
          combatState.bossMaxPoise = spawnedState.maxPoise;
          combatState.bossStaggered = spawnedState.staggered;
          combatState.bossShielded = Boolean(spawnedState.shielded);
          combatState.bossName = spawnedState.name;
          updateBossHud();

          cameraState.shakeDuration = 0.45;
          cameraState.shakeTimer = 0.45;
          cameraState.shakeIntensity = 0.38;
          showBossAlertBanner(
            selectedMapId === 'abyssal_throne'
              ? `⚠️ 雙據點壓制！${spawnedState.name}降臨月蝕終焉聖壇`
              : `⚠️ 雙據點壓制！${spawnedState.name}降臨第三層神殿`,
            3400
          );
        }

        if (combatResult.collectedShards > 0) {
          combatState.sessionShards += combatResult.collectedShards;
          updatePlayerHud();
        }

        if (combatResult.playerDamaged > 0) {
          const wasHit = session.player.takeDamage(
            combatResult.playerDamaged,
            combatResult.attackerPos ?? undefined
          );
          if (wasHit) {
            const health = session.player.getHealthState();
            combatState.playerHp = health.hp;
            combatState.potions = health.potions;
            triggerCameraShake(0.24, 0.34);
            flashDamageVignette();
            updatePlayerHud();

            if (health.isDead) {
              if (combatMode === 'boss_rush') {
                settleBossRushBattle(bossRushManager.failTrial());
              } else {
                settleBattle('defeat');
              }
            }
          }
        }
      }

      updateStageStatusHud(session);

      if (session.boss) {
        const bossRes = session.boss.update(
          worldDt,
          pPos,
          activeHitboxes,
          session.player.isInvulnerable(),
          spiritParams.shardMagnetRadius
        );
        session.boss.root.position.y = session.world.getGroundHeight(
          session.boss.root.position.x,
          session.boss.root.position.z
        );
        combatState.bossHp = bossRes.hp;
        combatState.bossMaxHp = bossRes.maxHp;
        combatState.bossPoise = bossRes.poise;
        combatState.bossMaxPoise = bossRes.maxPoise;
        combatState.bossStaggered = bossRes.staggered;
        combatState.bossShielded = Boolean(bossRes.shielded);
        combatState.bossName = bossRes.name;
        bossCrystalResonanceActive = Boolean(bossRes.inCrystalResonance) && bossRes.hp > 0;
        updateBossHud();

        if (bossRes.alertMessage) {
          showBossAlertBanner(
            bossRes.alertMessage.text,
            bossRes.alertMessage.duration ?? 2400
          );
        }

        if (bossRes.bossPoiseBroken) {
          combatState.hitstopTimer = Math.max(
            combatState.hitstopTimer,
            bossRes.shieldBroken ? 0.068 : 0.058
          );
          triggerCameraShake(
            bossRes.shieldBroken ? 0.32 : 0.22,
            bossRes.shieldBroken ? 0.44 : 0.36
          );
          if (!bossRes.alertMessage) {
            showBossAlertBanner('💥 首領破防！破甲重創時機', 1600);
          }
        }

        if (bossRes.didHitBoss) {
          frameHits += 1;
          session.player.notifyCombatHit(session.boss.root.position);
          if (bossRes.didUltFinaleHit) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.06);
            triggerCameraShake(0.26, 0.45);
          } else if (bossRes.didCritHit) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.045);
            triggerCameraShake(0.16, 0.27);
          } else if (bossRes.didUltHit) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.042);
            triggerCameraShake(0.16, 0.28);
          } else if (bossRes.didHeavyHit || meleeHitbox.comboStep >= 3) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.04);
            triggerCameraShake(0.14, 0.22);
          } else {
            triggerCameraShake(0.09, 0.12);
          }
        }

        if (bossRes.collectedShards > 0) {
          if (combatMode === 'boss_rush') {
            bossRushPickupShards += bossRes.collectedShards;
          }
          combatState.sessionShards += bossRes.collectedShards;
          updatePlayerHud();
        }

        if (bossRes.cameraShake) {
          triggerCameraShake(bossRes.cameraShake.duration, bossRes.cameraShake.intensity);
        }

        if (bossRes.playerDamaged > 0) {
          const wasHit = session.player.takeDamage(
            bossRes.playerDamaged,
            bossRes.attackerPos ?? undefined,
            bossRes.knockbackSpeed
          );
          if (wasHit) {
            const health = session.player.getHealthState();
            combatState.playerHp = health.hp;
            combatState.potions = health.potions;
            triggerCameraShake(0.28, 0.38);
            flashDamageVignette();
            updatePlayerHud();

            if (health.isDead) {
              if (combatMode === 'boss_rush') {
                settleBossRushBattle(bossRushManager.failTrial());
              } else {
                settleBattle('defeat');
              }
            }
          }
        }

        if (bossRes.bossKilled) {
          bossCrystalResonanceActive = false;
          combatState.bossShielded = false;
          frameKills += 1;
          combatState.sessionKills += 1;

          if (combatMode === 'boss_rush') {
            combatState.lockedTarget = null;
            syncLockOnUi();
            session.lockReticle.group.visible = false;

            const { snapshot, blessing } = bossRushManager.completeCurrentWave();
            const preHealth = session.player.getHealthState();
            const blessed = applySpiritBlessingToStats({
              currentHp: preHealth.hp,
              maxHp: preHealth.maxHp,
              ultCooldownRemaining: combatState.ultimateCooldownTimer,
              blessing,
            });
            if (blessed.healedHp > 0) {
              session.player.heal(blessed.healedHp);
            } else {
              soundManager.playHeal();
            }
            combatState.ultimateCooldownTimer = blessed.nextUltCooldownRemaining;
            syncUltimateUi();

            const postHealth = session.player.getHealthState();
            combatState.playerHp = postHealth.hp;
            combatState.potions = postHealth.potions;
            combatState.sessionShards = snapshot.accumulatedShards + bossRushPickupShards;
            updatePlayerHud();

            spawnBurst(pPos.x, pPos.y + 1.0, pPos.z, 0x34d399, 20, 5.2, 0.5);
            spawnBurst(pPos.x, pPos.y + 1.2, pPos.z, 0xfacc15, 14, 4.4, 0.45);
            soundManager.playForgeUpgrade();
            showBossAlertBanner(
              `✨ ${blessing.blessingTitle}：HP +${blessed.healedHp} · 無雙冷卻縮減 50%！`,
              2600
            );
            combatState.bossRushTransitionTimer = 1.35;
          } else {
            combatState.stageCleared = true;
            combatState.defeatedBossType = MAP_CONFIGS[selectedMapId].bossType;
            updatePlayerHud();
            combatState.bossVictoryDelayTimer = 2.5;
          }
        }

        if (combatMode === 'boss_rush' && combatState.bossRushTransitionTimer > 0) {
          combatState.bossRushTransitionTimer -= rawDt;
          if (
            combatState.bossRushTransitionTimer <= 0 &&
            combatState.battleResult === 'playing'
          ) {
            combatState.bossRushTransitionTimer = -1;
            const snap = bossRushManager.getSnapshot();
            session.boss.dispose();
            session.boss = null;
            combatState.lockedTarget = null;
            syncLockOnUi();
            session.lockReticle.group.visible = false;
            bossCrystalResonanceActive = false;
            combatState.bossShielded = false;
            combatState.bossHp = 0;
            updateBossHud();

            if (snap.phase === 'cycle_clear_choice') {
              clearCombatInputsForOverlay();
              combatState.bossRushChoiceOpen = true;
              renderBossRushChoiceOverlay();
            } else if (snap.phase === 'intermission') {
              const nextSpec = bossRushManager.advanceToNextWave();
              spawnBossRushWaveBoss(session, nextSpec);
            }
          }
        }

        if (combatState.bossVictoryDelayTimer > 0) {
          combatState.bossVictoryDelayTimer -= rawDt;
          if (combatState.bossVictoryDelayTimer <= 0 && combatState.battleResult === 'playing') {
            combatState.bossVictoryDelayTimer = -1;
            settleBattle('victory');
          }
        }
      }

      if (frameHits > 0 || frameKills > 0) {
        const ultRefund =
          Math.min(4, frameHits) * awakeningBonuses.ultChargePerHit +
          frameKills * awakeningBonuses.ultChargePerKill;
        if (ultRefund > 0 && combatState.ultimateCooldownTimer > 0) {
          combatState.ultimateCooldownTimer = Math.max(
            0,
            combatState.ultimateCooldownTimer - ultRefund
          );
          syncUltimateUi();
        }
      }

      if (frameHits > 0) {
        combatState.comboCount += frameHits;
        combatState.maxCombo = Math.max(combatState.maxCombo, combatState.comboCount);
        combatState.comboTimer = 3.5;
        syncComboUi(true);
      }

      const latestHealth = session.player.getHealthState();
      if (latestHealth.hp !== combatState.playerHp) {
        combatState.playerHp = latestHealth.hp;
        combatState.potions = latestHealth.potions;
        updatePlayerHud();
      }

      updateParticles(rawDt);
      updateCombatPopups(rawDt, session.camera);
      updateCamera(rawDt, session);
      drawMinimap(session, elapsed);
    }

    renderer.render(session.scene, session.camera);
  }

  if (isSoftwareGl) afterDraw(tick);
  else requestAnimationFrame(tick);
}

function onResize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const aspect = w / Math.max(1, h);
  campfire?.resize(aspect);
  if (combatSession) {
    combatSession.camera.aspect = aspect;
    combatSession.camera.updateProjectionMatrix();
  }
  renderer.setSize(w, h);
  renderer.setPixelRatio(getTargetPixelRatio());
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => window.setTimeout(onResize, 120));

enterCampfirePhase();
tick();

requestAnimationFrame(() => {
  loadingOverlay.classList.add('hidden');
});
