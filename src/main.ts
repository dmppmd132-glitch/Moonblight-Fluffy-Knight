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
import { createEnemyManager, type EnemyManager } from './game/enemies';
import { MAP_CONFIGS, type MapId } from './game/maps';
import { createPlayer, type PlayerController, type SkinId, type WeaponType } from './game/player';
import { WEAPON_CONFIGS } from './game/weapons';
import { saveManager, SKIN_PRICES } from './game/saveData';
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

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (gamePhase !== 'campfire' || !campfire) return;
  soundManager.unlock();
  campfire.handleTap(e.clientX, e.clientY, renderer.domElement);
});

// =========================================================================
// 4. 階段狀態管理（篝火營地主選單 vs 戰鬥關卡）與共用環境反射貼圖
// =========================================================================
type GamePhase = 'campfire' | 'combat';

interface CombatSession {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: WorldController;
  player: PlayerController;
  enemyManager: EnemyManager | null;
  boss: BossController | null;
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
    p.mesh.position.y = Math.max(0.04, p.mesh.position.y + p.vy * dt);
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
const combatState = {
  playerHp: 100,
  maxHp: 100,
  potions: 3,
  sessionShards: 0,
  sessionKills: 0,
  bankedShards: 0,
  battleResult: 'playing' as BattleResult,
  hitstopTimer: 0,
  bossHp: 0,
  bossMaxHp: 650,
  bossName: '',
  bossSpawned: false,
  bossVictoryDelayTimer: -1,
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
const dodgeCooldownMask = document.getElementById('dodge-cooldown-mask') as HTMLElement;
const damageVignette = document.getElementById('damage-vignette') as HTMLElement;
const bossHudEl = document.getElementById('boss-hud') as HTMLElement;
const bossHudName = document.getElementById('boss-hud-name') as HTMLElement;
const bossHpFill = document.getElementById('boss-hp-fill') as HTMLElement;
const bossHpText = document.getElementById('boss-hud-hp-text') as HTMLElement;
const bossAlertBanner = document.getElementById('boss-alert-banner') as HTMLElement;
const musouComboBadge = document.getElementById('musou-combo-badge') as HTMLElement;
let bossAlertHideTimeout: number | null = null;
let lastComboLabel = '';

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
  potionLabelEl.textContent = `藥水 (${combatState.potions})`;
  btnPotion.classList.toggle('empty', combatState.potions <= 0);
}
updatePlayerHud();
updateBossHud();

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

// 右下角戰鬥按鈕：弱攻 / 閃避 / 跳躍 / 重擊派生 C1~C5
const btnSwitchWeapon = document.getElementById('btn-switch-weapon') as HTMLElement;
const switchWeaponLabel = document.getElementById('switch-weapon-label') as HTMLElement;
const skillCooldownMask = document.getElementById('skill-cooldown-mask') as HTMLElement | null;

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
    spawnBurst(pos.x, 0.9, pos.z, cfg.themeColor, 14, 4.6, 0.36);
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
    spawnBurst(pos.x, 0.08, pos.z, 0x94a3b8, 6, 2.2, 0.28);
  }
}

function handleDodge(): void {
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') return;
  soundManager.unlock();
  if (combatSession.player.triggerDodge()) {
    const pos = combatSession.player.mesh.position;
    spawnBurst(pos.x, 0.45, pos.z, 0x38bdf8, 10, 3.8, 0.32);
  }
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
    spawnBurst(pos.x, 0.85, pos.z, 0x34d399, 14, 3.8, 0.4);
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
  } else if (e.code === 'KeyQ' || e.code === 'KeyE') {
    e.preventDefault();
    if (!e.repeat) handleHeavyPress();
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
  const shadowUnlocked = saveData.unlockedSkins.includes('shadow_assassin');

  if (!shadowUnlocked) {
    btnSwitchSkin.classList.remove('shadow-mode');
    btnSwitchSkin.classList.toggle('unlock-ready', saveData.shards >= SKIN_PRICES.shadow_assassin);
    skinLabel.textContent = `解鎖暗影黑兔 (💎${SKIN_PRICES.shadow_assassin})`;
  } else {
    btnSwitchSkin.classList.remove('unlock-ready');
    const isShadow = saveData.equippedSkin === 'shadow_assassin';
    btnSwitchSkin.classList.toggle('shadow-mode', isShadow);
    skinLabel.textContent = isShadow ? '暗影黑兔' : '月光騎士';
  }
}
syncSaveHud();

