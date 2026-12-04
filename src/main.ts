import React from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BattleResultOverlay,
  type BattleResult,
} from './components/BattleResultOverlay';
import { CampfireMenu, type CampfireMenuMode } from './components/CampfireMenu';
import {
  createCampfireScene,
  type CampfireSceneController,
} from './game/campfireScene';
import { createBoss, type BossController } from './game/boss';
import {
  createEnemyManager,
  type EnemyEntity,
  type EnemyManager,
} from './game/enemies';
import { MAP_CONFIGS, type MapId } from './game/maps';
import { createPlayer, type PlayerController, type SkinId, type WeaponType } from './game/player';
import { SKIN_CONFIGS } from './game/rabbitModel';
import { WEAPON_CONFIGS } from './game/weapons';
import { saveManager, SKIN_ORDER, SKIN_PRICES } from './game/saveData';
import { soundManager } from './game/sound';
import { createWorld, type WorldController } from './game/world';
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
// 2. 首次觸碰畫面自動解鎖 iOS Safari Web Audio
// =========================================================================
(['touchstart', 'pointerdown', 'keydown'] as const).forEach((evt) => {
  window.addEventListener(evt, () => soundManager.unlock(), { once: true, passive: true });
});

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

const container = document.getElementById('game-container') as HTMLElement;
const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
  logarithmicDepthBuffer: true,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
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
  lockReticle: LockOnReticle;
  outpostGuards: Map<string, OutpostGuardState>;
}

const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
pmremGenerator.dispose();

let saveData = saveManager.load();
let gamePhase: GamePhase = 'campfire';
let menuMode: CampfireMenuMode = 'menu';
let selectedWeapon: WeaponType = saveData.equippedWeapon;
let selectedMapId: MapId = 'moonlight_ruins';
let campfire: CampfireSceneController | null = null;
let combatSession: CombatSession | null = null;

const campfireMenuRoot = createRoot(document.getElementById('campfire-menu-root') as HTMLElement);

// =========================================================================
// 7. 粒子特效系統
// =========================================================================
interface BurstParticle {
  mesh: THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshBasicMaterial>;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
}
const particles: BurstParticle[] = [];
const particleGeo = new THREE.OctahedronGeometry(0.08, 0);

function spawnBurst(
  x: number,
  y: number,
  z: number,
  colorHex: number,
  count = 12,
  speed = 5.5,
  life = 0.45
): void {
  const activeScene = combatSession?.scene;
  if (!activeScene) return;

  for (let i = 0; i < count; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(particleGeo, mat);
    mesh.position.set(x, y, z);
    const theta = Math.random() * Math.PI * 2;
    const up = 0.35 + Math.random() * 0.9;
    const spd = speed * (0.45 + Math.random() * 0.75);
    activeScene.add(mesh);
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

function clearBurstParticles(): void {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.mesh.parent?.remove(p.mesh);
    p.mesh.material.dispose();
  }
  particles.length = 0;
}

function updateParticles(dt: number): void {
  const activeScene = combatSession?.scene;
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) {
      activeScene?.remove(p.mesh);
      p.mesh.material.dispose();
      particles.splice(i, 1);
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
  comboTimer: 0,
  bossHp: 0,
  bossMaxHp: 650,
  bossName: '',
  bossSpawned: false,
  bossVictoryDelayTimer: -1,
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
};

const playerHpFill = document.getElementById('player-hp-fill') as HTMLElement;
const playerHpText = document.getElementById('player-hp-text') as HTMLElement;
const killCounterEl = document.getElementById('kill-counter') as HTMLElement;
const combatMapNameEl = document.getElementById('combat-map-name') as HTMLElement;
const sessionShardCountEl = document.getElementById('session-shard-count') as HTMLElement;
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
const bossHpText = document.getElementById('boss-hud-hp-text') as HTMLElement;
const bossAlertBanner = document.getElementById('boss-alert-banner') as HTMLElement;
const musouComboBadge = document.getElementById('musou-combo-badge') as HTMLElement;
const comboHudEl = document.getElementById('combo-counter-hud') as HTMLElement;
const comboNumEl = document.getElementById('combo-num') as HTMLElement;
const comboRankEl = document.getElementById('combo-rank') as HTMLElement;
let bossAlertHideTimeout: number | null = null;
let comboPopTimeout: number | null = null;
let lastComboLabel = '';

// 92x92 半透明圓形 2D 雷達小地圖（顯示於左上角血條狀態欄正下方）
const MINIMAP_SIZE = 92;
const minimapCanvas = document.createElement('canvas');
const minimapDpr = Math.min(window.devicePixelRatio || 1, 2);
minimapCanvas.id = 'combat-minimap';
minimapCanvas.width = Math.round(MINIMAP_SIZE * minimapDpr);
minimapCanvas.height = Math.round(MINIMAP_SIZE * minimapDpr);
Object.assign(minimapCanvas.style, {
  position: 'fixed',
  top: 'max(76px, calc(var(--safe-top) + 64px))',
  left: 'max(14px, var(--safe-left))',
  width: `${MINIMAP_SIZE}px`,
  height: `${MINIMAP_SIZE}px`,
  borderRadius: '50%',
  background: 'rgba(9, 13, 23, 0.56)',
  border: '1px solid rgba(148, 163, 184, 0.34)',
  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.45)',
  backdropFilter: 'blur(6px)',
  webkitBackdropFilter: 'blur(6px)',
  pointerEvents: 'none',
  zIndex: '20',
  display: 'none',
});
document.body.appendChild(minimapCanvas);
const minimapCtx = minimapCanvas.getContext('2d');

