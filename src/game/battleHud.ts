import type { BossRushWaveSpec } from './bossRush';
import { formatBossRushTime } from './bossRush';
import { MAP_CONFIGS, type MapId } from './maps';

const MINIMAP_SIZE = 78;
const MINIMAP_HALF = MINIMAP_SIZE * 0.5;
const MINIMAP_SCALE = 34 / 98; // 覆蓋 Z ∈ [-98, +94] 全戰場（含第 1～3 關擴建戰場與多據點）

const toMapX = (wx: number): number => MINIMAP_HALF + wx * MINIMAP_SCALE;
const toMapY = (wz: number): number => MINIMAP_HALF + wz * MINIMAP_SCALE;

export function formatBossRushWaveLabel(spec: BossRushWaveSpec | null): string {
  if (!spec) return 'WAVE 1/3';
  return spec.isEndlessLoop
    ? `無盡第 ${spec.waveNumber} 波`
    : `WAVE ${spec.waveNumber}/3`;
}

export interface PlayerHudState {
  hp: number;
  maxHp: number;
  potions: number;
  kills: number;
  shards: number;
}

export interface BossHudState {
  visible: boolean;
  name: string;
  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  staggered: boolean;
  shielded: boolean;
  severRatio?: number;
  shatterRatio?: number;
  shatterVulnerable?: boolean;
}

export interface StageStatusHudState {
  visible: boolean;
  mapId: MapId;
  capturedOutposts: number;
  totalOutposts: number;
  targetOutpostName?: string;
  targetOutpostProgress?: number;
  targetOutpostInside?: boolean;
}

export interface BossRushHudState {
  waveSpec: BossRushWaveSpec | null;
  elapsedSec: number;
}

export interface StatusBarsHudState {
  dodgeCooldownRatio: number;
  potionCooldownRatio: number;
  skillCooldownRatio: number;
  isInvulnerable: boolean;
  inMoonlightResonance: boolean;
  hasSkyBuff: boolean;
  hasStarShield?: boolean;
  resonanceBadgeText?: string;
  comboLabel: string;
  heavyHintTag?: string;
  heavyHintPrimed?: boolean;
}

export interface ComboHudState {
  visible: boolean;
  count: number;
  pop?: boolean;
}

export interface BattleHudFrameState {
  isPlaying: boolean;
  isBossRush: boolean;
  player: PlayerHudState;
  boss: BossHudState;
  stageStatus: StageStatusHudState;
  bossRush?: BossRushHudState;
  statusBars: StatusBarsHudState;
  ultimateCooldownTimer: number;
  ultimateMaxCooldown: number;
  ultimateActive?: boolean;
  combo: ComboHudState;
}

export interface MinimapOutpostRef {
  readonly position: { readonly x: number; readonly z: number };
  readonly captured: boolean;
  readonly progress?: number;
  readonly playerInside?: boolean;
}

export interface MinimapEnemyRef {
  readonly alive: boolean;
  readonly dying: boolean;
  readonly hp: number;
  readonly root: { readonly position: { readonly x: number; readonly z: number } };
}

export interface MinimapLightBridgeRef {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly activated: boolean;
}

export interface MinimapPylonRef {
  readonly x: number;
  readonly z: number;
  readonly activated: boolean;
}

export interface MinimapRenderState {
  readonly elapsed: number;
  readonly playerX: number;
  readonly playerZ: number;
  readonly playerFacingYaw: number;
  readonly outposts: readonly MinimapOutpostRef[];
  readonly lightBridges?: readonly MinimapLightBridgeRef[];
  readonly pylons?: readonly MinimapPylonRef[];
  readonly enemies?: readonly MinimapEnemyRef[];
  readonly boss?: { readonly x: number; readonly z: number; readonly alive: boolean } | null;
}

export interface BattleHudManager {
  updateHud: (state: BattleHudFrameState) => void;
  updatePlayerStats: (state: PlayerHudState) => void;
  updateBossHud: (state: BossHudState) => void;
  updateStageStatus: (state: StageStatusHudState) => void;
  updateBossRushHud: (state: BossRushHudState) => void;
  syncStatusBars: (state: StatusBarsHudState) => void;
  syncUltimate: (cooldownTimer: number, maxCooldown: number, isUltActive?: boolean) => void;
  syncCombo: (state: ComboHudState) => void;
  syncLockOn: (locked: boolean) => void;
  setWeaponTheme: (themeColorHex: number, label?: string, initialHeavyHint?: string) => void;
  setTrialHudVisible: (visible: boolean) => void;
  setMinimapVisible: (visible: boolean) => void;
  redrawMinimapTerrain: (mapId: MapId) => void;
  renderMinimap: (state: MinimapRenderState) => void;
  showFloatingMessage: (message: string, durationMs?: number) => void;
  hideFloatingMessage: () => void;
  flashDamageVignette: () => void;
  setBulletTimeActive: (active: boolean) => void;
  setEclipseActive: (active: boolean) => void;
  resetForCombat: (mapId: MapId, isBossRush: boolean) => void;
  clearForOverlay: () => void;
  resetForCampfire: () => void;
  dispose: () => void;
}