btnSwitchSkin.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  e.stopPropagation();
  if (!combatSession) return;
  soundManager.unlock();

  const shadowUnlocked = saveData.unlockedSkins.includes('shadow_assassin');
  if (!shadowUnlocked) {
    const result = saveManager.unlockAndEquipSkin('shadow_assassin');
    saveData = result.data;
    if (result.success) {
      soundManager.playUnlockSkin();
      combatSession.player.setSkin('shadow_assassin');
      const pos = combatSession.player.mesh.position;
      spawnBurst(pos.x, 0.9, pos.z, 0xfacc15, 16, 4.5, 0.42);
    }
    syncSaveHud();
    return;
  }

  const nextSkin: SkinId =
    saveData.equippedSkin === 'moonlight_knight' ? 'shadow_assassin' : 'moonlight_knight';
  const result = saveManager.unlockAndEquipSkin(nextSkin);
  saveData = result.data;
  combatSession.player.setSkin(saveData.equippedSkin);
  const isShadow = saveData.equippedSkin === 'shadow_assassin';
  const pos = combatSession.player.mesh.position;
  spawnBurst(pos.x, 0.9, pos.z, isShadow ? 0xfacc15 : 0x38bdf8, 10, 3.6, 0.32);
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
        campfire?.setCameraMode(nextMode === 'wardrobe' ? 'wardrobe' : 'menu');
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
      onSelectWeapon: (weapon: WeaponType) => {
        soundManager.unlock();
        selectedWeapon = weapon;
        campfire?.setWeapon(weapon);
        soundManager.playSwitchWeapon();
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
  lastComboLabel = '';
  musouComboBadge.classList.remove('visible');
  musouComboBadge.textContent = '';

  hideBossAlertBanner();
  updateBossHud();
  renderBattleResultOverlay();
}

function disposeCombatSession(): void {
  if (!combatSession) return;
  clearBurstParticles();
  combatSession.enemyManager?.dispose();
  combatSession.boss?.dispose();
  combatSession.player.dispose();
  combatSession.world.dispose();
  combatSession = null;
}

function enterCampfirePhase(): void {
  combatSession?.player.setHeavyHeld(false);
  lastComboLabel = '';
  musouComboBadge.classList.remove('visible');
  musouComboBadge.textContent = '';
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
    140
  );
  const mapConfig = MAP_CONFIGS[selectedMapId];
  const world = createWorld(combatScene, mapConfig);
  const player = createPlayer(combatScene);
  player.setSkin(saveData.equippedSkin);

  selectedWeapon = saveData.equippedWeapon;
  player.setWeapon(selectedWeapon);
  setWeaponType(selectedWeapon);

  const isBossStage = selectedMapId === 'abyssal_throne';
  const enemyManager = isBossStage
    ? null
    : createEnemyManager(combatScene, mapConfig, {
        camera: combatCamera,
        obstacles: world.getObstacles(),
      });
  const boss = isBossStage
    ? createBoss(combatScene, 'warden', {
        obstacles: world.getObstacles(),
      })
    : null;

  combatSession = {
    scene: combatScene,
    camera: combatCamera,
    world,
    player,
    enemyManager,
    boss,
  };

  const health = player.getHealthState();
  const bossSnapshot = boss?.getState();
  combatState.playerHp = health.hp;
  combatState.maxHp = health.maxHp;
  combatState.potions = health.potions;
  combatState.sessionShards = 0;
  combatState.sessionKills = 0;
  combatState.bankedShards = 0;
  combatState.battleResult = 'playing';
  combatState.hitstopTimer = 0;
  combatState.bossHp = bossSnapshot?.hp ?? 0;
  combatState.bossMaxHp = bossSnapshot?.maxHp ?? 650;
  combatState.bossName = bossSnapshot?.name ?? '';
  combatState.bossSpawned = isBossStage;
  combatState.bossVictoryDelayTimer = -1;
  combatMapNameEl.textContent = mapConfig.name;
  hideBossAlertBanner();
  updatePlayerHud();
  updateBossHud();
  syncSaveHud();
  dodgeCooldownMask.style.transform = 'scaleY(0)';

  cameraState.yaw = 0;
  cameraState.pitch = 0.42;
  cameraState.targetX = 0;
  cameraState.targetY = 0.92;
  cameraState.targetZ = 4.5;
  cameraState.shakeTimer = 0;

  if (!isSoftwareGl) {
    renderer.compile(combatScene, combatCamera);
  }
}