function drawMinimap(session: CombatSession, elapsed: number): void {
  if (!minimapCtx) return;
  const ctx = minimapCtx;
  const half = MINIMAP_SIZE * 0.5;
  const scale = 40 / 88; // 覆蓋 Z ∈ [-81, +88] 三層神域戰場
  const toMapX = (wx: number) => half + wx * scale;
  const toMapY = (wz: number) => half + (wz - 4) * scale;

  ctx.save();
  ctx.setTransform(minimapDpr, 0, 0, minimapDpr, 0, 0);
  ctx.clearRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

  // 圓形遮罩裁切
  ctx.beginPath();
  ctx.arc(half, half, half - 1, 0, Math.PI * 2);
  ctx.clip();

  // 背景淡十字輔助線
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(half, 3);
  ctx.lineTo(half, MINIMAP_SIZE - 3);
  ctx.moveTo(3, half);
  ctx.lineTo(MINIMAP_SIZE - 3, half);
  ctx.stroke();

  // 繪製三層平台與斜坡輪廓
  ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.28)';
  ctx.lineWidth = 0.75;

  const drawCircleArea = (wx: number, wz: number, r: number) => {
    ctx.beginPath();
    ctx.arc(toMapX(wx), toMapY(wz), r * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  };
  const drawRectArea = (minX: number, maxX: number, minZ: number, maxZ: number) => {
    const x = toMapX(minX);
    const y = toMapY(minZ);
    const w = (maxX - minX) * scale;
    const h = (maxZ - minZ) * scale;
    ctx.fillRect(x, y, w, h);
  };

  drawCircleArea(0, 70, 18); // 第一層水鏡前庭
  drawRectArea(-7, 7, 32, 52); // 第一段斜坡
  drawRectArea(-11, 11, -5, 32); // 第二層中央十字廣場
  drawRectArea(-24, 24, 4, 20); // 東西向石橋
  drawCircleArea(-30, 12, 17); // 西側鳥居據點
  drawCircleArea(30, 12, 17); // 東側星象台據點
  drawRectArea(-7, 7, -30, -5); // 第二段發光神橋
  drawCircleArea(0, -56, 25); // 第三層神殿本陣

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

function updateBossHud(): void {
  const showBoss =
    gamePhase === 'combat' &&
    Boolean(combatSession?.boss) &&
    combatState.bossHp > 0 &&
    combatState.battleResult === 'playing';
  bossHudEl.classList.toggle('visible', showBoss);
  if (!showBoss) return;
  bossHudName.textContent = combatState.bossName;
  const pct = Math.max(
    0,
    Math.min(100, (combatState.bossHp / Math.max(1, combatState.bossMaxHp)) * 100)
  );
  bossHpFill.style.width = `${pct}%`;
  bossHpText.textContent = `${Math.ceil(combatState.bossHp)} / ${combatState.bossMaxHp}`;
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
  btnUltimate.classList.toggle('ult-ready', ready);
  ultimateLabelEl.textContent = ready ? '無雙' : `${Math.ceil(cd)}s`;
  ultimateCooldownMask.style.transform = `scaleY(${Math.min(1, cd / ULTIMATE_COOLDOWN_SEC).toFixed(3)})`;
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
    return;
  }

  comboNumEl.textContent = String(count);
  comboHudEl.classList.toggle('tier-graceful', count >= 20 && count < 50);
  comboHudEl.classList.toggle('tier-frenzy', count >= 50 && count < 100);
  comboHudEl.classList.toggle('tier-musou', count >= 100);

  let rankText = '';
  if (count >= 100) rankText = '✧ 無雙 ✧';
  else if (count >= 50) rankText = '★ 狂熱 ★';
  else if (count >= 20) rankText = '✦ 優雅 ✦';
  comboRankEl.textContent = rankText;
  comboRankEl.classList.toggle('visible', rankText.length > 0);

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
  maxRadius: 44,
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
  joystickZone.setPointerCapture(e.pointerId);
  const rect = joystickBase.getBoundingClientRect();
  joyState.centerX = rect.left + rect.width / 2;
  joyState.centerY = rect.top + rect.height / 2;
  joystickZone.classList.add('active');
  updateJoystickFromPointer(e.clientX, e.clientY);
});

joystickZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== joyState.pointerId) return;
  e.preventDefault();
  updateJoystickFromPointer(e.clientX, e.clientY);
});

function resetJoystick(e: PointerEvent): void {
  if (e.pointerId !== joyState.pointerId) return;
  joyState.pointerId = null;
  joyState.moveX = 0;
  joyState.moveY = 0;
  joystickZone.classList.remove('active');
  joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
}
joystickZone.addEventListener('pointerup', resetJoystick);
joystickZone.addEventListener('pointercancel', resetJoystick);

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

function toggleLockOn(): void {
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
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
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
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
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
  soundManager.unlock();
  combatSession.player.triggerLightAttack();
}

function handleJump(): void {
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
  soundManager.unlock();
  if (combatSession.player.triggerJump()) {
    const pos = combatSession.player.mesh.position;
    spawnBurst(pos.x, pos.y + 0.08, pos.z, 0x94a3b8, 6, 2.2, 0.28);
  }
}

function handleDodge(): void {
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
  soundManager.unlock();
  const pos = combatSession.player.mesh.position;
  const threatPos =
    combatSession.boss?.getImminentAttackOrigin(pos) ??
    combatSession.enemyManager?.getImminentAttackerPos(pos) ??
    null;
  if (threatPos && combatSession.player.triggerPerfectDodge(threatPos)) {
    combatState.bulletTimeTimer = 0.45;
    bulletTimeVignette.classList.add('active');
    spawnBurst(pos.x, pos.y + 0.65, pos.z, 0x7dd3fc, 16, 5.2, 0.4);
    showBossAlertBanner('⚡ 極限閃避 · 月光反擊！', 1400);
    return;
  }
  if (combatSession.player.triggerDodge()) {
    spawnBurst(pos.x, pos.y + 0.45, pos.z, 0x38bdf8, 10, 3.8, 0.32);
  }
}

const ultTargetsBuffer: THREE.Vector3[] = [];