export function createBattleHud(initialMapId: MapId = 'moonlight_ruins'): BattleHudManager {
  // 一次性快取所有戰鬥 HUD 原生 DOM 參照（避免每幀重複 querySelector）
  const playerHpFill = document.getElementById('player-hp-fill') as HTMLElement;
  const playerHpText = document.getElementById('player-hp-text') as HTMLElement;
  const playerStaminaFill = document.getElementById('player-stamina-fill') as HTMLElement;
  const playerUltFill = document.getElementById('player-ult-fill') as HTMLElement;
  const playerUltText = document.getElementById('player-ult-text') as HTMLElement;
  const killCounterEl = document.getElementById('kill-counter') as HTMLElement;
  const sessionShardCountEl = document.getElementById('session-shard-count') as HTMLElement;
  const stageStatusHudEl = document.getElementById('stage-status-hud') as HTMLElement;
  const stageStatusTextEl = document.getElementById('stage-status-text') as HTMLElement;
  const stageOutpostRowEl = document.getElementById('stage-outpost-row') as HTMLElement | null;
  const stageOutpostNameEl = document.getElementById('stage-outpost-name') as HTMLElement | null;
  const stageOutpostFillEl = document.getElementById('stage-outpost-fill') as HTMLElement | null;
  const stageOutpostPctEl = document.getElementById('stage-outpost-pct') as HTMLElement | null;
  const bossRushWaveTextEl = document.getElementById('boss-rush-wave-text') as HTMLElement;
  const bossRushTimerTextEl = document.getElementById('boss-rush-timer-text') as HTMLElement;
  const btnPotion = document.getElementById('btn-potion') as HTMLElement;
  const potionLabelEl = document.getElementById('potion-label') as HTMLElement;
  const potionCooldownMask = document.getElementById('potion-cooldown-mask') as HTMLElement;
  const dodgeCooldownMask = document.getElementById('dodge-cooldown-mask') as HTMLElement;
  const btnUltimate = document.getElementById('btn-ultimate') as HTMLElement;
  const ultimateLabelEl = document.getElementById('ultimate-label') as HTMLElement;
  const ultimateCooldownMask = document.getElementById('ultimate-cooldown-mask') as HTMLElement;
  const btnLock = document.getElementById('btn-lock') as HTMLElement;
  const lockLabel = document.getElementById('lock-label') as HTMLElement;
  const btnSwitchWeapon = document.getElementById('btn-switch-weapon') as HTMLElement;
  const switchWeaponLabel = document.getElementById('switch-weapon-label') as HTMLElement;
  const heavyComboHintEl = document.getElementById('heavy-combo-hint') as HTMLElement | null;
  const skillCooldownMask = document.getElementById('skill-cooldown-mask') as HTMLElement | null;
  const damageVignette = document.getElementById('damage-vignette') as HTMLElement;
  const bulletTimeVignette = document.getElementById('bullet-time-vignette') as HTMLElement;
  const eclipseUltVignette = document.getElementById('eclipse-ult-vignette') as HTMLElement | null;
  const bossHudEl = document.getElementById('boss-hud') as HTMLElement;
  const bossHudName = document.getElementById('boss-hud-name') as HTMLElement;
  const bossHpFill = document.getElementById('boss-hp-fill') as HTMLElement;
  const bossPoiseFill = document.getElementById('boss-poise-fill') as HTMLElement;
  const bossSeverFill = document.getElementById('boss-sever-fill') as HTMLElement | null;
  const bossShatterFill = document.getElementById('boss-shatter-fill') as HTMLElement | null;
  const bossVulnBadge = document.getElementById('boss-vuln-badge') as HTMLElement | null;
  const bossHpText = document.getElementById('boss-hud-hp-text') as HTMLElement;
  const bossAlertBanner = document.getElementById('boss-alert-banner') as HTMLElement;
  const musouComboBadge = document.getElementById('musou-combo-badge') as HTMLElement;
  const comboHudEl = document.getElementById('combo-counter-hud') as HTMLElement;
  const comboNumEl = document.getElementById('combo-num') as HTMLElement;
  const comboRankEl = document.getElementById('combo-rank') as HTMLElement;
  const buffStarShieldEl = document.getElementById('buff-star-shield') as HTMLElement | null;
  const buffFashionResonanceEl = document.getElementById('buff-fashion-resonance') as HTMLElement | null;
  const buffResonanceEl = document.getElementById('buff-resonance') as HTMLElement;
  const buffSkyResonanceEl = document.getElementById('buff-sky-resonance') as HTMLElement;
  const buffArmorEl = document.getElementById('buff-armor') as HTMLElement;
  const buffComboBonusEl = document.getElementById('buff-combo-bonus') as HTMLElement;

  // 78x78 半透明圓形 2D 雷達小地圖（緊貼左上角狀態條下方與安全區，靜態地形快取於離屏 Canvas）
  const minimapDpr = Math.min(window.devicePixelRatio || 1, 2);
  const minimapCanvas = document.createElement('canvas');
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

  const minimapStaticCanvas = document.createElement('canvas');
  minimapStaticCanvas.width = minimapCanvas.width;
  minimapStaticCanvas.height = minimapCanvas.height;
  const minimapStaticCtx = minimapStaticCanvas.getContext('2d');

  // 計時器與髒檢查快取（避免每幀重複寫入相同樣式/文字造成重排）
  let bossAlertHideTimeout: number | null = null;
  let comboPopTimeout: number | null = null;
  let damageVignetteTimeout: number | null = null;

  let lastComboLabel = '';
  let lastStageVisible = false;
  let lastStageStatusText = '';
  let lastTargetRowVisible = false;
  let lastTargetOutpostName = '';
  let lastTargetOutpostPctStr = '';
  let lastTargetOutpostInside = false;
  let lastBossRushWaveLabel = '';
  let lastBossRushTimerLabel = '';
  let lastStaminaPctStr = '';
  let lastInvulnUi = false;
  let lastResonanceUi = false;
  let lastSkyBuffUi = false;
  let lastStarShieldUi = false;
  let lastFashionResText = '';
  let lastBulletTimeUi = false;
  let lastEclipseUi = false;
  let lastDodgeScaleStr = '';
  let lastPotionScaleStr = '';
  let lastPotionCooling = false;
  let lastSkillReady = true;
  let lastSkillScaleStr = '';
  let lastHeavyHintTag = '';
  let lastHeavyHintPrimed = false;

  let lastPlayerHpPctStr = '';
  let lastPlayerHpText = '';
  let lastKillText = '';
  let lastShardText = '';
  let lastPotionText = '';
  let lastPotionEmpty = false;

  let lastUltReady: boolean | null = null;
  let lastUltActive: boolean | null = null;
  let lastUltBtnText = '';
  let lastUltBarText = '';
  let lastUltMaskScale = '';
  let lastUltFillWidth = '';

  let lastBossVisible = false;
  let lastBossName = '';
  let lastBossHpPctStr = '';
  let lastBossHpText = '';
  let lastBossShielded = false;
  let lastBossPoisePctStr = '';
  let lastBossStaggered = false;
  let lastBossSeverPctStr = '';
  let lastBossShatterPctStr = '';
  let lastBossVuln = false;

  let lastComboVisible = false;
  let lastComboCount = -1;
  let lastLockedUi: boolean | null = null;

  function redrawMinimapTerrain(mapId: MapId): void {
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
      drawCircleArea(0, 66, 17.5); // 第一座浮空島：碎月前庭
      drawRectArea(-18.0, -11.5, 49.5, 57.5); // 南側左跳板
      drawRectArea(11.5, 18.0, 49.5, 57.5); // 南側右跳板
      drawCircleArea(-15.5, 42.0, 4.8); // 左側浮空踏石
      drawCircleArea(15.5, 42.0, 4.8); // 右側浮空踏石
      drawRectArea(-17.5, -11.2, 30.0, 34.0); // 中島南翼左陽台
      drawRectArea(11.2, 17.5, 30.0, 34.0); // 中島南翼右陽台
      drawRectArea(-4.5, 4.5, 44.5, 52.8); // 南側斷橋起跳台
      drawRectArea(-4.5, 4.5, 28.5, 36.5); // 中島南端接橋台
      drawRectArea(-17.5, 17.5, -4.5, 30.5); // 第二座浮空島：雙翼神殿廣場（據點 1）
      drawRectArea(-23.8, -16.2, 7.5, 16.5); // 西翼斜坡
      drawCircleArea(-32.5, 12.0, 14.0); // 西翼碎月高台（據點 2）
      drawRectArea(16.2, 23.8, 7.5, 16.5); // 東翼斜坡
      drawCircleArea(32.5, 12.0, 14.0); // 東翼星環高台（據點 3）
      drawRectArea(-36.5, -14.0, -9.5, -1.5); // 西翼北後方繞背橋
      drawRectArea(14.0, 36.5, -9.5, -1.5); // 東翼北後方繞背橋
      drawRectArea(-35.5, -28.5, -39.5, -9.0); // 西北懸空側翼光橋
      drawRectArea(-35.5, -9.5, -39.5, -31.5); // 終焉前哨西包抄臂
      drawRectArea(28.5, 35.5, -39.5, -9.0); // 東北懸空側翼光橋
      drawRectArea(9.5, 35.5, -39.5, -31.5); // 終焉前哨東包抄臂
      drawRectArea(-4.5, 4.5, -10.0, -2.8); // 北側斷橋起跳台
      drawRectArea(-5.2, 5.2, -26.5, -19.5); // 終焉前哨落地石板
      drawCircleArea(0, -34.0, 12.5); // 第三層前哨島 3A（據點 4）
      drawRectArea(-7.5, 7.5, -47.0, -38.0); // 聖壇神道
      drawCircleArea(0, -64.0, 25.0); // 月蝕終焉聖壇 Boss 島
    } else if (mapId === 'moonlight_ruins') {
      drawCircleArea(0, 70, 20); // 第一層水鏡前庭
      drawRectArea(-7, 7, 32, 54); // 第一段斜坡
      drawRectArea(-16, 16, -6, 33); // 第二層擴展中央廣場（前哨哨站）
      drawRectArea(-24, -14, 4, 20); // 西側石橋
      drawCircleArea(-30, 12, 17); // 西側神社側翼
      drawRectArea(14, 35, 4, 20); // 東側加寬石橋
      drawCircleArea(35, 12, 19.5); // 東翼中繼補給陣地
      drawRectArea(-6.5, 38, -11, 2); // 東北星象捷徑石橋
      drawRectArea(-7, 7, -33, -4.5); // 第二段發光神橋
      drawCircleArea(0, -41, 11.5); // 第三層月蝕祭壇前哨
      drawCircleArea(0, -71, 22.5); // 第三層月神殿本陣
    } else if (mapId === 'crimson_mire') {
      drawCircleArea(0, 70, 20); // 第一層腥紅前庭
      drawRectArea(12, 30, 51, 66); // 第一層東側平台
      drawRectArea(22, 31, 31, 54); // 東南側翼繞背斜坡
      drawRectArea(22, 33, 12, 33); // 東翼側廊（繞入據點 1）
      drawRectArea(-7, 7, 32, 54); // 第一段斜坡
      drawRectArea(-16, 16, -6, 33); // 第二層血門前哨廣場（據點 1）
      drawRectArea(-35, -14, 4, 20); // 西側加寬石橋
      drawRectArea(-40, -14, 23.5, 32.5); // 西南繞背石橋（包抄據點 2）
      drawRectArea(-43, -31, 12, 31.5); // 西翼後方連接道
      drawCircleArea(-35, 12, 19.5); // 西翼朱紅血祠據點（據點 2）
      drawRectArea(14, 24, 4, 20); // 東側石橋
      drawCircleArea(30, 12, 17); // 東翼腐化星象側翼
      drawRectArea(-38, 6.5, -11, 2); // 西北腐沼捷徑石橋
      drawRectArea(-32, -22, -31, -4.2); // 西北側翼繞背斜坡
      drawRectArea(-32, -19, -48.5, -29); // 第三層西北平台
      drawRectArea(-30, -7, -48.5, -38.5); // 第三層祭壇西包抄臂（繞入據點 3）
      drawRectArea(-7, 7, -33, -4.5); // 第二段發光神橋
      drawCircleArea(0, -41, 11.5); // 第三層血蝕斷罪祭壇前哨（據點 3）
      drawCircleArea(0, -71, 24.0); // 第三層猩紅刑場本陣
    } else {
      drawCircleArea(0, 70, 18);
      drawRectArea(-7, 7, 32, 52);
      drawRectArea(-11, 11, -5, 32);
      drawRectArea(-24, 24, 4, 20);
      drawCircleArea(-30, 12, 17);
      drawCircleArea(30, 12, 17);
      drawRectArea(-7, 7, -30, -5);
      drawCircleArea(0, -56, 25);
    }
    sctx.restore();
  }

  function renderMinimap(state: MinimapRenderState): void {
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
    const lightBridges = state.lightBridges;
    if (lightBridges) {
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
    }

    const pylons = state.pylons;
    if (pylons) {
      for (let i = 0; i < pylons.length; i++) {
        const py = pylons[i];
        ctx.beginPath();
        ctx.arc(toMapX(py.x), toMapY(py.z), py.activated ? 2.4 : 2.1, 0, Math.PI * 2);
        ctx.fillStyle = py.activated ? '#fde047' : '#7dd3fc';
        ctx.fill();
      }
    }

    // 繪製據點狀態（未佔領紅點 / 壓制中琥珀金 / 已佔領青藍）
    const outposts = state.outposts;
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 5.0);
    for (let i = 0; i < outposts.length; i++) {
      const op = outposts[i];
      const ox = toMapX(op.position.x);
      const oy = toMapY(op.position.z);
      const isAdvancing = !op.captured && (Boolean(op.playerInside) || (op.progress ?? 0) > 0);
      ctx.beginPath();
      ctx.arc(ox, oy, op.captured ? 5.2 : 5.5 + pulse * 1.8, 0, Math.PI * 2);
      ctx.fillStyle = op.captured
        ? 'rgba(56, 189, 248, 0.28)'
        : isAdvancing
          ? 'rgba(250, 204, 21, 0.34)'
          : 'rgba(239, 68, 68, 0.28)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(ox, oy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = op.captured ? '#38bdf8' : isAdvancing ? '#facc15' : '#ef4444';
      ctx.fill();
      ctx.lineWidth = 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // 繪製場上一般怪物微小光點
    const enemies = state.enemies;
    if (enemies) {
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
    if (state.boss && state.boss.alive) {
      const bx = toMapX(state.boss.x);
      const by = toMapY(state.boss.z);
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

    // 繪製兔子主角座標與面朝方向箭頭
    const px = toMapX(state.playerX);
    const py = toMapY(state.playerZ);
    const fx = Math.sin(state.playerFacingYaw);
    const fz = Math.cos(state.playerFacingYaw);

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

  function showFloatingMessage(message: string, durationMs = 3000): void {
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

  function hideFloatingMessage(): void {
    if (bossAlertHideTimeout !== null) {
      window.clearTimeout(bossAlertHideTimeout);
      bossAlertHideTimeout = null;
    }
    bossAlertBanner.classList.remove('visible');
  }

  function updatePlayerStats(state: PlayerHudState): void {
    const safeMaxHp = Math.max(1, state.maxHp);
    const pct = Math.max(0, Math.min(100, (state.hp / safeMaxHp) * 100));
    const pctStr = `${pct.toFixed(1)}%`;
    if (pctStr !== lastPlayerHpPctStr) {
      lastPlayerHpPctStr = pctStr;
      playerHpFill.style.width = pctStr;
    }

    const hpText = `${Math.ceil(state.hp)}/${state.maxHp}`;
    if (hpText !== lastPlayerHpText) {
      lastPlayerHpText = hpText;
      playerHpText.textContent = hpText;
    }

    const killText = `⚔️ ${state.kills}`;
    if (killText !== lastKillText) {
      lastKillText = killText;
      killCounterEl.textContent = killText;
    }

    const shardText = `+${state.shards}`;
    if (shardText !== lastShardText) {
      lastShardText = shardText;
      sessionShardCountEl.textContent = shardText;
    }

    const potionText = String(state.potions);
    if (potionText !== lastPotionText) {
      lastPotionText = potionText;
      potionLabelEl.textContent = potionText;
    }

    const potionEmpty = state.potions <= 0;
    if (potionEmpty !== lastPotionEmpty) {
      lastPotionEmpty = potionEmpty;
      btnPotion.classList.toggle('empty', potionEmpty);
    }
  }

  function updateBossRushHud(state: BossRushHudState): void {
    const waveText = formatBossRushWaveLabel(state.waveSpec);
    const timerText = formatBossRushTime(state.elapsedSec);
    if (waveText !== lastBossRushWaveLabel) {
      lastBossRushWaveLabel = waveText;
      bossRushWaveTextEl.textContent = waveText;
    }
    if (timerText !== lastBossRushTimerLabel) {
      lastBossRushTimerLabel = timerText;
      bossRushTimerTextEl.textContent = timerText;
    }
  }

  function updateStageStatus(state: StageStatusHudState): void {
    if (state.visible !== lastStageVisible) {
      lastStageVisible = state.visible;
      stageStatusHudEl.classList.toggle('visible', state.visible);
    }
    if (!state.visible) return;

    const mapName = MAP_CONFIGS[state.mapId].name;
    const allCaptured = state.totalOutposts > 0 && state.capturedOutposts >= state.totalOutposts;
    const altarText =
      state.mapId === 'abyssal_throne'
        ? `${mapName} · 全據點壓制 · 前往北側月蝕終焉聖壇決戰`
        : `${mapName} · 據點全數壓制 · 前往第三層神殿喚醒首領`;
    const nextText = allCaptured
      ? altarText
      : `${mapName} · 據點 ${state.capturedOutposts}/${state.totalOutposts}`;
    if (nextText !== lastStageStatusText) {
      lastStageStatusText = nextText;
      stageStatusTextEl.textContent = nextText;
    }

    const showTargetRow = !allCaptured && Boolean(state.targetOutpostName);
    if (showTargetRow !== lastTargetRowVisible) {
      lastTargetRowVisible = showTargetRow;
      stageOutpostRowEl?.classList.toggle('visible', showTargetRow);
    }
    if (!showTargetRow) return;

    const inside = Boolean(state.targetOutpostInside);
    const labelPrefix = inside ? '壓制中：' : '目標：';
    const targetNameText = `${labelPrefix}${state.targetOutpostName ?? ''}`;
    if (targetNameText !== lastTargetOutpostName) {
      lastTargetOutpostName = targetNameText;
      if (stageOutpostNameEl) {
        stageOutpostNameEl.textContent = targetNameText;
      }
    }
    if (inside !== lastTargetOutpostInside) {
      lastTargetOutpostInside = inside;
      stageOutpostNameEl?.classList.toggle('capturing', inside);
      stageOutpostFillEl?.classList.toggle('capturing', inside);
    }

    const pct = Math.max(0, Math.min(100, state.targetOutpostProgress ?? 0));
    const pctRounded = `${Math.round(pct)}%`;
    if (pctRounded !== lastTargetOutpostPctStr) {
      lastTargetOutpostPctStr = pctRounded;
      if (stageOutpostFillEl) {
        stageOutpostFillEl.style.width = `${pct.toFixed(1)}%`;
      }
      if (stageOutpostPctEl) {
        stageOutpostPctEl.textContent = pctRounded;
      }
    }
  }

  function updateBossHud(state: BossHudState): void {
    if (state.visible !== lastBossVisible) {
      lastBossVisible = state.visible;
      bossHudEl.classList.toggle('visible', state.visible);
    }
    if (!state.visible) {
      if (lastBossShielded) {
        lastBossShielded = false;
        bossHpFill.classList.remove('shielded');
      }
      return;
    }

    const nameText = state.shielded ? `${state.name} · 月蝕護盾` : state.name;
    if (nameText !== lastBossName) {
      lastBossName = nameText;
      bossHudName.textContent = nameText;
    }

    const pct = Math.max(0, Math.min(100, (state.hp / Math.max(1, state.maxHp)) * 100));
    const pctStr = `${pct.toFixed(1)}%`;
    if (pctStr !== lastBossHpPctStr) {
      lastBossHpPctStr = pctStr;
      bossHpFill.style.width = pctStr;
    }

    if (state.shielded !== lastBossShielded) {
      lastBossShielded = state.shielded;
      bossHpFill.classList.toggle('shielded', state.shielded);
    }

    const hpText = state.shielded
      ? `免疫護盾 · ${Math.ceil(state.hp)} / ${state.maxHp}`
      : `${Math.ceil(state.hp)} / ${state.maxHp}`;
    if (hpText !== lastBossHpText) {
      lastBossHpText = hpText;
      bossHpText.textContent = hpText;
    }

    const poisePct = state.staggered
      ? 0
      : Math.max(0, Math.min(100, (state.poise / Math.max(1, state.maxPoise)) * 100));
    const poisePctStr = `${poisePct.toFixed(1)}%`;
    if (poisePctStr !== lastBossPoisePctStr) {
      lastBossPoisePctStr = poisePctStr;
      bossPoiseFill.style.width = poisePctStr;
    }

    if (state.staggered !== lastBossStaggered) {
      lastBossStaggered = state.staggered;
      bossPoiseFill.classList.toggle('broken', state.staggered);
    }

    const severPctStr = `${Math.max(0, Math.min(100, (state.severRatio ?? 0) * 100)).toFixed(1)}%`;
    if (bossSeverFill && severPctStr !== lastBossSeverPctStr) {
      lastBossSeverPctStr = severPctStr;
      bossSeverFill.style.width = severPctStr;
    }

    const shatterPctStr = `${Math.max(0, Math.min(100, (state.shatterRatio ?? 0) * 100)).toFixed(1)}%`;
    if (bossShatterFill && shatterPctStr !== lastBossShatterPctStr) {
      lastBossShatterPctStr = shatterPctStr;
      bossShatterFill.style.width = shatterPctStr;
    }

    const vuln = Boolean(state.shatterVulnerable);
    if (bossVulnBadge && vuln !== lastBossVuln) {
      lastBossVuln = vuln;
      bossVulnBadge.classList.toggle('active', vuln);
    }
  }

  function syncUltimate(cooldownTimer: number, maxCooldown: number, isUltActive = false): void {
    const safeMax = Math.max(0.001, maxCooldown);
    const cd = Math.max(0, cooldownTimer);
    const ready = !isUltActive && cd <= 0.001;
    const chargePct = isUltActive ? 100 : ready ? 100 : Math.max(0, Math.min(100, (1 - cd / safeMax) * 100));

    if (ready !== lastUltReady) {
      lastUltReady = ready;
      btnUltimate.classList.toggle('ult-ready', ready);
      playerUltFill.classList.toggle('ready', ready);
      playerUltText.classList.toggle('ready', ready);
    }

    if (isUltActive !== lastUltActive) {
      lastUltActive = isUltActive;
      btnUltimate.classList.toggle('ult-active', isUltActive);
      playerUltFill.classList.toggle('active', isUltActive);
      playerUltText.classList.toggle('active', isUltActive);
    }

    const btnText = isUltActive ? '覺醒' : ready ? '無雙' : `${Math.ceil(cd)}s`;
    if (btnText !== lastUltBtnText) {
      lastUltBtnText = btnText;
      ultimateLabelEl.textContent = btnText;
    }

    const maskScale = isUltActive ? '0.000' : Math.min(1, cd / safeMax).toFixed(3);
    if (maskScale !== lastUltMaskScale) {
      lastUltMaskScale = maskScale;
      ultimateCooldownMask.style.transform = `scaleY(${maskScale})`;
    }

    const fillWidth = `${chargePct.toFixed(1)}%`;
    if (fillWidth !== lastUltFillWidth) {
      lastUltFillWidth = fillWidth;
      playerUltFill.style.width = fillWidth;
    }

    const barText = isUltActive ? '覺醒中' : ready ? 'MAX' : `${Math.ceil(cd)}s`;
    if (barText !== lastUltBarText) {
      lastUltBarText = barText;
      playerUltText.textContent = barText;
    }
  }

  function syncStatusBars(state: StatusBarsHudState): void {
    const staminaPct = Math.max(0, Math.min(100, (1 - state.dodgeCooldownRatio) * 100));
    const staminaStr = `${staminaPct.toFixed(0)}%`;
    if (staminaStr !== lastStaminaPctStr) {
      lastStaminaPctStr = staminaStr;
      playerStaminaFill.style.width = staminaStr;
    }

    if (state.isInvulnerable !== lastInvulnUi) {
      lastInvulnUi = state.isInvulnerable;
      playerStaminaFill.classList.toggle('invuln', state.isInvulnerable);
      buffArmorEl.classList.toggle('active', state.isInvulnerable);
    }

    if (state.inMoonlightResonance !== lastResonanceUi) {
      lastResonanceUi = state.inMoonlightResonance;
      buffResonanceEl.classList.toggle('active', state.inMoonlightResonance);
    }

    if (state.hasSkyBuff !== lastSkyBuffUi) {
      lastSkyBuffUi = state.hasSkyBuff;
      buffSkyResonanceEl.classList.toggle('active', state.hasSkyBuff);
    }

    const starShield = Boolean(state.hasStarShield);
    if (buffStarShieldEl && starShield !== lastStarShieldUi) {
      lastStarShieldUi = starShield;
      buffStarShieldEl.classList.toggle('active', starShield);
    }

    const resText = state.resonanceBadgeText ?? '';
    if (buffFashionResonanceEl && resText !== lastFashionResText) {
      lastFashionResText = resText;
      buffFashionResonanceEl.textContent = resText;
      buffFashionResonanceEl.classList.toggle('active', resText.length > 0);
    }

    const dodgeScale = Math.max(0, Math.min(1, state.dodgeCooldownRatio)).toFixed(3);
    if (dodgeScale !== lastDodgeScaleStr) {
      lastDodgeScaleStr = dodgeScale;
      dodgeCooldownMask.style.transform = `scaleY(${dodgeScale})`;
    }

    const potionCdRatio = Math.max(0, Math.min(1, state.potionCooldownRatio));
    const potionScale = potionCdRatio.toFixed(3);
    if (potionScale !== lastPotionScaleStr) {
      lastPotionScaleStr = potionScale;
      potionCooldownMask.style.transform = `scaleY(${potionScale})`;
    }
    const potionCooling = potionCdRatio > 0.001;
    if (potionCooling !== lastPotionCooling) {
      lastPotionCooling = potionCooling;
      btnPotion.classList.toggle('cooling', potionCooling);
    }

    const skillCdRatio = Math.max(0, Math.min(1, state.skillCooldownRatio));
    const skillReady = skillCdRatio <= 0.001;
    if (skillReady !== lastSkillReady) {
      lastSkillReady = skillReady;
      btnSwitchWeapon.classList.toggle('skill-ready', skillReady);
    }
    if (skillCooldownMask) {
      const skillScale = skillCdRatio.toFixed(3);
      if (skillScale !== lastSkillScaleStr) {
        lastSkillScaleStr = skillScale;
        skillCooldownMask.style.transform = `scaleY(${skillScale})`;
      }
    }

    if (state.comboLabel !== lastComboLabel) {
      lastComboLabel = state.comboLabel;
      musouComboBadge.textContent = state.comboLabel;
      musouComboBadge.classList.toggle('visible', state.comboLabel.length > 0);
    }

    const hintTag = state.heavyHintTag ?? 'C1~C4';
    if (heavyComboHintEl && hintTag !== lastHeavyHintTag) {
      lastHeavyHintTag = hintTag;
      heavyComboHintEl.textContent = hintTag;
    }

    const hintPrimed = Boolean(state.heavyHintPrimed);
    if (hintPrimed !== lastHeavyHintPrimed) {
      lastHeavyHintPrimed = hintPrimed;
      btnSwitchWeapon.classList.toggle('combo-primed', hintPrimed);
    }
  }

  function syncCombo(state: ComboHudState): void {
    const visible = state.visible && state.count > 0;
    if (visible !== lastComboVisible) {
      lastComboVisible = visible;
      comboHudEl.classList.toggle('visible', visible);
    }
    if (!visible) {
      if (lastComboCount !== 0) {
        lastComboCount = 0;
        comboHudEl.classList.remove('tier-graceful', 'tier-frenzy', 'tier-musou', 'combo-pop');
        comboRankEl.classList.remove('visible');
        buffComboBonusEl.classList.remove('active');
      }
      return;
    }

    const count = state.count;
    if (count !== lastComboCount) {
      lastComboCount = count;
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
    }

    if (state.pop) {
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

  function syncLockOn(locked: boolean): void {
    if (locked === lastLockedUi) return;
    lastLockedUi = locked;
    btnLock.classList.toggle('locked', locked);
    lockLabel.textContent = locked ? '鎖定中' : '鎖定';
  }

  function setWeaponTheme(themeColorHex: number, label = '重擊', initialHeavyHint?: string): void {
    const hex = `#${themeColorHex.toString(16).padStart(6, '0')}`;
    switchWeaponLabel.textContent = label;
    btnSwitchWeapon.style.setProperty('--skill-color', hex);
    lastSkillReady = true;
    btnSwitchWeapon.classList.add('skill-ready');
    musouComboBadge.style.borderColor = hex;

    lastHeavyHintPrimed = false;
    btnSwitchWeapon.classList.remove('combo-primed');
    if (initialHeavyHint !== undefined) {
      lastHeavyHintTag = initialHeavyHint;
      if (heavyComboHintEl) {
        heavyComboHintEl.textContent = initialHeavyHint;
      }
    } else {
      lastHeavyHintTag = '';
    }
  }

  function setTrialHudVisible(visible: boolean): void {
    document.body.classList.toggle('mode-boss-rush', visible);
  }

  function setMinimapVisible(visible: boolean): void {
    minimapCanvas.style.display = visible ? 'block' : 'none';
  }

  function flashDamageVignette(): void {
    damageVignette.style.opacity = '1';
    if (damageVignetteTimeout !== null) {
      window.clearTimeout(damageVignetteTimeout);
    }
    damageVignetteTimeout = window.setTimeout(() => {
      damageVignette.style.opacity = '0';
      damageVignetteTimeout = null;
    }, 160);
  }

  function setBulletTimeActive(active: boolean): void {
    if (active === lastBulletTimeUi) return;
    lastBulletTimeUi = active;
    bulletTimeVignette.classList.toggle('active', active);
  }

  function setEclipseActive(active: boolean): void {
    if (active === lastEclipseUi) return;
    lastEclipseUi = active;
    eclipseUltVignette?.classList.toggle('active', active);
  }

  function updateHud(state: BattleHudFrameState): void {
    if (state.isPlaying && state.isBossRush && state.bossRush) {
      updateBossRushHud(state.bossRush);
    }
    updateBossHud(state.boss);
    updateStageStatus(state.stageStatus);
    updatePlayerStats(state.player);
    syncStatusBars(state.statusBars);
    syncUltimate(state.ultimateCooldownTimer, state.ultimateMaxCooldown, Boolean(state.ultimateActive));
    setEclipseActive(Boolean(state.ultimateActive));
    syncCombo(state.combo);
  }

  function resetForCombat(mapId: MapId, isBossRush: boolean): void {
    document.body.classList.remove('phase-campfire');
    document.body.classList.add('phase-combat');
    setTrialHudVisible(isBossRush);
    redrawMinimapTerrain(mapId);
    setMinimapVisible(true);

    lastStageStatusText = '';
    lastTargetRowVisible = false;
    lastTargetOutpostName = '';
    lastTargetOutpostPctStr = '';
    lastTargetOutpostInside = false;
    stageOutpostRowEl?.classList.remove('visible');
    stageOutpostNameEl?.classList.remove('capturing');
    stageOutpostFillEl?.classList.remove('capturing');
    if (stageOutpostFillEl) stageOutpostFillEl.style.width = '0%';
    if (stageOutpostPctEl) stageOutpostPctEl.textContent = '0%';
    lastBossRushWaveLabel = '';
    lastBossRushTimerLabel = '';
    lastComboLabel = '';
    lastStaminaPctStr = '100%';
    lastInvulnUi = false;
    lastResonanceUi = false;
    lastSkyBuffUi = false;
    lastStarShieldUi = false;
    lastFashionResText = '';
    lastBossSeverPctStr = '';
    lastBossShatterPctStr = '';
    lastBossVuln = false;
    lastDodgeScaleStr = '0.000';
    lastPotionScaleStr = '0.000';
    lastPotionCooling = false;
    lastSkillScaleStr = '0.000';
    lastSkillReady = true;
    lastHeavyHintTag = '';
    lastHeavyHintPrimed = false;
    lastLockedUi = null;

    playerStaminaFill.style.width = '100%';
    playerStaminaFill.classList.remove('invuln');
    buffStarShieldEl?.classList.remove('active');
    buffFashionResonanceEl?.classList.remove('active');
    if (buffFashionResonanceEl) buffFashionResonanceEl.textContent = '';
    bossVulnBadge?.classList.remove('active');
    if (bossSeverFill) bossSeverFill.style.width = '0%';
    if (bossShatterFill) bossShatterFill.style.width = '0%';
    buffResonanceEl.classList.remove('active');
    buffSkyResonanceEl.classList.remove('active');
    buffArmorEl.classList.remove('active');
    buffComboBonusEl.classList.remove('active');
    musouComboBadge.classList.remove('visible');
    musouComboBadge.textContent = '';
    dodgeCooldownMask.style.transform = 'scaleY(0)';
    potionCooldownMask.style.transform = 'scaleY(0)';
    btnPotion.classList.remove('cooling');
    if (skillCooldownMask) {
      skillCooldownMask.style.transform = 'scaleY(0)';
    }
    btnSwitchWeapon.classList.add('skill-ready');
    btnSwitchWeapon.classList.remove('combo-primed');
    if (heavyComboHintEl) {
      heavyComboHintEl.textContent = 'C1';
    }

    hideFloatingMessage();
    setBulletTimeActive(false);
    setEclipseActive(false);
    lastUltActive = false;
    btnUltimate.classList.remove('ult-active');
    playerUltFill.classList.remove('active');
    playerUltText.classList.remove('active');
    syncLockOn(false);
    syncCombo({ visible: false, count: 0 });
  }

  function clearForOverlay(): void {
    syncLockOn(false);
    lastComboLabel = '';
    lastHeavyHintTag = '';
    lastHeavyHintPrimed = false;
    btnSwitchWeapon.classList.remove('combo-primed');
    if (heavyComboHintEl) {
      heavyComboHintEl.textContent = 'C1';
    }
    musouComboBadge.classList.remove('visible');
    musouComboBadge.textContent = '';
    buffStarShieldEl?.classList.remove('active');
    buffFashionResonanceEl?.classList.remove('active');
    if (buffFashionResonanceEl) buffFashionResonanceEl.textContent = '';
    buffResonanceEl.classList.remove('active');
    buffSkyResonanceEl.classList.remove('active');
    buffArmorEl.classList.remove('active');
    buffComboBonusEl.classList.remove('active');
    lastResonanceUi = false;
    lastSkyBuffUi = false;
    lastStarShieldUi = false;
    lastFashionResText = '';
    lastInvulnUi = false;

    setBulletTimeActive(false);
    setEclipseActive(false);
    lastUltActive = false;
    btnUltimate.classList.remove('ult-active');
    playerUltFill.classList.remove('active');
    playerUltText.classList.remove('active');
    hideFloatingMessage();
    setMinimapVisible(false);
    updateStageStatus({
      visible: false,
      mapId: initialMapId,
      capturedOutposts: 0,
      totalOutposts: 0,
    });
    updateBossHud({
      visible: false,
      name: '',
      hp: 0,
      maxHp: 1,
      poise: 0,
      maxPoise: 1,
      staggered: false,
      shielded: false,
    });
    syncCombo({ visible: false, count: 0 });
  }

  function resetForCampfire(): void {
    clearForOverlay();
    lastStageStatusText = '';
    lastTargetRowVisible = false;
    lastTargetOutpostName = '';
    lastTargetOutpostPctStr = '';
    lastTargetOutpostInside = false;
    lastBossRushWaveLabel = '';
    lastBossRushTimerLabel = '';
    setTrialHudVisible(false);
    document.body.classList.add('phase-campfire');
    document.body.classList.remove('phase-combat', 'mode-boss-rush');
  }

  function dispose(): void {
    if (bossAlertHideTimeout !== null) {
      window.clearTimeout(bossAlertHideTimeout);
      bossAlertHideTimeout = null;
    }
    if (comboPopTimeout !== null) {
      window.clearTimeout(comboPopTimeout);
      comboPopTimeout = null;
    }
    if (damageVignetteTimeout !== null) {
      window.clearTimeout(damageVignetteTimeout);
      damageVignetteTimeout = null;
    }
    minimapCanvas.remove();
  }

  redrawMinimapTerrain(initialMapId);

  return {
    updateHud,
    updatePlayerStats,
    updateBossHud,
    updateStageStatus,
    updateBossRushHud,
    syncStatusBars,
    syncUltimate,
    syncCombo,
    syncLockOn,
    setWeaponTheme,
    setTrialHudVisible,
    setMinimapVisible,
    redrawMinimapTerrain,
    renderMinimap,
    showFloatingMessage,
    hideFloatingMessage,
    flashDamageVignette,
    setBulletTimeActive,
    setEclipseActive,
    resetForCombat,
    clearForOverlay,
    resetForCampfire,
    dispose,
  };
}
