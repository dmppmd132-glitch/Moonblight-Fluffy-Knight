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
  getBossRushWaveSpec,
  type BossRushTrialCompletionSummary,
  type BossRushWaveSpec,
} from './game/bossRush';
import { createBattleHud, formatBossRushWaveLabel } from './game/battleHud';
import {
  createEnemyManager,
  type EnemyArchetype,
  type EnemyEntity,
  type EnemyManager,
} from './game/enemies';
import { BATTLEFIELD_LEVEL_CONFIGS, MAP_CONFIGS, type MapId } from './game/maps';
import type { BattlefieldLevelConfig, OutpostRuntimeState } from './game/levelTypes';
import { createOutpostSystem, type OutpostSystem } from './game/outpostSystem';
import {
  STAGE2_CRIMSON_MIRE_EXPANSION,
  STAGE3_ABYSSAL_THRONE_EXPANSION,
} from './game/stageOutpostConfigs';
import {
  createPlayer,
  type CloakId,
  type PlayerController,
  type SkinId,
  type SwordHitbox,
  type WeaponId,
  type WeaponType,
} from './game/player';
import { CLOAK_CONFIGS, SKIN_CONFIGS, resolveTrailColors } from './game/skinConfigs';
import { resolveCustomTrailPalette } from './game/cosmeticCatalog';
import type { SpiritCosmeticId, SpiritSkillId } from './game/forgeAndSpirits';
import { WEAPON_CONFIGS } from './game/weapons';
import { saveManager, type AnyCosmeticId, type CosmeticCategory } from './game/saveData';
import { soundManager } from './game/sound';
import { createWorld, type WorldController } from './game/world';
import {
  disposeCombatPopups,
  initCombatPopups,
  updateCombatPopups,
} from './game/combatPopups';
import {
  createUltimateCutinController,
  resolveCutinConfigFromSave,
} from './ui/ultimateCutin';
import { createBossIntroCutinController } from './ui/bossIntroCutin';
import {
  createEmptyHuntingMaterials,
  formatMaterialDropsSummary,
  mergeHuntingMaterialDrops,
} from './systems/bossHunt';
import {
  resolveActiveResonance,
  type ResonanceLockState,
} from './systems/fashionResonance';
import {
  createEclipseFamiliar,
  type EclipseFamiliarController,
  type EclipseFamiliarId,
} from './systems/eclipseFamiliar';
import type { BestiaryEncounterInput } from './systems/huntingBestiary';
import { resolveTemperedStageStats } from './systems/temperedBloodmoon';
import {
  applyRendererQualitySettings,
  getGraphicsQualityPreset,
  resolveStageAtmosphereTuning,
  resolveTargetPixelRatio,
} from './systems/visualAtmosphere';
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

const container = document.getElementById('game-container') as HTMLElement;
const renderer = new THREE.WebGLRenderer({
  antialias: !isSoftwareGl,
  powerPreference: 'high-performance',
  logarithmicDepthBuffer: false,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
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

const wardrobeDrag = {
  active: false,
  pointerId: null as number | null,
  startX: 0,
  startY: 0,
  lastX: 0,
  lastTime: 0,
  lastVelYaw: 0,
  dragged: false,
};

function resetWardrobeDrag(): void {
  wardrobeDrag.active = false;
  wardrobeDrag.pointerId = null;
  wardrobeDrag.lastVelYaw = 0;
  wardrobeDrag.dragged = false;
}

renderer.domElement.addEventListener(
  'pointerdown',
  (e) => {
    if (gamePhase !== 'campfire' || !campfire) return;
    soundManager.unlock();
    if (menuMode === 'wardrobe') {
      wardrobeDrag.active = true;
      wardrobeDrag.pointerId = e.pointerId;
      wardrobeDrag.startX = e.clientX;
      wardrobeDrag.startY = e.clientY;
      wardrobeDrag.lastX = e.clientX;
      wardrobeDrag.lastTime = performance.now();
      wardrobeDrag.lastVelYaw = 0;
      wardrobeDrag.dragged = false;
      campfire.rotateWardrobePreview(0, 0);
      return;
    }
    campfire.handleTap(e.clientX, e.clientY, renderer.domElement);
  },
  { passive: true }
);

window.addEventListener(
  'pointermove',
  (e) => {
    if (!wardrobeDrag.active || e.pointerId !== wardrobeDrag.pointerId) return;
    if (gamePhase !== 'campfire' || menuMode !== 'wardrobe' || !campfire) {
      resetWardrobeDrag();
      return;
    }
    const dx = e.clientX - wardrobeDrag.lastX;
    const totalDist = Math.hypot(e.clientX - wardrobeDrag.startX, e.clientY - wardrobeDrag.startY);
    if (totalDist >= 6) {
      wardrobeDrag.dragged = true;
    }
    const now = performance.now();
    const dtSec = Math.max(0.004, (now - wardrobeDrag.lastTime) / 1000);
    const deltaYaw = dx * 0.0125;
    if (wardrobeDrag.dragged) {
      campfire.rotateWardrobePreview(deltaYaw, 0);
      wardrobeDrag.lastVelYaw = THREE.MathUtils.lerp(
        wardrobeDrag.lastVelYaw,
        deltaYaw / dtSec,
        0.55
      );
    }
    wardrobeDrag.lastX = e.clientX;
    wardrobeDrag.lastTime = now;
  },
  { passive: true }
);

const endWardrobeDrag = (e: PointerEvent) => {
  if (!wardrobeDrag.active || e.pointerId !== wardrobeDrag.pointerId) return;
  const wasDragged = wardrobeDrag.dragged;
  const releaseVel =
    performance.now() - wardrobeDrag.lastTime < 90 ? wardrobeDrag.lastVelYaw * 0.65 : 0;
  resetWardrobeDrag();
  if (gamePhase !== 'campfire' || menuMode !== 'wardrobe' || !campfire) return;
  if (wasDragged) {
    campfire.rotateWardrobePreview(0, releaseVel);
  } else if (e.type === 'pointerup') {
    campfire.handleTap(e.clientX, e.clientY, renderer.domElement);
  }
};
window.addEventListener('pointerup', endWardrobeDrag);
window.addEventListener('pointercancel', endWardrobeDrag);
window.addEventListener('blur', resetWardrobeDrag);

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
  activeBossType: BossType | null;
  eclipseFamiliar: EclipseFamiliarController | null;
  temperedActive: boolean;
  lockReticle: LockOnReticle;
  outpostGuards: Map<string, OutpostGuardState>;
  levelConfig: BattlefieldLevelConfig;
  outpostSystem: OutpostSystem;
  baseBgColor: THREE.Color;
  baseFogColor: THREE.Color;
  baseFogDensity: number;
  baseMoonColor: THREE.Color;
  baseMoonIntensity: number;
  eclipseBlend: number;
}

const ECLIPSE_BG_TARGET = new THREE.Color(0x14081c);
const ECLIPSE_MOON_TARGET = new THREE.Color(0xf43f5e);

function applyEclipseAtmosphere(session: CombatSession, rawBlend: number): void {
  const blend = rawBlend <= 0.002 ? 0 : Math.min(1, rawBlend);
  session.eclipseBlend = blend;

  if (blend === 0) {
    if (session.scene.background instanceof THREE.Color) {
      session.scene.background.copy(session.baseBgColor);
    }
    if (session.scene.fog instanceof THREE.FogExp2) {
      session.scene.fog.color.copy(session.baseFogColor);
      session.scene.fog.density = session.baseFogDensity;
    }
    session.world.moonLight.color.copy(session.baseMoonColor);
    session.world.moonLight.intensity = session.baseMoonIntensity;
    return;
  }

  if (session.scene.background instanceof THREE.Color) {
    session.scene.background.copy(session.baseBgColor).lerp(ECLIPSE_BG_TARGET, blend);
  }
  if (session.scene.fog instanceof THREE.FogExp2) {
    session.scene.fog.color.copy(session.baseFogColor).lerp(ECLIPSE_BG_TARGET, blend);
    const targetDensity = Math.max(session.baseFogDensity, 0.014);
    session.scene.fog.density =
      session.baseFogDensity + (targetDensity - session.baseFogDensity) * (blend * 0.65);
  }
  session.world.moonLight.color.copy(session.baseMoonColor).lerp(ECLIPSE_MOON_TARGET, blend * 0.85);
  session.world.moonLight.intensity =
    session.baseMoonIntensity * (1 - blend * 0.25) + 0.55 * blend;
}

const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
pmremGenerator.dispose();

let saveData = saveManager.load();
applyRendererQualitySettings(renderer, saveData.graphicsQuality, isSoftwareGl);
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
  partBreakSlowTimer: 0,
  comboCount: 0,
  maxCombo: 0,
  comboTimer: 0,
  stageCleared: false,
  defeatedBossType: null as BossType | null,
  newlyUnlockedCosmetics: [] as string[],
  sessionMaterials: createEmptyHuntingMaterials(),
  activeResonanceLabel: '',
  temperedActive: false,
  bestiaryEncounters: {} as Partial<
    Record<BossType, { kills: number; tailSevers: number; armorShatters: number }>
  >,
  bossHp: 0,
  bossMaxHp: 650,
  bossPoise: 210,
  bossMaxPoise: 210,
  bossStaggered: false,
  bossShielded: false,
  bossSeverRatio: 0,
  bossShatterRatio: 0,
  bossShatterVulnerable: false,
  bossWeakPointActive: false,
  bossName: '',
  bossSpawned: false,
  bossVictoryDelayTimer: -1,
  bossRushTransitionTimer: -1,
  bossRushChoiceOpen: false,
  cutinActive: false,
  bossIntroActive: false,
  bossRushSummary: null as BossRushResultSummary | null,
  lockedTarget: null as LockedTargetRef | null,
};

function recordBestiaryEvent(
  bossType: BossType | null,
  field: 'kills' | 'tailSevers' | 'armorShatters'
): void {
  if (!bossType) return;
  const existing = combatState.bestiaryEncounters[bossType] ?? {
    kills: 0,
    tailSevers: 0,
    armorShatters: 0,
  };
  existing[field] += 1;
  combatState.bestiaryEncounters[bossType] = existing;
}