function triggerUltimate(): void {
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
  if (combatState.ultimateCooldownTimer > 0) return;
  soundManager.unlock();

  ultTargetsBuffer.length = 0;
  if (combatSession.enemyManager) {
    const enemies = combatSession.enemyManager.getEnemies();
    for (let i = 0; i < enemies.length; i++) {
      if (enemies[i].alive && !enemies[i].dying) {
        ultTargetsBuffer.push(enemies[i].root.position);
      }
    }
  }
  if (combatSession.boss?.getState().alive) {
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
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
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
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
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

// 右上角音效開關、造型切換、返回篝火、說明視窗與 PWA 安裝引導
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

const shardCountEl = document.getElementById('shard-count') as HTMLElement;
const btnSwitchSkin = document.getElementById('btn-switch-skin') as HTMLElement;
const skinLabel = document.getElementById('skin-label') as HTMLElement;
const btnReturnCampfire = document.getElementById('btn-return-campfire') as HTMLElement;

function syncSaveHud(): void {
  shardCountEl.textContent = String(saveData.shards);
  const unlockedOrdered = SKIN_ORDER.filter((id) => saveData.unlockedSkins.includes(id));

  if (unlockedOrdered.length <= 1) {
    btnSwitchSkin.classList.remove('shadow-mode');
    btnSwitchSkin.classList.toggle('unlock-ready', saveData.shards >= SKIN_PRICES.shadow_assassin);
    skinLabel.textContent = `解鎖暗影黑兔 (💎${SKIN_PRICES.shadow_assassin})`;
  } else {
    btnSwitchSkin.classList.remove('unlock-ready');
    const isShadow = saveData.equippedSkin === 'shadow_assassin';
    btnSwitchSkin.classList.toggle('shadow-mode', isShadow);
    skinLabel.textContent = SKIN_CONFIGS[saveData.equippedSkin]?.name ?? '月光騎士';
  }
}
syncSaveHud();

btnSwitchSkin.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  if (!combatSession) return;
  soundManager.unlock();

  const unlockedOrdered = SKIN_ORDER.filter((id) => saveData.unlockedSkins.includes(id));
  if (unlockedOrdered.length <= 1) {
    const result = saveManager.unlockAndEquipSkin('shadow_assassin');
    saveData = result.data;
    if (result.success) {
      soundManager.playUnlockSkin();
      combatSession.player.setSkin('shadow_assassin');
      const pos = combatSession.player.mesh.position;
      spawnBurst(pos.x, pos.y + 0.9, pos.z, 0xfacc15, 16, 4.5, 0.42);
    }
    syncSaveHud();
    return;
  }

  const currentIdx = unlockedOrdered.indexOf(saveData.equippedSkin);
  const nextSkin: SkinId = unlockedOrdered[(currentIdx + 1) % unlockedOrdered.length];
  const result = saveManager.unlockAndEquipSkin(nextSkin);
  saveData = result.data;
  combatSession.player.setSkin(saveData.equippedSkin);
  const burstColor = SKIN_CONFIGS[saveData.equippedSkin]?.trimColor ?? 0x38bdf8;
  const pos = combatSession.player.mesh.position;
  spawnBurst(pos.x, pos.y + 0.9, pos.z, burstColor, 10, 3.6, 0.32);
  syncSaveHud();
});

btnReturnCampfire.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  soundManager.unlock();
  if (gamePhase === 'combat' && combatState.battleResult === 'playing') {
    settleBattle('victory');
  }
});

const helpModal = document.getElementById('help-modal') as HTMLElement;
document.getElementById('btn-help')?.addEventListener('click', () => helpModal.classList.add('open'));
document
  .getElementById('close-help-modal')
  ?.addEventListener('click', () => helpModal.classList.remove('open'));

const portraitBanner = document.getElementById('portrait-banner') as HTMLElement;
document
  .getElementById('dismiss-portrait')
  ?.addEventListener('click', () => portraitBanner.classList.remove('visible'));

const btnPwaInstall = document.getElementById('btn-pwa-install') as HTMLElement;
const iosPwaModal = document.getElementById('ios-pwa-modal') as HTMLElement;
document
  .getElementById('close-ios-modal')
  ?.addEventListener('click', () => iosPwaModal.classList.remove('open'));