const _moveInput = { x: 0, y: 0 };
const _targetPositions: THREE.Vector3[] = [];

function updateCamera(dt: number, session: CombatSession): void {
  const pPos = session.player.mesh.position;
  const followRate = 1 - Math.exp(-11 * dt);
  cameraState.targetX = THREE.MathUtils.lerp(cameraState.targetX, pPos.x, followRate);
  cameraState.targetY = THREE.MathUtils.lerp(cameraState.targetY, pPos.y + 0.92, followRate);
  cameraState.targetZ = THREE.MathUtils.lerp(cameraState.targetZ, pPos.z, followRate);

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
      updateParticles(rawDt);
      updateCamera(rawDt, session);
    } else if (combatState.hitstopTimer > 0) {
      // 0.05 秒頓幀期間凍結角色與怪物模擬，僅保留鏡頭微震
      combatState.hitstopTimer = Math.max(0, combatState.hitstopTimer - rawDt);
      updateCamera(rawDt, session);
    } else {
      session.world.update(rawDt, elapsed, session.player.mesh.position);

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

      session.player.update(rawDt, getCombinedMoveInput(), cameraState.yaw, _targetPositions);
      session.world.resolveCollisions(session.player.mesh.position, 0.45);
      dodgeCooldownMask.style.transform = `scaleY(${session.player
        .getDodgeCooldownRatio()
        .toFixed(3)})`;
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

      const hitboxes = session.player.getActiveHitboxes();
      const meleeHitbox = session.player.getSwordHitbox();
      if (session.enemyManager) {
        const combatResult = session.enemyManager.update(
          rawDt,
          session.player.mesh.position,
          hitboxes,
          session.camera,
          session.player.isInvulnerable()
        );

        if (combatResult.didHit) {
          combatState.hitstopTimer = 0.05;
          cameraState.shakeDuration = 0.1;
          cameraState.shakeTimer = 0.1;
          cameraState.shakeIntensity = meleeHitbox.comboStep >= 3 ? 0.24 : 0.15;
        }

        if (combatResult.killedCount > 0) {
          combatState.sessionKills += combatResult.killedCount;
          updatePlayerHud();
        }

        if (
          selectedMapId === 'moonlight_ruins' &&
          combatState.sessionKills >= 6 &&
          !combatState.bossSpawned
        ) {
          combatState.bossSpawned = true;
          session.boss = createBoss(session.scene, 'direwolf', {
            obstacles: session.world.getObstacles(),
          });
          const spawnedState = session.boss.getState();
          combatState.bossHp = spawnedState.hp;
          combatState.bossMaxHp = spawnedState.maxHp;
          combatState.bossName = spawnedState.name;
          updateBossHud();

          cameraState.shakeDuration = 0.42;
          cameraState.shakeTimer = 0.42;
          cameraState.shakeIntensity = 0.36;
          showBossAlertBanner('⚠️ 領域首領現身：月光腐化巨狼');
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
          rawDt,
          session.player.mesh.position,
          hitboxes,
          session.player.isInvulnerable()
        );
        combatState.bossHp = bossRes.hp;
        combatState.bossMaxHp = bossRes.maxHp;
        combatState.bossName = bossRes.name;
        updateBossHud();

        if (bossRes.didHitBoss) {
          combatState.hitstopTimer = 0.05;
          cameraState.shakeDuration = 0.11;
          cameraState.shakeTimer = 0.11;
          cameraState.shakeIntensity = meleeHitbox.comboStep >= 3 ? 0.26 : 0.16;
        }

        if (bossRes.collectedShards > 0) {
          combatState.sessionShards += bossRes.collectedShards;
          updatePlayerHud();
        }

        if (bossRes.playerDamaged > 0) {
          const wasHit = session.player.takeDamage(
            bossRes.playerDamaged,
            bossRes.attackerPos ?? undefined
          );
          if (wasHit) {
            const health = session.player.getHealthState();
            combatState.playerHp = health.hp;
            combatState.potions = health.potions;
            cameraState.shakeDuration = 0.28;
            cameraState.shakeTimer = 0.28;
            cameraState.shakeIntensity = 0.38;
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

      const latestHealth = session.player.getHealthState();
      if (latestHealth.hp !== combatState.playerHp) {
        combatState.playerHp = latestHealth.hp;
        combatState.potions = latestHealth.potions;
        updatePlayerHud();
      }

      updateParticles(rawDt);
      updateCamera(rawDt, session);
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