function buildBestiaryEncounterList(): BestiaryEncounterInput[] {
  const out: BestiaryEncounterInput[] = [];
  for (const key of Object.keys(combatState.bestiaryEncounters) as BossType[]) {
    const rec = combatState.bestiaryEncounters[key];
    if (rec && (rec.kills > 0 || rec.tailSevers > 0 || rec.armorShatters > 0)) {
      out.push({
        bossType: key,
        kills: rec.kills,
        tailSevers: rec.tailSevers,
        armorShatters: rec.armorShatters,
      });
    }
  }
  return out;
}

const ultimateCutin = createUltimateCutinController();
const bossIntroCutin = createBossIntroCutinController();

const cameraState = {
  yaw: 0,
  pitch: 0.42,
  distance: 6.4,
  zoomBoost: 0,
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

const battleHud = createBattleHud(selectedMapId);
const lastSafePlayerPos = new THREE.Vector3(0, 0, 70);
let altarHintShown = false;
let bossCrystalResonanceActive = false;
let bossRushPickupShards = 0;

function getComboShardMultiplier(combo: number): number {
  if (combo >= 100) return 1.5;
  if (combo >= 50) return 1.35;
  if (combo >= 20) return 1.2;
  return 1.0;
}

function syncPlayerHud(): void {
  battleHud.updatePlayerStats({
    hp: combatState.playerHp,
    maxHp: combatState.maxHp,
    potions: combatState.potions,
    kills: combatState.sessionKills,
    shards: combatState.sessionShards,
  });
}

function getTargetOutpostSummary(outposts: readonly OutpostRuntimeState[]): {
  targetOutpostName?: string;
  targetOutpostProgress: number;
  targetOutpostInside: boolean;
} {
  let insideTarget: OutpostRuntimeState | null = null;
  let nextTarget: OutpostRuntimeState | null = null;
  for (let i = 0; i < outposts.length; i++) {
    const op = outposts[i];
    if (op.captured) continue;
    if (!nextTarget) nextTarget = op;
    if (op.playerInside) {
      insideTarget = op;
      break;
    }
  }
  const target = insideTarget ?? nextTarget;
  return {
    targetOutpostName: target?.name,
    targetOutpostProgress: target?.progress ?? 0,
    targetOutpostInside: Boolean(target?.playerInside),
  };
}

function syncBossAndStageHud(session: CombatSession | null): void {
  const showBoss =
    gamePhase === 'combat' &&
    Boolean(session?.boss) &&
    combatState.bossHp > 0 &&
    combatState.battleResult === 'playing';
  battleHud.updateBossHud({
    visible: showBoss,
    name: combatState.bossName,
    hp: combatState.bossHp,
    maxHp: combatState.bossMaxHp,
    poise: combatState.bossPoise,
    maxPoise: combatState.bossMaxPoise,
    staggered: combatState.bossStaggered,
    shielded: combatState.bossShielded,
    severRatio: combatState.bossSeverRatio,
    shatterRatio: combatState.bossShatterRatio,
    shatterVulnerable: combatState.bossShatterVulnerable,
  });

  const showStage =
    gamePhase === 'combat' &&
    combatMode === 'stage' &&
    Boolean(session) &&
    !showBoss &&
    combatState.battleResult === 'playing';
  let capturedOutposts = 0;
  let totalOutposts = 0;
  let targetSummary: ReturnType<typeof getTargetOutpostSummary> = {
    targetOutpostProgress: 0,
    targetOutpostInside: false,
  };
  if (showStage && session) {
    const outposts = session.outpostSystem.getOutposts();
    totalOutposts = outposts.length;
    for (let i = 0; i < totalOutposts; i++) {
      if (outposts[i].captured) capturedOutposts += 1;
    }
    targetSummary = getTargetOutpostSummary(outposts);
  }
  battleHud.updateStageStatus({
    visible: showStage,
    mapId: selectedMapId,
    capturedOutposts,
    totalOutposts,
    targetOutpostName: targetSummary.targetOutpostName,
    targetOutpostProgress: targetSummary.targetOutpostProgress,
    targetOutpostInside: targetSummary.targetOutpostInside,
  });
}

syncPlayerHud();
syncBossAndStageHud(null);
battleHud.syncUltimate(combatState.ultimateCooldownTimer, ULTIMATE_COOLDOWN_SEC);
battleHud.syncCombo({ visible: false, count: 0 });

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
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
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
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const innerRing = new THREE.Mesh(innerGeo, innerMat);
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.03;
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
  battleHud.syncLockOn(Boolean(combatState.lockedTarget));
}

function isCombatInputActive(): boolean {
  return (
    gamePhase === 'combat' &&
    Boolean(combatSession) &&
    combatState.battleResult === 'playing' &&
    !combatState.bossRushChoiceOpen &&
    !combatState.cutinActive &&
    !combatState.bossIntroActive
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
  const initialHint =
    combatSession?.player.getCurrentWeapon() === selectedWeapon
      ? combatSession.player.getHeavyDerivationState().tag
      : selectedWeapon === 'twinblades'
        ? 'C1 突刺'
        : selectedWeapon === 'katana'
          ? 'C1 一閃'
          : selectedWeapon === 'blood_scythe'
            ? 'C1 聚怪'
            : selectedWeapon === 'moon_staff'
              ? 'C1 斥力'
              : selectedWeapon === 'starlight_bow'
                ? 'C1 散射'
                : 'C1 重劈';
  battleHud.setWeaponTheme(cfg.themeColor, '重擊', initialHint);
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
  const customTrail = resolveCustomTrailPalette(saveData.equippedCosmetics.trailStyle);
  const { trailColor, accentColor } = customTrail
    ? { trailColor: customTrail.glideColor, accentColor: customTrail.accentColor }
    : resolveTrailColors(saveData.equippedSkin, saveData.equippedCloak);
  if (threatPos && combatSession.player.triggerPerfectDodge(threatPos)) {
    combatState.bulletTimeTimer = 0.45;
    battleHud.setBulletTimeActive(true);
    spawnBurst(pos.x, pos.y + 0.65, pos.z, accentColor, 16, 5.2, 0.4);
    battleHud.showFloatingMessage('⚡ 極限閃避 · 月光反擊！', 1400);
    return;
  }
  if (combatSession.player.triggerDodge()) {
    spawnBurst(pos.x, pos.y + 0.45, pos.z, trailColor, 10, 3.8, 0.32);
  }
}

const ultTargetsBuffer: THREE.Vector3[] = [];

function collectLiveUltTargets(): void {
  ultTargetsBuffer.length = 0;
  if (!combatSession) return;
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
}

function executeUltimateCombatBurst(): void {
  combatState.cutinActive = false;
  if (
    gamePhase !== 'combat' ||
    !combatSession ||
    combatState.battleResult !== 'playing' ||
    combatState.bossRushChoiceOpen
  ) {
    return;
  }

  collectLiveUltTargets();
  combatSession.player.triggerUltimate(ultTargetsBuffer);
  combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.055);
  triggerCameraShake(0.45, 0.52);

  const pos = combatSession.player.mesh.position;
  const cfg = WEAPON_CONFIGS[combatSession.player.getCurrentWeapon()];
  const customTrail = resolveCustomTrailPalette(saveData.equippedCosmetics.trailStyle);
  spawnBurst(
    pos.x,
    pos.y + 1.0,
    pos.z,
    customTrail ? customTrail.accentColor : 0xfacc15,
    18,
    6.0,
    0.48
  );
  spawnBurst(
    pos.x,
    pos.y + 0.85,
    pos.z,
    customTrail ? customTrail.primaryColor : cfg.themeColor,
    14,
    5.2,
    0.42
  );
  battleHud.syncUltimate(combatState.ultimateCooldownTimer, ULTIMATE_COOLDOWN_SEC, true);
  battleHud.setEclipseActive(true);
}

function triggerUltimate(): void {
  if (!isCombatInputActive() || !combatSession) return;
  if (combatState.ultimateCooldownTimer > 0) return;
  soundManager.unlock();

  collectLiveUltTargets();
  const weapon = combatSession.player.getCurrentWeapon();
  combatState.ultimateCooldownTimer = ULTIMATE_COOLDOWN_SEC;
  combatState.cutinActive = true;
  clearCombatInputsForOverlay();
  combatSession.player.prepareUltimateCutin(ultTargetsBuffer);

  if (weapon === 'katana') {
    soundManager.playKatanaDraw();
  } else if (weapon === 'moon_staff') {
    soundManager.playMagicCast();
  } else if (weapon === 'starlight_bow') {
    soundManager.playBowShoot(1.15);
  } else {
    soundManager.playSkillBurst();
  }

  battleHud.syncUltimate(combatState.ultimateCooldownTimer, ULTIMATE_COOLDOWN_SEC, true);
  battleHud.setEclipseActive(true);
  ultimateCutin.play(resolveCutinConfigFromSave(weapon, saveData, executeUltimateCombatBurst));
}

let activeEntranceBossType: BossType = 'warden';

function finishBossEntranceCutin(): void {
  combatState.bossIntroActive = false;
  if (
    gamePhase !== 'combat' ||
    !combatSession ||
    combatState.battleResult !== 'playing' ||
    combatState.bossRushChoiceOpen
  ) {
    return;
  }
  triggerCameraShake(0.46, 0.52);
  combatSession.boss?.triggerEntranceImpact();
  if (combatSession.boss) {
    const bPos = combatSession.boss.root.position;
    const primaryBurst =
      activeEntranceBossType === 'direwolf'
        ? 0x38bdf8
        : activeEntranceBossType === 'executioner'
          ? 0x2dd4bf
          : 0xf43f5e;
    const secondaryBurst =
      activeEntranceBossType === 'direwolf'
        ? 0xbae6fd
        : activeEntranceBossType === 'executioner'
          ? 0xa855f7
          : 0x38bdf8;
    spawnBurst(bPos.x, bPos.y + 1.4, bPos.z, primaryBurst, 24, 7.6, 0.52);
    spawnBurst(bPos.x, bPos.y + 1.2, bPos.z, secondaryBurst, 18, 6.2, 0.48);
  }
}