const isStandalone =
  window.matchMedia('(display-mode: standalone)').matches ||
  window.matchMedia('(display-mode: fullscreen)').matches ||
  (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
let deferredInstallPrompt: (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null =
  null;

if (!isStandalone) {
  if (isIOS) {
    btnPwaInstall.style.display = 'inline-flex';
    const label = document.getElementById('pwa-btn-label');
    if (label) label.textContent = '主畫面';
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e as typeof deferredInstallPrompt;
    btnPwaInstall.style.display = 'inline-flex';
    const label = document.getElementById('pwa-btn-label');
    if (label) label.textContent = '安裝';
  });
  btnPwaInstall.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        btnPwaInstall.style.display = 'none';
      }
      deferredInstallPrompt = null;
    } else if (isIOS) {
      iosPwaModal.classList.add('open');
    }
  });
}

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
        enterCombatPhase();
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
          syncSaveHud();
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
          syncSaveHud();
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
          syncSaveHud();
        }
        renderCampfireMenu();
      },
      onUpgradeMaxHp: () => {
        soundManager.unlock();
        const result = saveManager.upgradeMaxHp();
        saveData = result.data;
        if (result.success) {
          soundManager.playForgeUpgrade();
          syncSaveHud();
        }
        renderCampfireMenu();
      },
      onUpgradeWeapon: (weaponId: WeaponType) => {
        soundManager.unlock();
        const result = saveManager.upgradeWeapon(weaponId);
        saveData = result.data;
        if (result.success) {
          soundManager.playForgeUpgrade();
          syncSaveHud();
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
          syncSaveHud();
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
      mapName: MAP_CONFIGS[selectedMapId].name,
      sessionKills: combatState.sessionKills,
      sessionShards: combatState.sessionShards,
      bankedShards: combatState.bankedShards,
      onReturnToCampfire: () => {
        soundManager.unlock();
        enterCampfirePhase();
      },
    })
  );
}

function settleBattle(result: 'victory' | 'defeat'): void {
  if (combatState.battleResult !== 'playing') return;
  combatState.battleResult = result;
  const kept =
    result === 'victory'
      ? combatState.sessionShards
      : Math.floor(combatState.sessionShards * 0.5);
  combatState.bankedShards = kept;

  if (kept > 0) {
    saveData = saveManager.addShards(kept);
    syncSaveHud();
  }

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
  combatState.lockedTarget = null;
  syncLockOnUi();
  if (combatSession) {
    combatSession.lockReticle.group.visible = false;
  }
  lastComboLabel = '';
  musouComboBadge.classList.remove('visible');
  musouComboBadge.textContent = '';

  hideBossAlertBanner();
  minimapCanvas.style.display = 'none';
  updateBossHud();
  renderBattleResultOverlay();
}