function triggerBossEntranceCutin(
  bossType: BossType,
  options?: { titleOverride?: string; waveLabel?: string }
): void {
  if (gamePhase !== 'combat' || !combatSession || combatState.battleResult !== 'playing') {
    return;
  }
  activeEntranceBossType = bossType;
  combatState.cutinActive = false;
  ultimateCutin.forceClose();
  combatState.bossIntroActive = true;
  clearCombatInputsForOverlay();
  soundManager.playBossRoar();
  bossIntroCutin.play({
    bossType,
    titleOverride: options?.titleOverride,
    waveLabel: options?.waveLabel,
    duration: 0.85,
    onComplete: finishBossEntranceCutin,
  });
}

function handlePotion(): void {
  if (!isCombatInputActive() || !combatSession) return;
  soundManager.unlock();
  if (combatSession.player.usePotion()) {
    const health = combatSession.player.getHealthState();
    combatState.playerHp = health.hp;
    combatState.potions = health.potions;
    syncPlayerHud();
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
  if (combatState.bossIntroActive) {
    if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') && !e.repeat) {
      e.preventDefault();
      bossIntroCutin.skip();
    }
    return;
  }
  if (combatState.cutinActive) {
    if ((e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') && !e.repeat) {
      e.preventDefault();
      ultimateCutin.skip();
    }
    return;
  }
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
        resetWardrobeDrag();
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
      onUnlockOrEquipFamiliar: (familiarId: EclipseFamiliarId) => {
        soundManager.unlock();
        const result = saveManager.unlockAndEquipFamiliar(familiarId);
        saveData = result.data;
        if (result.success) {
          if (result.unlockedNew) {
            soundManager.playUnlockSkin();
          } else {
            soundManager.playSwitchWeapon();
          }
        }
        renderCampfireMenu();
      },
      onClaimBestiaryMilestone: (milestoneId: string) => {
        soundManager.unlock();
        const result = saveManager.claimBestiaryMilestone(milestoneId);
        saveData = result.data;
        if (result.success) {
          soundManager.playUnlockSkin();
        }
        renderCampfireMenu();
      },
      onSetTemperedEnabled: (enabled: boolean) => {
        soundManager.unlock();
        const result = saveManager.setTemperedBloodmoonEnabled(enabled);
        saveData = result.data;
        renderCampfireMenu();
      },
      onFlipWardrobePreview: () => {
        soundManager.unlock();
        campfire?.flipWardrobePreview();
      },
      onResetWardrobePreview: () => {
        soundManager.unlock();
        campfire?.resetWardrobePreview();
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
      onUnlockOrEquipCosmetic: (cosmeticId: AnyCosmeticId) => {
        soundManager.unlock();
        const result = saveManager.unlockAndEquipCosmetic(cosmeticId);
        saveData = result.data;
        if (result.success) {
          if (result.unlockedNew) {
            soundManager.playUnlockSkin();
          } else {
            soundManager.playSwitchWeapon();
          }
          campfire?.setCustomCosmetics(saveData.equippedCosmetics);
        }
        renderCampfireMenu();
      },
      onUnequipCosmetic: (category: CosmeticCategory) => {
        soundManager.unlock();
        const result = saveManager.unequipCosmeticSlot(category);
        saveData = result.data;
        if (result.success) {
          soundManager.playSwitchWeapon();
          campfire?.setCustomCosmetics(saveData.equippedCosmetics);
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
          campfire?.setWeaponRefinementTier(saveData.weaponRefinements?.[selectedWeapon] || 0);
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
      onCraftCosmeticWithMaterials: (cosmeticId: AnyCosmeticId) => {
        soundManager.unlock();
        const result = saveManager.craftCosmeticWithMaterials(cosmeticId);
        saveData = result.data;
        if (result.success) {
          soundManager.playForgeUpgrade();
          campfire?.setCustomCosmetics(saveData.equippedCosmetics);
        }
        renderCampfireMenu();
      },
      onRefineWeapon: (weaponId: WeaponId) => {
        soundManager.unlock();
        const result = saveManager.refineWeapon(weaponId);
        saveData = result.data;
        if (result.success) {
          soundManager.playForgeUpgrade();
          campfire?.setWeaponRefinementTier(saveData.weaponRefinements?.[selectedWeapon] || 0);
        }
        renderCampfireMenu();
      },
      onSetResonanceLock: (lockState: ResonanceLockState) => {
        soundManager.unlock();
        const result = saveManager.setResonanceLock(lockState);
        saveData = result.data;
        if (result.success) {
          soundManager.playSwitchWeapon();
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
          campfire?.setWeaponRefinementTier(saveData.weaponRefinements?.[selectedWeapon] || 0);
          if (selectedWeapon === 'katana') {
            soundManager.playKatanaDraw();
          } else {
            soundManager.playSwitchWeapon();
          }
        }
        renderCampfireMenu();
      },
      onToggleGraphicsQuality: () => {
        soundManager.unlock();
        const nextMode = saveData.graphicsQuality === 'balanced' ? 'high' : 'balanced';
        const result = saveManager.setGraphicsQuality(nextMode);
        saveData = result.data;
        const preset = getGraphicsQualityPreset(saveData.graphicsQuality);
        if (campfire) {
          campfire.scene.environmentIntensity = preset.campfireEnvIntensity;
          applyRendererQualitySettings(renderer, saveData.graphicsQuality, isSoftwareGl, [
            campfire.moonLight,
            campfire.fireLight,
          ]);
        } else {
          applyRendererQualitySettings(renderer, saveData.graphicsQuality, isSoftwareGl);
        }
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
      mapName: combatMode === 'boss_rush' ? '月蝕無盡試煉' : MAP_CONFIGS[selectedMapId].name,
      sessionKills: combatState.sessionKills,
      sessionShards: combatState.sessionShards,
      bankedShards: combatState.bankedShards,
      newlyUnlockedCosmetics: combatState.newlyUnlockedCosmetics,
      sessionMaterials: combatState.sessionMaterials,
      activeResonanceLabel: combatState.activeResonanceLabel,
      bossRushSummary: combatState.bossRushSummary,
      temperedActive: combatState.temperedActive,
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
  clearBurstParticles();
  bossCrystalResonanceActive = false;
  combatState.bossShielded = false;
  combatState.lockedTarget = null;
  syncLockOnUi();
  session.lockReticle.group.visible = false;

  const waveTempered = resolveTemperedStageStats(
    spec.hpMultiplier,
    spec.damageMultiplier,
    1.0,
    session.temperedActive
  );
  session.activeBossType = spec.bossType;
  session.boss = createBoss(session.scene, spec.bossType, {
    spawnPosition: { x: 0, y: 9, z: -61 },
    obstacles: session.world.getObstacles(),
    getGroundHeight: (x, z) => session.world.getGroundHeight(x, z),
    resolveWorldCollision: (pos, r) => session.world.resolveCollisions(pos, r),
    hpMultiplier: waveTempered.bossHpMult,
    damageMultiplier: waveTempered.bossDamageMult,
    attackCooldownMult: waveTempered.bossAttackCooldownMult,
    rareDropBoost: waveTempered.rareDropBoost,
    titleOverride: session.temperedActive ? `🩸 ${spec.title}` : spec.title,
    isBossRushWave: true,
  });

  const spawnedState = session.boss.getState();
  combatState.bossHp = spawnedState.hp;
  combatState.bossMaxHp = spawnedState.maxHp;
  combatState.bossPoise = spawnedState.poise;
  combatState.bossMaxPoise = spawnedState.maxPoise;
  combatState.bossStaggered = spawnedState.staggered;
  combatState.bossShielded = Boolean(spawnedState.shielded);
  combatState.bossSeverRatio = 0;
  combatState.bossShatterRatio = 0;
  combatState.bossShatterVulnerable = false;
  combatState.bossName = spawnedState.name;
  combatState.bossSpawned = true;
  syncBossAndStageHud(session);
  const snap = bossRushManager.getSnapshot();
  battleHud.updateBossRushHud({ waveSpec: snap.currentWaveSpec, elapsedSec: snap.elapsedSec });

  battleHud.showFloatingMessage(`⚔️ ${formatBossRushWaveLabel(spec)} · ${spec.title}降臨！`, 3000);
  triggerBossEntranceCutin(spec.bossType, {
    titleOverride: spec.title,
    waveLabel: formatBossRushWaveLabel(spec),
  });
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
  combatState.cutinActive = false;
  combatState.bossIntroActive = false;
  ultimateCutin.forceClose();
  bossIntroCutin.forceClose();
  clearCombatInputsForOverlay();
  combatState.lockedTarget = null;
  if (combatSession) {
    combatSession.lockReticle.group.visible = false;
  }
  battleHud.clearForOverlay();
  renderBattleResultOverlay();
}

function settleBossRushBattle(summary: BossRushTrialCompletionSummary): void {
  if (combatState.battleResult !== 'playing') return;
  combatState.bossRushChoiceOpen = false;
  combatState.partBreakSlowTimer = 0;
  cameraState.zoomBoost = 0;
  combatState.battleResult = summary.phase === 'victory_settled' ? 'victory' : 'defeat';

  const temperedMult = combatState.temperedActive ? 1.4 : 1.0;
  const banked = Math.round((summary.rewards.totalShards + bossRushPickupShards) * temperedMult);
  combatState.sessionShards = banked;
  combatState.bankedShards = banked;

  const progressRes = saveManager.recordBossRushResult({
    clearedWaves: summary.clearedWaves,
    threeWaveClearTimeSec: summary.threeWaveClearTimeSec,
    shardsEarned: banked,
    defeatedBosses: summary.defeatedBosses,
    maxCombo: combatState.maxCombo,
    weaponUsed: selectedWeapon,
    temperedVictory: combatState.temperedActive,
    bestiaryEncounters: buildBestiaryEncounterList(),
  });
  saveData = saveManager.addHuntingMaterials(combatState.sessionMaterials);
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
  combatState.partBreakSlowTimer = 0;
  cameraState.zoomBoost = 0;
  combatState.battleResult = result;
  const temperedMult = result === 'victory' && combatState.temperedActive ? 1.4 : 1.0;
  const kept =
    result === 'victory'
      ? Math.round(combatState.sessionShards * temperedMult)
      : Math.floor(combatState.sessionShards * 0.5);
  combatState.bankedShards = kept;

  const progressRes = saveManager.recordBattleProgress({
    mapId: selectedMapId,
    victory: result === 'victory',
    stageCleared: combatState.stageCleared,
    bossDefeated: combatState.defeatedBossType,
    maxCombo: combatState.maxCombo,
    shardsEarned: kept,
    weaponUsed: selectedWeapon,
    temperedVictory: combatState.temperedActive,
    bestiaryEncounters: buildBestiaryEncounterList(),
  });
  saveData = saveManager.addHuntingMaterials(combatState.sessionMaterials);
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
  combatState.cutinActive = false;
  combatState.bossIntroActive = false;
  combatState.partBreakSlowTimer = 0;
  cameraState.zoomBoost = 0;
  ultimateCutin.forceClose();
  bossIntroCutin.forceClose();
  if (!combatSession) return;
  applyEclipseAtmosphere(combatSession, 0);
  battleHud.setEclipseActive(false);
  combatSession.outpostSystem.reset();
  _clearedOutpostIds.length = 0;
  for (const key of Object.keys(_outpostGuardCounts)) {
    delete _outpostGuardCounts[key];
  }
  clearBurstParticles();
  disposeCombatPopups();
  combatSession.lockReticle.dispose();
  combatSession.eclipseFamiliar?.dispose();
  combatSession.enemyManager?.dispose();
  combatSession.prewarmedBoss?.dispose();
  combatSession.boss?.dispose();
  combatSession.player.dispose();
  combatSession.world.dispose();
  combatSession = null;
}

function enterCampfirePhase(): void {
  combatState.cutinActive = false;
  combatState.bossIntroActive = false;
  combatState.partBreakSlowTimer = 0;
  cameraState.zoomBoost = 0;
  ultimateCutin.forceClose();
  bossIntroCutin.forceClose();
  combatSession?.player.setHeavyHeld(false);
  combatState.lockedTarget = null;
  bossCrystalResonanceActive = false;
  combatState.bossShielded = false;
  combatState.bossWeakPointActive = false;
  combatState.bulletTimeTimer = 0;
  combatState.comboCount = 0;
  combatState.comboTimer = 0;
  combatState.bossRushChoiceOpen = false;
  combatState.bossRushTransitionTimer = -1;
  combatState.bossRushSummary = null;
  bossRushManager.reset();
  disposeCombatSession();

  clearCombatInputsForOverlay();
  resetWardrobeDrag();

  combatMode = 'stage';
  gamePhase = 'campfire';
  menuMode = 'menu';
  battleHud.resetForCampfire();

  campfire?.dispose();
  campfire = createCampfireScene({
    initialSkin: saveData.equippedSkin,
    initialCloak: saveData.equippedCloak,
    initialCosmetics: saveData.equippedCosmetics,
    initialWeapon: selectedWeapon,
    initialMode: menuMode,
    aspect: window.innerWidth / window.innerHeight,
  });
  campfire.setWeaponRefinementTier(saveData.weaponRefinements?.[selectedWeapon] || 0);
  const campfireQualityPreset = getGraphicsQualityPreset(saveData.graphicsQuality);
  campfire.scene.environment = envTexture;
  campfire.scene.environmentIntensity = campfireQualityPreset.campfireEnvIntensity;
  applyRendererQualitySettings(renderer, saveData.graphicsQuality, isSoftwareGl, [
    campfire.moonLight,
    campfire.fireLight,
  ]);

  if (!isSoftwareGl) {
    renderer.compile(campfire.scene, campfire.camera);
  }
  renderCampfireMenu();
}

function enterCombatPhase(options: { bossRush?: boolean } = {}): void {
  resetWardrobeDrag();
  disposeCombatSession();
  campfire?.dispose();
  campfire = null;

  _clearedOutpostIds.length = 0;
  for (const key of Object.keys(_outpostGuardCounts)) {
    delete _outpostGuardCounts[key];
  }

  const isBossRush = Boolean(options.bossRush);
  combatMode = isBossRush ? 'boss_rush' : 'stage';
  gamePhase = 'combat';
  campfireMenuRoot.render(null);

  const combatQualityPreset = getGraphicsQualityPreset(saveData.graphicsQuality);
  const combatScene = new THREE.Scene();
  combatScene.environment = envTexture;
  combatScene.environmentIntensity = combatQualityPreset.combatEnvIntensity;

  const combatCamera = new THREE.PerspectiveCamera(
    56,
    window.innerWidth / window.innerHeight,
    0.25,
    180
  );
  const temperedActive = Boolean(saveData.temperedBloodmoonEnabled);
  const effectiveMapId: MapId = isBossRush ? 'moonlight_ruins' : selectedMapId;
  const mapConfig = MAP_CONFIGS[effectiveMapId];
  const temperedStageStats = resolveTemperedStageStats(
    mapConfig.bossHpMultiplier ?? 1.0,
    mapConfig.bossDamageMultiplier ?? 1.0,
    mapConfig.enemyHpMultiplier ?? 1.0,
    temperedActive
  );
  const enemyMapConfig = temperedActive
    ? { ...mapConfig, enemyHpMultiplier: temperedStageStats.enemyHpMult }
    : mapConfig;
  const isSkyRuins = !isBossRush && effectiveMapId === 'abyssal_throne';
  const isMoonlightStage1 = !isBossRush && effectiveMapId === 'moonlight_ruins';
  battleHud.resetForCombat(effectiveMapId, isBossRush);
  const world = createWorld(combatScene, mapConfig);
  const atmosphereTuning = resolveStageAtmosphereTuning(effectiveMapId, temperedActive);
  if (world.rimLight) {
    world.rimLight.color.setHex(atmosphereTuning.rimColorHex);
    world.rimLight.intensity = atmosphereTuning.rimIntensity;
  }
  if (world.ambientLight) {
    world.ambientLight.intensity *= atmosphereTuning.ambientBoost;
  }
  world.moonLight.color.lerp(
    new THREE.Color(atmosphereTuning.moonBlendHex),
    atmosphereTuning.moonBlendFactor
  );
  const stageFogTint = new THREE.Color(atmosphereTuning.fogBlendHex);
  if (combatScene.background instanceof THREE.Color) {
    combatScene.background.lerp(stageFogTint, atmosphereTuning.fogBlendFactor);
  }
  if (combatScene.fog instanceof THREE.FogExp2) {
    combatScene.fog.color.lerp(stageFogTint, atmosphereTuning.fogBlendFactor);
    if (temperedActive) {
      combatScene.fog.density = Math.max(combatScene.fog.density, mapConfig.fogDensity * 1.12);
    }
  }
  world.setDustOpacity?.(combatQualityPreset.dustOpacityScale);
  applyRendererQualitySettings(renderer, saveData.graphicsQuality, isSoftwareGl, [
    world.moonLight,
  ]);
  initBurstParticlePool(combatScene);
  const player = createPlayer(combatScene);
  player.setSkin(saveData.equippedSkin);
  player.setCloak(saveData.equippedCloak);
  player.setCustomCosmetics(saveData.equippedCosmetics);

  selectedWeapon = saveData.equippedWeapon;
  const equippedWeaponLevel = saveData.weaponLevels[selectedWeapon] || 0;
  const equippedRefineTier = saveData.weaponRefinements?.[selectedWeapon] || 0;
  player.setWeapon(selectedWeapon, equippedWeaponLevel);
  player.applyUpgrades(
    saveManager.getMaxHp(saveData),
    saveManager.getWeaponDamageMultiplier(saveData, selectedWeapon),
    equippedWeaponLevel
  );
  const activeResonance = resolveActiveResonance(
    saveData.equippedCosmetics,
    saveData.unlockedCosmetics,
    saveData.resonanceLock
  );
  player.setFashionResonance(activeResonance, equippedRefineTier);
  player.setSpiritLoadout(saveData.equippedSpiritCosmetic, saveData.equippedSpiritSkill);
  setWeaponType(selectedWeapon);
  const eclipseFamiliar = createEclipseFamiliar(combatScene, saveData.equippedFamiliar);

  const levelConfig = BATTLEFIELD_LEVEL_CONFIGS[effectiveMapId];
  const outpostSystem = createOutpostSystem(levelConfig, { initialCapturedAll: isBossRush });
  world.syncOutpostVisuals?.(outpostSystem.getOutposts(), outpostSystem.isZoneUnlocked);

  const pathSpawnPoints: ReadonlyArray<[number, number]> = isSkyRuins
    ? STAGE3_ABYSSAL_THRONE_EXPANSION.pathSpawnPoints
    : isMoonlightStage1
      ? [
          [-3.8, 56.0],
          [3.8, 56.0],
          [0.0, 14.0],
          [27.0, 12.0],
          [38.0, 14.0],
          [0.0, -35.0],
        ]
      : STAGE2_CRIMSON_MIRE_EXPANSION.pathSpawnPoints;
  const stage1CliffPlacements: ReadonlyArray<{
    x: number;
    z: number;
    archetype: EnemyArchetype;
    isElite?: boolean;
  }> = [
    { x: -4.5, z: 43.0, archetype: 'dasher' },
    { x: -24.0, z: 12.0, archetype: 'ranged' },
    { x: 22.0, z: 12.0, archetype: 'melee' },
    { x: 24.0, z: -4.5, archetype: 'ranged' },
    { x: 0.0, z: -18.0, archetype: 'dasher' },
    { x: -4.2, z: -26.0, archetype: 'shielded' },
  ];
  const enemyManager = isBossRush
    ? null
    : createEnemyManager(combatScene, enemyMapConfig, {
        camera: combatCamera,
        obstacles: world.getObstacles(),
        spawnPoints: pathSpawnPoints,
        cliffPlacements: isSkyRuins
          ? STAGE3_ABYSSAL_THRONE_EXPANSION.cliffPlacements
          : isMoonlightStage1
            ? stage1CliffPlacements
            : STAGE2_CRIMSON_MIRE_EXPANSION.cliffPlacements,
        getGroundHeight: (x, z) => world.getGroundHeight(x, z),
        resolveWorldCollision: (pos, r) => world.resolveCollisions(pos, r),
        isWalkablePoint: world.isWalkablePoint,
        shouldSuppressRespawn: (anchorX, anchorZ, tag) => {
          for (let i = 0; i < levelConfig.reinforcementZones.length; i++) {
            const zone = levelConfig.reinforcementZones[i];
            if (!outpostSystem.isSpawnSuppressed(zone.id)) continue;
            if (tag && zone.spawnTags?.includes(tag)) return true;
            const dx = anchorX - zone.center.x;
            const dz = anchorZ - zone.center.z;
            if (dx * dx + dz * dz <= zone.radius * zone.radius) return true;
          }
          return false;
        },
      });

  const wave1Spec = isBossRush ? bossRushManager.startTrial() : null;
  if (!isBossRush) {
    bossRushManager.reset();
  }

  const wave1Tempered = wave1Spec
    ? resolveTemperedStageStats(
        wave1Spec.hpMultiplier,
        wave1Spec.damageMultiplier,
        1.0,
        temperedActive
      )
    : null;

  const prewarmedBoss = isBossRush
    ? null
    : createBoss(combatScene, mapConfig.bossType, {
        spawnPosition: mapConfig.bossSpawnPosition,
        obstacles: world.getObstacles(),
        getGroundHeight: (x, z) => world.getGroundHeight(x, z),
        resolveWorldCollision: (pos, r) => world.resolveCollisions(pos, r),
        initiallyActive: true,
        hpMultiplier: temperedStageStats.bossHpMult,
        damageMultiplier: temperedStageStats.bossDamageMult,
        attackCooldownMult: temperedStageStats.bossAttackCooldownMult,
        rareDropBoost: temperedStageStats.rareDropBoost,
        titleOverride: temperedActive ? `🩸 歷戰・${MAP_CONFIGS[effectiveMapId].name}首領` : undefined,
      });
  const boss: BossController | null =
    wave1Spec && wave1Tempered
      ? createBoss(combatScene, wave1Spec.bossType, {
          spawnPosition: { x: 0, y: 9, z: -61 },
          obstacles: world.getObstacles(),
          getGroundHeight: (x, z) => world.getGroundHeight(x, z),
          resolveWorldCollision: (pos, r) => world.resolveCollisions(pos, r),
          initiallyActive: true,
          hpMultiplier: wave1Tempered.bossHpMult,
          damageMultiplier: wave1Tempered.bossDamageMult,
          attackCooldownMult: wave1Tempered.bossAttackCooldownMult,
          rareDropBoost: wave1Tempered.rareDropBoost,
          titleOverride: temperedActive ? `🩸 ${wave1Spec.title}` : wave1Spec.title,
          isBossRushWave: true,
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
  const baseBgColor =
    combatScene.background instanceof THREE.Color
      ? combatScene.background.clone()
      : new THREE.Color(mapConfig.fogColor);
  const fogExp = combatScene.fog instanceof THREE.FogExp2 ? combatScene.fog : null;
  const baseFogColor = fogExp ? fogExp.color.clone() : baseBgColor.clone();
  const baseFogDensity = fogExp ? fogExp.density : mapConfig.fogDensity;
  const baseMoonColor = world.moonLight.color.clone();
  const baseMoonIntensity = world.moonLight.intensity;

  combatSession = {
    scene: combatScene,
    camera: combatCamera,
    world,
    player,
    enemyManager,
    boss,
    prewarmedBoss,
    activeBossType: wave1Spec ? wave1Spec.bossType : null,
    eclipseFamiliar,
    temperedActive,
    lockReticle,
    outpostGuards,
    levelConfig,
    outpostSystem,
    baseBgColor,
    baseFogColor,
    baseFogDensity,
    baseMoonColor,
    baseMoonIntensity,
    eclipseBlend: 0,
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
  combatState.partBreakSlowTimer = 0;
  combatState.comboCount = 0;
  combatState.maxCombo = 0;
  combatState.comboTimer = 0;
  combatState.stageCleared = false;
  combatState.defeatedBossType = null;
  combatState.newlyUnlockedCosmetics = [];
  combatState.sessionMaterials = createEmptyHuntingMaterials();
  combatState.temperedActive = temperedActive;
  combatState.bestiaryEncounters = {};
  combatState.activeResonanceLabel =
    activeResonance.activeTier > 0
      ? `${activeResonance.activeSetName}（${activeResonance.activeTier}件共鳴）`
      : '';
  combatState.bossVictoryDelayTimer = -1;
  combatState.bossRushTransitionTimer = -1;
  combatState.bossRushChoiceOpen = false;
  combatState.cutinActive = false;
  combatState.bossIntroActive = false;
  combatState.bossWeakPointActive = false;
  ultimateCutin.forceClose();
  bossIntroCutin.forceClose();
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
    combatState.bossSeverRatio = 0;
    combatState.bossShatterRatio = 0;
    combatState.bossShatterVulnerable = false;
    combatState.bossName = initialBossState.name;
    combatState.bossSpawned = true;
  } else {
    combatState.bossHp = 0;
    combatState.bossMaxHp = 650;
    combatState.bossPoise = 210;
    combatState.bossMaxPoise = 210;
    combatState.bossStaggered = false;
    combatState.bossShielded = false;
    combatState.bossSeverRatio = 0;
    combatState.bossShatterRatio = 0;
    combatState.bossShatterVulnerable = false;
    combatState.bossName = '';
    combatState.bossSpawned = false;
  }

  lastSafePlayerPos.set(0, isBossRush ? 9 : 0, isBossRush ? -42 : 70);
  altarHintShown = false;
  bossCrystalResonanceActive = false;
  syncPlayerHud();
  syncBossAndStageHud(combatSession);
  battleHud.setEclipseActive(false);
  battleHud.setBulletTimeActive(false);
  if (isBossRush) {
    const snap = bossRushManager.getSnapshot();
    battleHud.updateBossRushHud({ waveSpec: snap.currentWaveSpec, elapsedSec: snap.elapsedSec });
  }
  battleHud.syncUltimate(combatState.ultimateCooldownTimer, ULTIMATE_COOLDOWN_SEC);

  initCombatPopups();

  cameraState.yaw = 0;
  cameraState.pitch = 0.42;
  cameraState.zoomBoost = 0;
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
    battleHud.showFloatingMessage(
      temperedActive
        ? `🩸 歷戰血月 WAVE 1/3 · ${wave1Spec.title}降臨！`
        : `⚔️ WAVE 1/3 · ${wave1Spec.title}降臨神殿競技場！`,
      3200
    );
    triggerBossEntranceCutin(wave1Spec.bossType, {
      titleOverride: temperedActive ? `🩸 ${wave1Spec.title}` : wave1Spec.title,
      waveLabel: 'WAVE 1/3',
    });
  } else if (temperedActive) {
    battleHud.showFloatingMessage('🩸 歷戰・血月開啟：巨獸攻勢強化 · 稀有素材爆率與碎片 +40%！', 3000);
  }
}

const _moveInput = { x: 0, y: 0 };
const _targetPositions: THREE.Vector3[] = [];
const _minimapBossPos = { x: 0, z: 0, alive: false };
const _outpostGuardCounts: Record<string, number> = {};
const _clearedOutpostIds: string[] = [];
const _chainPointPool: THREE.Vector3[] = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
];
const _chainPoints: THREE.Vector3[] = [];
const _chainOrigin = new THREE.Vector3();
const _chainForward = new THREE.Vector3(0, 0, -1);
const _chainTargetRefs: Array<{ x: number; y: number; z: number; distSq: number }> = [
  { x: 0, y: 0, z: 0, distSq: 0 },
  { x: 0, y: 0, z: 0, distSq: 0 },
  { x: 0, y: 0, z: 0, distSq: 0 },
];
const _chainHitboxPool: SwordHitbox[] = [0, 1, 2].map(() => ({
  active: false,
  comboStep: 1,
  attackId: 0,
  damage: 0,
  origin: _chainOrigin,
  forward: _chainForward,
  bladeBase: new THREE.Vector3(),
  bladeTip: new THREE.Vector3(),
  reach: 1.05,
  radius: 1.05,
  isRadial: true,
  poiseDamage: 8,
}));
const _mergedHitboxes: SwordHitbox[] = [];
let _chainAttackSeq = 800000;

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
  cameraState.zoomBoost = THREE.MathUtils.damp(cameraState.zoomBoost, 0, 7.5, dt);

  const effectiveDistance = Math.max(3.6, cameraState.distance + cameraState.zoomBoost);
  const horizDist = Math.cos(cameraState.pitch) * effectiveDistance;
  const vertDist = Math.sin(cameraState.pitch) * effectiveDistance;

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
      combatState.cutinActive = false;
      combatState.bossIntroActive = false;
      ultimateCutin.forceClose();
      bossIntroCutin.forceClose();
      combatState.bulletTimeTimer = 0;
      combatState.hitstopTimer = 0;
      combatState.partBreakSlowTimer = 0;
      cameraState.zoomBoost = 0;
      battleHud.setBulletTimeActive(false);
      battleHud.setEclipseActive(false);
      applyEclipseAtmosphere(session, 0);
      battleHud.syncCombo({ visible: false, count: 0 });
      updateParticles(rawDt);
      updateCombatPopups(rawDt, session.camera);
      updateCamera(rawDt, session);
    } else if (combatState.bossIntroActive) {
      combatState.partBreakSlowTimer = 0;
      bossIntroCutin.update(rawDt);
    } else if (combatState.cutinActive) {
      combatState.partBreakSlowTimer = 0;
      ultimateCutin.update(rawDt);
    } else {
      if (combatMode === 'boss_rush') {
        bossRushManager.tick(rawDt);
      }

      let hitstopScale = 1.0;
      if (combatState.hitstopTimer > 0) {
        combatState.hitstopTimer = Math.max(0, combatState.hitstopTimer - rawDt);
        hitstopScale = 0.02;
      }
      if (combatState.bulletTimeTimer > 0) {
        combatState.bulletTimeTimer = Math.max(0, combatState.bulletTimeTimer - rawDt);
        if (combatState.bulletTimeTimer <= 0) {
          battleHud.setBulletTimeActive(false);
        }
      }
      let partBreakScale = 1.0;
      if (combatState.partBreakSlowTimer > 0) {
        combatState.partBreakSlowTimer = Math.max(0, combatState.partBreakSlowTimer - rawDt);
        partBreakScale = 0.24;
      }
      const worldDt =
        (combatState.bulletTimeTimer > 0 ? rawDt * 0.22 : rawDt) *
        hitstopScale *
        partBreakScale;

      if (combatState.comboTimer > 0) {
        combatState.comboTimer = Math.max(0, combatState.comboTimer - rawDt);
        if (combatState.comboTimer <= 0 && combatState.comboCount > 0) {
          combatState.comboCount = 0;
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
        session.lockReticle.group.position.set(lockedPos.x, lockGroundY + 0.11, lockedPos.z);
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
      const eclipseState = session.player.getEclipseState();
      const ultBeatShake = session.player.consumeUltBeatShake();
      if (ultBeatShake > 0) {
        triggerCameraShake(0.28, ultBeatShake);
      }
      const ultBeatHitstop = session.player.consumeUltBeatHitstop();
      if (ultBeatHitstop > 0) {
        combatState.hitstopTimer = Math.max(combatState.hitstopTimer, ultBeatHitstop);
      }
      const targetEclipseBlend = eclipseState.active ? 1 : 0;
      const blendRate = eclipseState.active ? 14 : 6.5;
      const nextBlend =
        session.eclipseBlend +
        (targetEclipseBlend - session.eclipseBlend) * (1 - Math.exp(-blendRate * rawDt));
      if (eclipseState.active || session.eclipseBlend > 0.002) {
        applyEclipseAtmosphere(session, nextBlend);
      }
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
        battleHud.showFloatingMessage('💨 墜入星海裂隙，月風將你送回石台！', 1800);
      }

      const spiritParams = session.player.getSpiritSkillParams();
      const awakeningBonuses = session.player.getWeaponAwakeningBonuses();
      const familiarRes = session.eclipseFamiliar
        ? session.eclipseFamiliar.update(rawDt, {
            playerX: pPos.x,
            playerY: pPos.y,
            playerZ: pPos.z,
            facingYaw: session.player.mesh.rotation.y,
            bossWeakPointActive: Boolean(session.boss && combatState.bossWeakPointActive),
          })
        : {
            orbMagnetBonusRadius: 0,
            ultCooldownTrickleRate: 0,
            ultHitBonusPerHit: 0,
            weakPointAlertTriggered: false,
          };
      if (familiarRes.weakPointAlertTriggered) {
        soundManager.playLanternChime();
        battleHud.showFloatingMessage('⚠️ 使魔警示：首領蓄力破綻！施展重擊／躍斬可打斷！', 1800);
      }
      const combinedMagnetRadius = spiritParams.shardMagnetRadius + familiarRes.orbMagnetBonusRadius;

      const hitboxes = session.player.getActiveHitboxes();
      const meleeHitbox = session.player.getSwordHitbox();
      const worldCombat = session.world.updateCombatInteractions(
        worldDt,
        elapsed,
        pPos,
        hitboxes,
        session.player.isInvulnerable(),
        combinedMagnetRadius,
        spiritParams.crystalDamageMult
      );
      if (worldCombat.grantedSkyResonanceBuff) {
        session.player.setSkyResonanceBuff(14.0);
      }
      const totalMoonlightResonance =
        worldCombat.inMoonlightResonance || bossCrystalResonanceActive;
      session.player.setMoonlightResonance(totalMoonlightResonance);

      if ((worldCombat.activatedBridgeCount ?? 0) > 0) {
        combatState.hitstopTimer = Math.max(combatState.hitstopTimer, 0.045);
        triggerCameraShake(0.24, 0.28);
        const bridgeTitle = worldCombat.activatedBridgeNames?.[0] ?? '月光光之橋';
        battleHud.showFloatingMessage(`🌉 晶塔共鳴！${bridgeTitle}成形 · 暴擊與無雙充能提升`, 2800);
      } else if (worldCombat.hitDormantPylonWithoutResonance) {
        battleHud.showFloatingMessage('✨ 請先踩入身旁的「地面月光共鳴陣」，再揮斬引動晶塔！', 2100);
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
          battleHud.flashDamageVignette();
          spawnBurst(pPos.x, pPos.y + 0.85, pPos.z, 0xf97316, 14, 5.2, 0.36);
          syncPlayerHud();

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
      }

      const fashionBonuses = session.player.getFashionResonance();
      if (combatState.ultimateCooldownTimer > 0) {
        const hasSkyBuff = session.player.getSkyBuffRemaining() > 0;
        const ultCdRate =
          ((worldCombat.inMoonlightResonance ? 2.0 : 1.0) +
            (hasSkyBuff ? 1.2 : 0) +
            familiarRes.ultCooldownTrickleRate) *
          fashionBonuses.ultChargeMult;
        combatState.ultimateCooldownTimer = Math.max(
          0,
          combatState.ultimateCooldownTimer - rawDt * ultCdRate
        );
      }

      let frameHits = 0;
      let frameKills = 0;

      // 【幻光・賽博月兔】4 件套：每第 4 下普攻連鎖閃電（零配置緩衝池）
      let chainHitboxCount = 0;
      const chainTrigger = session.player.consumeChainLightningTrigger();
      if (chainTrigger) {
        let foundTargets = 0;
        const maxChainRangeSq = 14 * 14;
        const considerTarget = (tx: number, ty: number, tz: number) => {
          const dx = tx - pPos.x;
          const dz = tz - pPos.z;
          const distSq = dx * dx + dz * dz;
          if (distSq > maxChainRangeSq) return;
          if (foundTargets < 3) {
            const slot = _chainTargetRefs[foundTargets++];
            slot.x = tx;
            slot.y = ty;
            slot.z = tz;
            slot.distSq = distSq;
          } else {
            let worstIdx = 0;
            if (_chainTargetRefs[1].distSq > _chainTargetRefs[worstIdx].distSq) worstIdx = 1;
            if (_chainTargetRefs[2].distSq > _chainTargetRefs[worstIdx].distSq) worstIdx = 2;
            if (distSq < _chainTargetRefs[worstIdx].distSq) {
              const slot = _chainTargetRefs[worstIdx];
              slot.x = tx;
              slot.y = ty;
              slot.z = tz;
              slot.distSq = distSq;
            }
          }
        };

        const emEnemies = session.enemyManager?.getEnemies();
        if (emEnemies) {
          for (let i = 0; i < emEnemies.length; i++) {
            const en = emEnemies[i];
            if (!en.alive || en.dying) continue;
            considerTarget(en.root.position.x, en.root.position.y + 0.9, en.root.position.z);
          }
        }
        if (session.boss) {
          const bs = session.boss.getState();
          if (bs.alive && !bs.dying && bs.hp > 0) {
            considerTarget(
              session.boss.root.position.x,
              session.boss.root.position.y + 1.35,
              session.boss.root.position.z
            );
          }
        }

        if (foundTargets > 0) {
          if (foundTargets > 1) {
            for (let i = 0; i < foundTargets - 1; i++) {
              for (let j = i + 1; j < foundTargets; j++) {
                if (_chainTargetRefs[j].distSq < _chainTargetRefs[i].distSq) {
                  const tmpX = _chainTargetRefs[i].x;
                  const tmpY = _chainTargetRefs[i].y;
                  const tmpZ = _chainTargetRefs[i].z;
                  const tmpD = _chainTargetRefs[i].distSq;
                  _chainTargetRefs[i].x = _chainTargetRefs[j].x;
                  _chainTargetRefs[i].y = _chainTargetRefs[j].y;
                  _chainTargetRefs[i].z = _chainTargetRefs[j].z;
                  _chainTargetRefs[i].distSq = _chainTargetRefs[j].distSq;
                  _chainTargetRefs[j].x = tmpX;
                  _chainTargetRefs[j].y = tmpY;
                  _chainTargetRefs[j].z = tmpZ;
                  _chainTargetRefs[j].distSq = tmpD;
                }
              }
            }
          }
          _chainPoints.length = 0;
          _chainPointPool[0].set(pPos.x, pPos.y + 1.0, pPos.z);
          _chainPoints.push(_chainPointPool[0]);
          _chainOrigin.copy(pPos);
          const staggerMult =
            fashionBonuses.staggerOrBackstabDamageMult > 1
              ? fashionBonuses.staggerOrBackstabDamageMult
              : undefined;
          for (let i = 0; i < foundTargets; i++) {
            const target = _chainTargetRefs[i];
            _chainPointPool[i + 1].set(target.x, target.y, target.z);
            _chainPoints.push(_chainPointPool[i + 1]);
            const hb = _chainHitboxPool[i];
            hb.active = true;
            hb.attackId = ++_chainAttackSeq;
            hb.damage = chainTrigger.damage;
            hb.bladeBase.set(target.x, target.y, target.z);
            hb.bladeTip.set(target.x, target.y, target.z);
            hb.staggerOrBackstabMult = staggerMult;
            chainHitboxCount += 1;
          }
          session.player.spawnChainLightning(_chainPoints, 0x22d3ee);
          soundManager.playKatanaDraw();
        }
      }

      let activeHitboxes: readonly SwordHitbox[] = hitboxes;
      if (worldCombat.crystalExplosionHitboxes.length > 0 || chainHitboxCount > 0) {
        _mergedHitboxes.length = 0;
        for (let i = 0; i < hitboxes.length; i++) {
          _mergedHitboxes.push(hitboxes[i]);
        }
        for (let i = 0; i < worldCombat.crystalExplosionHitboxes.length; i++) {
          _mergedHitboxes.push(worldCombat.crystalExplosionHitboxes[i]);
        }
        for (let i = 0; i < chainHitboxCount; i++) {
          _mergedHitboxes.push(_chainHitboxPool[i]);
        }
        activeHitboxes = _mergedHitboxes;
      }
      if (session.enemyManager) {
        const combatResult = session.enemyManager.update(
          worldDt,
          pPos,
          activeHitboxes,
          session.camera,
          session.player.isInvulnerable(),
          comboShardMult,
          combinedMagnetRadius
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
          battleHud.showFloatingMessage(
            hasStaggeredBlademaster
              ? '💥 破防！月影劍衛陷入硬直'
              : '💥 破防！黑蝕守衛陷入硬直',
            1500
          );
        }

        if (combatResult.killedCount > 0) {
          frameKills += combatResult.killedCount;
          combatState.sessionKills += combatResult.killedCount;
        }

        if (combatResult.eliteKilledCount > 0) {
          const addedPotions = session.player.refillPotion(combatResult.eliteKilledCount);
          const refreshedHealth = session.player.getHealthState();
          combatState.potions = refreshedHealth.potions;
          spawnBurst(pPos.x, pPos.y + 1.0, pPos.z, 0xfacc15, 16, 4.6, 0.45);
          battleHud.showFloatingMessage(
            addedPotions > 0
              ? '👑 擊敗強敵！大量碎片掉落 · 藥水 +1'
              : '👑 擊敗強敵！大量微光碎片掉落',
            2200
          );
        }

        // 共用據點壓制系統（守衛生成 ＋ 站圈／擊殺加速進度 ＋ 戰線／增援／路徑解鎖與回血／覺醒回饋）
        const outposts = session.world.getOutposts();
        _clearedOutpostIds.length = 0;
        for (let i = 0; i < outposts.length; i++) {
          const outpost = outposts[i];
          const tracker = session.outpostGuards.get(outpost.id);
          if (!tracker) {
            _outpostGuardCounts[outpost.id] = 0;
            continue;
          }

          if (outpost.captured) {
            _outpostGuardCounts[outpost.id] = 0;
            continue;
          }

          const opCfg = session.levelConfig.outposts.find((c) => c.id === outpost.id);
          const triggerRadius = opCfg?.triggerRadius ?? 15;

          if (!tracker.triggered) {
            const distToOutpost = Math.hypot(
              pPos.x - outpost.position.x,
              pPos.z - outpost.position.z
            );
            if (distToOutpost <= triggerRadius) {
              tracker.triggered = true;
              const guardCount =
                opCfg?.guardWave?.guardCount ??
                (selectedMapId === 'abyssal_throne' ? 4 : 3);
              const spawnRadius = opCfg?.guardWave?.spawnRadius ?? 8.0;
              const eliteArchetype =
                opCfg?.guardWave?.eliteArchetype ??
                (selectedMapId === 'abyssal_throne' ? 'blademaster' : 'slammer');
              tracker.guards = session.enemyManager.spawnWave(
                outpost.position.x,
                outpost.position.z,
                guardCount,
                {
                  radius: spawnRadius,
                  tag: outpost.id,
                  noRespawn: true,
                  eliteArchetype,
                }
              );
              battleHud.showFloatingMessage(`⚔️ 突入${outpost.name}！清光守衛以壓制據點`, 2400);
            }
          }

          let aliveGuards = 0;
          for (let g = 0; g < tracker.guards.length; g++) {
            const guard = tracker.guards[g];
            if (guard.alive || guard.dying || guard.hp > 0) {
              aliveGuards += 1;
            }
          }
          _outpostGuardCounts[outpost.id] = aliveGuards;

          if (tracker.triggered && !tracker.completed && tracker.guards.length > 0 && aliveGuards === 0) {
            _clearedOutpostIds.push(outpost.id);
          }
        }

        const outpostResult = session.outpostSystem.update({
          dt: worldDt,
          playerPos: pPos,
          killsCount: combatResult.killedCount,
          activeGuardCounts: _outpostGuardCounts,
          clearedOutpostIds: _clearedOutpostIds,
        });

        for (let i = 0; i < outpostResult.capturedEvents.length; i++) {
          const evt = outpostResult.capturedEvents[i];
          const tracker = session.outpostGuards.get(evt.outpostId);
          if (tracker) tracker.completed = true;
          session.world.setOutpostCaptured(evt.outpostId, true);

          for (let s = 0; s < evt.suppressSpawnIds.length; s++) {
            const zoneId = evt.suppressSpawnIds[s];
            const zone = session.levelConfig.reinforcementZones.find((z) => z.id === zoneId);
            if (!zone) continue;
            const rSq = zone.radius * zone.radius;
            for (let e = 0; e < activeEnemies.length; e++) {
              const en = activeEnemies[e];
              const matchTag = Boolean(en.tag && zone.spawnTags?.includes(en.tag));
              const dx = en.patrolAnchorX - zone.center.x;
              const dz = en.patrolAnchorZ - zone.center.z;
              if (matchTag || dx * dx + dz * dz <= rSq) {
                en.noRespawn = true;
              }
            }
          }

          const actualHeal =
            evt.healAmount > 0
              ? Math.max(evt.healAmount, Math.round(combatState.maxHp * 0.22))
              : 0;
          if (actualHeal > 0) {
            session.player.heal(actualHeal);
            combatState.playerHp = session.player.getHealthState().hp;
          }
          if (evt.awakeningGain > 0 && combatState.ultimateCooldownTimer > 0) {
            combatState.ultimateCooldownTimer = Math.max(
              0,
              combatState.ultimateCooldownTimer - evt.awakeningGain
            );
          }

          spawnBurst(pPos.x, pPos.y + 0.95, pPos.z, 0x34d399, 18, 4.4, 0.46);
          const hasUnlockOrSuppress =
            evt.unlockedZoneIds.length > 0 || evt.suppressSpawnIds.length > 0;
          battleHud.showFloatingMessage(
            hasUnlockOrSuppress
              ? `🚩 ${evt.outpostName}壓制！切斷增援·通路解鎖·HP+${actualHeal}·覺醒充能`
              : `🚩 ${evt.outpostName}壓制成功！HP +${actualHeal} · 覺醒充能`,
            2800
          );
        }

        session.world.syncOutpostVisuals?.(
          session.outpostSystem.getOutposts(),
          session.outpostSystem.isZoneUnlocked
        );

        if (
          !altarHintShown &&
          !combatState.bossSpawned &&
          !session.outpostSystem.areAllOutpostsCaptured() &&
          ((selectedMapId === 'abyssal_throne' && pPos.z <= -36) ||
            (selectedMapId !== 'abyssal_throne' && pPos.z <= -44))
        ) {
          altarHintShown = true;
          const totalOutposts = session.outpostSystem.getOutposts().length;
          battleHud.showFloatingMessage(
            selectedMapId === 'abyssal_throne'
              ? `⚠️ 須先完成全 ${totalOutposts} 座據點壓制，方能解除月蝕終焉聖壇封印！`
              : `⚠️ 須先完成全 ${totalOutposts} 座據點壓制，方能解除第三層神殿封印！`,
            2600
          );
        }

        // 所有階梯據點皆壓制完成並解鎖聖壇封印後，於北側聖壇召喚關卡首領
        if (
          session.outpostSystem.isZoneUnlocked('sanctum_boss_gate') &&
          !combatState.bossSpawned
        ) {
          combatState.bossSpawned = true;
          const mapBossCfg = MAP_CONFIGS[selectedMapId];
          session.activeBossType = mapBossCfg.bossType;
          if (session.prewarmedBoss) {
            session.boss = session.prewarmedBoss;
            session.prewarmedBoss = null;
            session.boss.setObstacles(session.world.getObstacles());
            session.boss.setActive(true);
          } else {
            const stageTempered = resolveTemperedStageStats(
              mapBossCfg.bossHpMultiplier ?? 1.0,
              mapBossCfg.bossDamageMultiplier ?? 1.0,
              mapBossCfg.enemyHpMultiplier ?? 1.0,
              session.temperedActive
            );
            session.boss = createBoss(session.scene, mapBossCfg.bossType, {
              spawnPosition: mapBossCfg.bossSpawnPosition,
              obstacles: session.world.getObstacles(),
              getGroundHeight: (x, z) => session.world.getGroundHeight(x, z),
              resolveWorldCollision: (pos, r) => session.world.resolveCollisions(pos, r),
              hpMultiplier: stageTempered.bossHpMult,
              damageMultiplier: stageTempered.bossDamageMult,
              attackCooldownMult: stageTempered.bossAttackCooldownMult,
              rareDropBoost: stageTempered.rareDropBoost,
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

          const totalOutposts = session.outpostSystem.getOutposts().length;
          battleHud.showFloatingMessage(
            selectedMapId === 'abyssal_throne'
              ? `⚠️ 全 ${totalOutposts} 座據點壓制！${spawnedState.name}降臨月蝕終焉聖壇`
              : `⚠️ 全 ${totalOutposts} 座據點壓制！${spawnedState.name}降臨第三層神殿`,
            3400
          );
          triggerBossEntranceCutin(mapBossCfg.bossType, {
            titleOverride: spawnedState.name,
          });
        }

        if (combatResult.collectedShards > 0) {
          combatState.sessionShards += combatResult.collectedShards;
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
            battleHud.flashDamageVignette();

            if (health.isDead) {
              syncPlayerHud();
              if (combatMode === 'boss_rush') {
                settleBossRushBattle(bossRushManager.failTrial());
              } else {
                settleBattle('defeat');
              }
            }
          }
        }
      }

      if (session.boss) {
        const bossRes = session.boss.update(
          worldDt,
          pPos,
          activeHitboxes,
          session.player.isInvulnerable(),
          combinedMagnetRadius,
          {
            weaponId: selectedWeapon,
            partBreakSpeedMult: fashionBonuses.partBreakSpeedMult,
            staggerOrBackstabDamageMult: fashionBonuses.staggerOrBackstabDamageMult,
            partBreakStaggerDamageMult: fashionBonuses.partBreakStaggerDamageMult,
          }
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
        combatState.bossSeverRatio =
          bossRes.severMax > 0 ? bossRes.severGauge / bossRes.severMax : 0;
        combatState.bossShatterRatio =
          bossRes.shatterMax > 0 ? bossRes.shatterGauge / bossRes.shatterMax : 0;
        combatState.bossShatterVulnerable = Boolean(bossRes.shatterVulnerable);
        combatState.bossWeakPointActive = Boolean(bossRes.weakPointActive);
        combatState.bossName = bossRes.name;
        bossCrystalResonanceActive = Boolean(bossRes.inCrystalResonance) && bossRes.hp > 0;

        if (bossRes.alertMessage) {
          battleHud.showFloatingMessage(
            bossRes.alertMessage.text,
            bossRes.alertMessage.duration ?? 2400
          );
        }

        if (bossRes.partBrokenEvent) {
          combatState.partBreakSlowTimer = Math.max(combatState.partBreakSlowTimer, 0.16);
          cameraState.zoomBoost = -1.15;
          recordBestiaryEvent(
            session.activeBossType,
            bossRes.partBrokenEvent.kind === 'sever' ? 'tailSevers' : 'armorShatters'
          );
        } else if (bossRes.chargeInterrupted) {
          combatState.partBreakSlowTimer = Math.max(combatState.partBreakSlowTimer, 0.12);
          cameraState.zoomBoost = -0.85;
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
            battleHud.showFloatingMessage('💥 首領破防！破甲重創時機', 1600);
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
        }

        if (bossRes.collectedMaterials) {
          const dropText = formatMaterialDropsSummary(bossRes.collectedMaterials);
          if (dropText) {
            mergeHuntingMaterialDrops(combatState.sessionMaterials, bossRes.collectedMaterials);
            soundManager.playUnlockSkin();
            battleHud.showFloatingMessage(`💎 獲得素材：${dropText}`, 2200);
          }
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
            battleHud.flashDamageVignette();

            if (health.isDead) {
              syncPlayerHud();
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
          combatState.bossWeakPointActive = false;
          recordBestiaryEvent(session.activeBossType, 'kills');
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

            const postHealth = session.player.getHealthState();
            combatState.playerHp = postHealth.hp;
            combatState.potions = postHealth.potions;
            combatState.sessionShards = snapshot.accumulatedShards + bossRushPickupShards;

            spawnBurst(pPos.x, pPos.y + 1.0, pPos.z, 0x34d399, 20, 5.2, 0.5);
            spawnBurst(pPos.x, pPos.y + 1.2, pPos.z, 0xfacc15, 14, 4.4, 0.45);
            soundManager.playForgeUpgrade();
            battleHud.showFloatingMessage(
              `✨ ${blessing.blessingTitle}：HP +${blessed.healedHp} · 無雙冷卻縮減 50%！`,
              2600
            );
            combatState.bossRushTransitionTimer = 1.35;
          } else {
            combatState.stageCleared = true;
            combatState.defeatedBossType = MAP_CONFIGS[selectedMapId].bossType;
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

            if (snap.phase === 'cycle_clear_choice') {
              combatState.cutinActive = false;
              combatState.bossIntroActive = false;
              ultimateCutin.forceClose();
              bossIntroCutin.forceClose();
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

      if (frameKills > 0 && fashionBonuses.killHealRatio > 0) {
        const healAmt = Math.max(
          1,
          Math.round(combatState.maxHp * fashionBonuses.killHealRatio * frameKills)
        );
        session.player.heal(healAmt);
        spawnBurst(pPos.x, pPos.y + 0.9, pPos.z, 0x34d399, 8, 3.2, 0.36);
      }

      if (frameHits > 0 || frameKills > 0) {
        const ultRefund =
          (Math.min(4, frameHits) *
            (awakeningBonuses.ultChargePerHit + familiarRes.ultHitBonusPerHit) +
            frameKills * awakeningBonuses.ultChargePerKill) *
          fashionBonuses.ultChargeMult;
        if (ultRefund > 0 && combatState.ultimateCooldownTimer > 0) {
          combatState.ultimateCooldownTimer = Math.max(
            0,
            combatState.ultimateCooldownTimer - ultRefund
          );
        }
      }

      if (frameHits > 0) {
        combatState.comboCount += frameHits;
        combatState.maxCombo = Math.max(combatState.maxCombo, combatState.comboCount);
        combatState.comboTimer = 3.5;
      }

      const latestHealth = session.player.getHealthState();
      combatState.playerHp = latestHealth.hp;
      combatState.potions = latestHealth.potions;

      const isPlayingHud =
        combatState.battleResult === 'playing' && !combatState.bossRushChoiceOpen;
      const showBossHud = isPlayingHud && Boolean(session.boss) && combatState.bossHp > 0;
      const showStageStatus = isPlayingHud && combatMode === 'stage' && !showBossHud;
      const worldOutposts = session.world.getOutposts();
      const outpostRuntimeStates = session.outpostSystem.getOutposts();
      let capturedOutposts = 0;
      let targetSummary: ReturnType<typeof getTargetOutpostSummary> = {
        targetOutpostProgress: 0,
        targetOutpostInside: false,
      };
      if (showStageStatus) {
        for (let i = 0; i < outpostRuntimeStates.length; i++) {
          if (outpostRuntimeStates[i].captured) capturedOutposts += 1;
        }
        targetSummary = getTargetOutpostSummary(outpostRuntimeStates);
      }
      const bossRushSnap = combatMode === 'boss_rush' ? bossRushManager.getSnapshot() : null;
      const heavyDerivation = session.player.getHeavyDerivationState();

      battleHud.updateHud({
        isPlaying: isPlayingHud,
        isBossRush: combatMode === 'boss_rush',
        player: {
          hp: combatState.playerHp,
          maxHp: combatState.maxHp,
          potions: combatState.potions,
          kills: combatState.sessionKills,
          shards: combatState.sessionShards,
        },
        boss: {
          visible: showBossHud,
          name: combatState.bossName,
          hp: combatState.bossHp,
          maxHp: combatState.bossMaxHp,
          poise: combatState.bossPoise,
          maxPoise: combatState.bossMaxPoise,
          staggered: combatState.bossStaggered,
          shielded: combatState.bossShielded,
          severRatio: combatState.bossSeverRatio,
          shatterRatio: combatState.bossShatterRatio,
          shatterVulnerable: combatState.bossShatterVulnerable,
        },
        stageStatus: {
          visible: showStageStatus,
          mapId: selectedMapId,
          capturedOutposts,
          totalOutposts: outpostRuntimeStates.length,
          targetOutpostName: targetSummary.targetOutpostName,
          targetOutpostProgress: targetSummary.targetOutpostProgress,
          targetOutpostInside: targetSummary.targetOutpostInside,
        },
        bossRush: bossRushSnap
          ? {
              waveSpec: bossRushSnap.currentWaveSpec,
              elapsedSec: bossRushSnap.elapsedSec,
            }
          : undefined,
        statusBars: {
          dodgeCooldownRatio: session.player.getDodgeCooldownRatio(),
          potionCooldownRatio: session.player.getPotionCooldownRatio(),
          skillCooldownRatio: session.player.getSkillCooldownRatio(),
          isInvulnerable: session.player.isInvulnerable(),
          inMoonlightResonance: totalMoonlightResonance,
          hasSkyBuff: session.player.getSkyBuffRemaining() > 0,
          hasStarShield: session.player.getStarShieldActive(),
          resonanceBadgeText:
            fashionBonuses.activeTier > 0
              ? `✦ ${fashionBonuses.activeSetName} ${fashionBonuses.activeTier}件`
              : '',
          comboLabel: session.player.getCurrentComboLabel(),
          heavyHintTag: heavyDerivation.tag,
          heavyHintPrimed: heavyDerivation.primed,
        },
        ultimateCooldownTimer: combatState.ultimateCooldownTimer,
        ultimateMaxCooldown: ULTIMATE_COOLDOWN_SEC,
        ultimateActive: eclipseState.active,
        combo: {
          visible: isPlayingHud && combatState.comboCount > 0,
          count: combatState.comboCount,
          pop: frameHits > 0,
        },
      });

      if (session.boss) {
        const bState = session.boss.getState();
        _minimapBossPos.x = session.boss.root.position.x;
        _minimapBossPos.z = session.boss.root.position.z;
        _minimapBossPos.alive = bState.alive && !bState.dying && bState.hp > 0;
      } else {
        _minimapBossPos.alive = false;
      }

      updateParticles(rawDt);
      updateCombatPopups(rawDt, session.camera);
      updateCamera(rawDt, session);
      battleHud.renderMinimap({
        elapsed,
        playerX: pPos.x,
        playerZ: pPos.z,
        playerFacingYaw: session.player.mesh.rotation.y,
        outposts: worldOutposts,
        lightBridges: session.world.getLightBridges?.(),
        pylons: session.world.getResonancePylons?.(),
        enemies: session.enemyManager?.getEnemies(),
        boss: _minimapBossPos.alive ? _minimapBossPos : null,
      });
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
  renderer.setPixelRatio(resolveTargetPixelRatio(saveData.graphicsQuality, isSoftwareGl));
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => window.setTimeout(onResize, 120));

enterCampfirePhase();
tick();

requestAnimationFrame(() => {
  loadingOverlay.classList.add('hidden');
});