function disposeCombatSession(): void {
  if (!combatSession) return;
  clearBurstParticles();
  combatSession.lockReticle.dispose();
  combatSession.enemyManager?.dispose();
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
  combatState.bulletTimeTimer = 0;
  combatState.comboCount = 0;
  combatState.comboTimer = 0;
  bulletTimeVignette.classList.remove('active');
  syncComboUi();
  disposeCombatSession();

  joyState.pointerId = null;
  joyState.moveX = 0;
  joyState.moveY = 0;
  joystickZone.classList.remove('active');
  joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
  camTouch.pointerId = null;
  Object.keys(keys).forEach((code) => {
    keys[code] = false;
  });

  gamePhase = 'campfire';
  menuMode = 'menu';
  hideBossAlertBanner();
  minimapCanvas.style.display = 'none';
  document.body.classList.add('phase-campfire');
  document.body.classList.remove('phase-combat');

  campfire?.dispose();
  campfire = createCampfireScene({
    initialSkin: saveData.equippedSkin,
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

function enterCombatPhase(): void {
  campfire?.dispose();
  campfire = null;

  gamePhase = 'combat';
  document.body.classList.remove('phase-campfire');
  document.body.classList.add('phase-combat');
  campfireMenuRoot.render(null);

  const combatScene = new THREE.Scene();
  combatScene.environment = envTexture;
  combatScene.environmentIntensity = 0.36;

  const combatCamera = new THREE.PerspectiveCamera(
    56,
    window.innerWidth / window.innerHeight,
    0.1,
    240
  );
  const mapConfig = MAP_CONFIGS[selectedMapId];
  const world = createWorld(combatScene, mapConfig);
  const player = createPlayer(combatScene);
  player.setSkin(saveData.equippedSkin);

  selectedWeapon = saveData.equippedWeapon;
  player.setWeapon(selectedWeapon);
  player.applyUpgrades(
    saveManager.getMaxHp(saveData),
    saveManager.getWeaponDamageMultiplier(saveData, saveData.equippedWeapon)
  );
  setWeaponType(selectedWeapon);

  const pathSpawnPoints: Array<[number, number]> = [
    [-3.5, 57],
    [3.5, 57],
    [0, 42],
    [-6.5, 19],
    [6.5, 19],
    [0, 8],
  ];
  const enemyManager = createEnemyManager(combatScene, mapConfig, {
    camera: combatCamera,
    obstacles: world.getObstacles(),
    spawnPoints: pathSpawnPoints.slice(0, Math.min(pathSpawnPoints.length, mapConfig.enemyCount)),
    getGroundHeight: (x, z) => world.getGroundHeight(x, z),
    resolveWorldCollision: (pos, r) => world.resolveCollisions(pos, r),
  });
  const boss: BossController | null = null;
  const outpostGuards = new Map<string, OutpostGuardState>();
  for (const op of world.getOutposts()) {
    outpostGuards.set(op.id, { triggered: false, completed: false, guards: [] });
  }

  const lockReticle = createLockOnReticle(combatScene);

  combatSession = {
    scene: combatScene,
    camera: combatCamera,
    world,
    player,
    enemyManager,
    boss,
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
  combatState.comboTimer = 0;
  combatState.bossHp = 0;
  combatState.bossMaxHp = 650;
  combatState.bossName = '';
  combatState.bossSpawned = false;
  combatState.bossVictoryDelayTimer = -1;
  combatState.lockedTarget = null;
  syncLockOnUi();
  combatMapNameEl.textContent = mapConfig.name;
  hideBossAlertBanner();
  bulletTimeVignette.classList.remove('active');
  minimapCanvas.style.display = 'block';
  updatePlayerHud();
  updateBossHud();
  syncSaveHud();
  syncUltimateUi();
  syncComboUi();
  dodgeCooldownMask.style.transform = 'scaleY(0)';
  potionCooldownMask.style.transform = 'scaleY(0)';
  btnPotion.classList.remove('cooling');

  cameraState.yaw = 0;
  cameraState.pitch = 0.42;
  cameraState.targetX = 0;
  cameraState.targetY = 0.92;
  cameraState.targetZ = 70;
  cameraState.shakeTimer = 0;

  if (!isSoftwareGl) {
    renderer.compile(combatScene, combatCamera);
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
    const amp = (cameraState.shakeTimer / cameraState.shakeDuration) * cameraState.shakeIntensity;
    shakeX = (Math.random() - 0.5) * amp;
    shakeY = (Math.random() - 0.5) * amp;
  }

  session.camera.position.set(
    cameraState.targetX + Math.sin(cameraState.yaw) * horizDist + shakeX,
    cameraState.targetY + vertDist + shakeY,
    cameraState.targetZ + Math.cos(cameraState.yaw) * horizDist
  );
  session.camera.lookAt(cameraState.targetX, cameraState.targetY, cameraState.targetZ);
}

const clock = new THREE.Clock();
let frameId = 0;

function afterDraw(cb: () => void): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  const poll = () => {
    const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
    if (state === gl.UNSIGNALED) {
      frameId = window.setTimeout(poll, 5);
    } else {
      if (sync) gl.deleteSync(sync);
      frameId = window.setTimeout(cb, 80);
    }
  };
  frameId = window.setTimeout(poll, 5);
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

function tick(): void {
  const rawDt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (gamePhase === 'campfire' && campfire) {
    campfire.update(rawDt);
    renderer.render(campfire.scene, campfire.camera);
  } else if (gamePhase === 'combat' && combatSession) {
    const session = combatSession;

    if (combatState.battleResult !== 'playing') {
      combatState.bulletTimeTimer = 0;
      bulletTimeVignette.classList.remove('active');
      syncComboUi();
      updateParticles(rawDt);
      updateCamera(rawDt, session);
    } else if (combatState.hitstopTimer > 0) {
      // 重擊與破防觸發 0.035 秒微頓幀，僅保留鏡頭微震
      combatState.hitstopTimer = Math.max(0, combatState.hitstopTimer - rawDt);
      updateCamera(rawDt, session);
    } else {
      if (combatState.bulletTimeTimer > 0) {
        combatState.bulletTimeTimer = Math.max(0, combatState.bulletTimeTimer - rawDt);
        if (combatState.bulletTimeTimer <= 0) {
          bulletTimeVignette.classList.remove('active');
        }
      }
      const worldDt = combatState.bulletTimeTimer > 0 ? rawDt * 0.22 : rawDt;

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
          if (en.alive && !en.dying) {
            _targetPositions.push(en.root.position);
          }
        }
      }
      if (session.boss) {
        const bState = session.boss.getState();
        if (bState.alive) {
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
        rawDt,
        getCombinedMoveInput(),
        cameraState.yaw,
        lockedPos,
        groundY,
        _targetPositions
      );
      session.world.resolveCollisions(pPos, 0.45);
      const hitboxes = session.player.getActiveHitboxes();
      const meleeHitbox = session.player.getSwordHitbox();
      const worldCombat = session.world.updateCombatInteractions(
        worldDt,
        elapsed,
        pPos,
        hitboxes,
        session.player.isInvulnerable()
      );
      session.player.setMoonlightResonance(worldCombat.inMoonlightResonance);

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
          cameraState.shakeDuration = Math.max(cameraState.shakeDuration, 0.24);
          cameraState.shakeTimer = Math.max(cameraState.shakeTimer, 0.24);
          cameraState.shakeIntensity = Math.max(cameraState.shakeIntensity, 0.34);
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
        combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.035);
        cameraState.shakeDuration = Math.max(cameraState.shakeDuration, 0.22);
        cameraState.shakeTimer = Math.max(cameraState.shakeTimer, 0.22);
        cameraState.shakeIntensity = Math.max(cameraState.shakeIntensity, 0.28);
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
        const ultCdRate = worldCombat.inMoonlightResonance ? 2.0 : 1.0;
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
          comboShardMult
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

          if (combatResult.didHeavyHit || combatResult.guardBrokenCount > 0) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.035);
          }
          cameraState.shakeDuration = 0.1;
          cameraState.shakeTimer = 0.1;
          cameraState.shakeIntensity =
            combatResult.didHeavyHit || meleeHitbox.comboStep >= 3 ? 0.24 : 0.14;
        }

        if (combatResult.guardBrokenCount > 0) {
          showBossAlertBanner('💥 破防！黑蝕小隊長陷入硬直', 1500);
        }

        if (combatResult.killedCount > 0) {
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
              ? '👑 擊敗黑蝕小隊長！大量碎片掉落 · 藥水 +1'
              : '👑 擊敗黑蝕小隊長！大量微光碎片掉落',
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
                { radius: 8.0, tag: outpost.id, noRespawn: true }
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

        // 雙據點皆壓制完成後，於第三層奧林帕斯神殿本陣 (0, 9, -56) 召喚關卡首領
        if (
          outposts.length > 0 &&
          outposts.every((o) => o.captured) &&
          !combatState.bossSpawned
        ) {
          combatState.bossSpawned = true;
          const mapBossCfg = MAP_CONFIGS[selectedMapId];
          session.boss = createBoss(session.scene, mapBossCfg.bossType, {
            spawnPosition: mapBossCfg.bossSpawnPosition,
            obstacles: session.world.getObstacles(),
            getGroundHeight: (x, z) => session.world.getGroundHeight(x, z),
            resolveWorldCollision: (pos, r) => session.world.resolveCollisions(pos, r),
          });
          const spawnedState = session.boss.getState();
          combatState.bossHp = spawnedState.hp;
          combatState.bossMaxHp = spawnedState.maxHp;
          combatState.bossName = spawnedState.name;
          updateBossHud();

          cameraState.shakeDuration = 0.45;
          cameraState.shakeTimer = 0.45;
          cameraState.shakeIntensity = 0.38;
          showBossAlertBanner(`⚠️ 雙據點壓制！${spawnedState.name}降臨第三層神殿`, 3400);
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
            cameraState.shakeDuration = 0.24;
            cameraState.shakeTimer = 0.24;
            cameraState.shakeIntensity = 0.34;
            flashDamageVignette();
            updatePlayerHud();

            if (health.isDead) {
              settleBattle('defeat');
            }
          }
        }
      }

      if (session.boss) {
        const bossRes = session.boss.update(
          worldDt,
          pPos,
          activeHitboxes,
          session.player.isInvulnerable()
        );
        session.boss.root.position.y = session.world.getGroundHeight(
          session.boss.root.position.x,
          session.boss.root.position.z
        );
        combatState.bossHp = bossRes.hp;
        combatState.bossMaxHp = bossRes.maxHp;
        combatState.bossName = bossRes.name;
        updateBossHud();

        if (bossRes.didHitBoss) {
          frameHits += 1;
          session.player.notifyCombatHit(session.boss.root.position);
          if (bossRes.didHeavyHit) {
            combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.035);
          }
          cameraState.shakeDuration = 0.11;
          cameraState.shakeTimer = 0.11;
          cameraState.shakeIntensity =
            bossRes.didHeavyHit || meleeHitbox.comboStep >= 3 ? 0.26 : 0.15;
        }

        if (bossRes.collectedShards > 0) {
          combatState.sessionShards += bossRes.collectedShards;
          updatePlayerHud();
        }

        if (bossRes.cameraShake) {
          cameraState.shakeDuration = Math.max(cameraState.shakeDuration, bossRes.cameraShake.duration);
          cameraState.shakeTimer = Math.max(cameraState.shakeTimer, bossRes.cameraShake.duration);
          cameraState.shakeIntensity = Math.max(cameraState.shakeIntensity, bossRes.cameraShake.intensity);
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
            cameraState.shakeDuration = Math.max(cameraState.shakeDuration, 0.28);
            cameraState.shakeTimer = Math.max(cameraState.shakeTimer, 0.28);
            cameraState.shakeIntensity = Math.max(cameraState.shakeIntensity, 0.38);
            flashDamageVignette();
            updatePlayerHud();

            if (health.isDead) {
              settleBattle('defeat');
            }
          }
        }

        if (bossRes.bossKilled) {
          combatState.sessionKills += 1;
          updatePlayerHud();
          combatState.bossVictoryDelayTimer = 2.5;
        }

        if (combatState.bossVictoryDelayTimer > 0) {
          combatState.bossVictoryDelayTimer -= rawDt;
          if (combatState.bossVictoryDelayTimer <= 0 && combatState.battleResult === 'playing') {
            combatState.bossVictoryDelayTimer = -1;
            settleBattle('victory');
          }
        }
      }

      if (frameHits > 0) {
        combatState.comboCount += frameHits;
        combatState.comboTimer = 3.5;
        syncComboUi(true);
      }

      const latestHealth = session.player.getHealthState();
      if (latestHealth.hp !== combatState.playerHp) {
        combatState.playerHp = latestHealth.hp;
        combatState.potions = latestHealth.potions;
        updatePlayerHud();
      }

      updateParticles(worldDt);
      updateCamera(rawDt, session);
      drawMinimap(session, elapsed);
    }

    renderer.render(session.scene, session.camera);
  }

  if (isSoftwareGl) afterDraw(tick);
  else frameId = requestAnimationFrame(tick);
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
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => window.setTimeout(onResize, 120));

enterCampfirePhase();
tick();

requestAnimationFrame(() => {
  loadingOverlay.classList.add('hidden');
});
