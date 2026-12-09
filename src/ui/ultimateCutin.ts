import {
  BACK_COSMETIC_MAP,
  FUR_COLOR_COSMETIC_MAP,
  resolveCustomTrailPalette,
  type BackCosmeticId,
  type BackTemplateKind,
} from '../game/cosmeticCatalog';
import type { SaveData } from '../game/saveData';
import { resolveTrailColors, SKIN_CONFIGS } from '../game/skinConfigs';
import { WEAPON_CONFIGS, type WeaponId } from '../game/weapons';

export type CutinWingStyle =
  | 'default'
  | 'seraph'
  | 'starlight'
  | 'dawn'
  | 'bloodmoon'
  | 'thunder'
  | 'nether'
  | 'holy'
  | 'dark'
  | 'mecha';

export interface UltimateCutinConfig {
  weapon: WeaponId;
  primaryHex: string;
  coreHex: string;
  accentHex: string;
  furHex: string;
  wingStyle: CutinWingStyle;
  iridescent?: boolean;
  duration?: number;
  onComplete?: () => void;
}

export interface UltimateCutinController {
  play: (config: UltimateCutinConfig) => void;
  update: (dt: number) => boolean;
  isActive: () => boolean;
  skip: () => void;
  forceClose: () => void;
  dispose: () => void;
}

interface WeaponCutinMeta {
  title: string;
  subtitle: string;
  defaultPrimary: number;
  defaultCore: number;
  defaultAccent: number;
}

const WEAPON_CUTIN_META: Record<WeaponId, WeaponCutinMeta> = {
  katana: { title: '秘劍・緋雷龍驤', subtitle: 'ECLIPSE IAI · DRAGON THUNDER', defaultPrimary: 0xe11d48, defaultCore: 0xffe4e6, defaultAccent: 0xfacc15 },
  greatsword: { title: '星隕・崩界裂地斬', subtitle: 'STARFALL CATACLYSM CLEAVE', defaultPrimary: 0xa855f7, defaultCore: 0xf3e8ff, defaultAccent: 0xfacc15 },
  twinblades: { title: '幻影・千刃血月舞', subtitle: 'PHANTOM BLOODMOON WALTZ', defaultPrimary: 0x2dd4bf, defaultCore: 0xecfeff, defaultAccent: 0xf43f5e },
  blood_scythe: { title: '月蝕・黃泉刈魂陣', subtitle: 'BLACK MOON SOUL HARVEST', defaultPrimary: 0xf43f5e, defaultCore: 0xffe4e6, defaultAccent: 0xfde047 },
  moon_staff: { title: '終焉・黑洞星殞湮滅', subtitle: 'SINGULARITY METEOR ANNIHILATION', defaultPrimary: 0x9333ea, defaultCore: 0xe0f2fe, defaultAccent: 0xfacc15 },
  starlight_bow: { title: '月蝕・天穹流星矢雨', subtitle: 'FULL MOON CELESTIAL VOLLEY', defaultPrimary: 0xfacc15, defaultCore: 0xfef9c3, defaultAccent: 0xf43f5e },
};

function hexNumToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

const TEMPLATE_WING_MAP: Partial<Record<BackTemplateKind, CutinWingStyle>> = {
  seraph_six_wings: 'seraph',
  starlight_wings: 'starlight',
  dawn_wings: 'dawn',
  bloodmoon_wings: 'bloodmoon',
  bloodmoon_wheel: 'bloodmoon',
  thunder_wings: 'thunder',
  nine_tails: 'thunder',
  nether_wings: 'nether',
  phantom_cloak: 'nether',
  holy_wings: 'holy',
  dark_wings: 'dark',
  mecha_wings: 'mecha',
  dragonbone_six_wings: 'bloodmoon',
  seraph_halo_wings: 'seraph',
  abyssal_moon_disc: 'nether',
  cyber_energy_wings: 'mecha',
};

function mapTemplateToWingStyle(template: BackTemplateKind | undefined): CutinWingStyle {
  return (template && TEMPLATE_WING_MAP[template]) || 'default';
}

export function resolveCutinConfigFromSave(
  weapon: WeaponId,
  saveData: SaveData,
  onComplete?: () => void
): UltimateCutinConfig {
  const meta = WEAPON_CUTIN_META[weapon];
  const weaponTheme = WEAPON_CONFIGS[weapon].themeColor;
  const customTrail = resolveCustomTrailPalette(saveData.equippedCosmetics.trailStyle);
  const skinTrail = resolveTrailColors(saveData.equippedSkin, saveData.equippedCloak);
  const skinCfg = SKIN_CONFIGS[saveData.equippedSkin] ?? SKIN_CONFIGS.moonlight_knight;
  const furItem = saveData.equippedCosmetics.furColor
    ? FUR_COLOR_COSMETIC_MAP[saveData.equippedCosmetics.furColor]
    : undefined;
  const backItem = saveData.equippedCosmetics.back
    ? BACK_COSMETIC_MAP[saveData.equippedCosmetics.back as BackCosmeticId]
    : undefined;

  const primary = customTrail ? customTrail.primaryColor : meta.defaultPrimary || weaponTheme;
  const core = customTrail ? customTrail.coreColor : meta.defaultCore;
  const accent = customTrail ? customTrail.accentColor : skinTrail.accentColor || meta.defaultAccent;
  const fur = furItem ? furItem.furColor : skinCfg.furColor;

  return {
    weapon,
    primaryHex: hexNumToCss(primary),
    coreHex: hexNumToCss(core),
    accentHex: hexNumToCss(accent),
    furHex: hexNumToCss(fur),
    wingStyle: mapTemplateToWingStyle(backItem?.template),
    iridescent: Boolean(customTrail?.iridescent),
    duration: 0.65,
    onComplete,
  };
}

interface SpeedLineSlot { angle: number; dist: number; len: number; width: number; speed: number; alpha: number; }
interface FeatherSlot { x: number; y: number; vx: number; vy: number; rot: number; vRot: number; scale: number; alpha: number; isAccent: boolean; }
interface SlashTrackSlot { x1: number; y1: number; x2: number; y2: number; width: number; delay: number; isAccent: boolean; }

function strokeSegment(c: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number): void {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}

const SPEED_LINE_COUNT = 42;
const FEATHER_COUNT = 34;
const SLASH_TRACK_COUNT = 10;

export function createUltimateCutinController(): UltimateCutinController {
  const root = document.createElement('div');
  root.id = 'ultimate-cutin-overlay';
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText =
    'position:fixed;inset:0;z-index:55;display:none;pointer-events:auto;touch-action:manipulation;user-select:none;-webkit-user-select:none;overflow:hidden;background:transparent;';

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  root.appendChild(canvas);

  const labelWrap = document.createElement('div');
  labelWrap.style.cssText =
    'position:absolute;left:0;right:0;bottom:max(10%,calc(env(safe-area-inset-bottom)+1.5rem));display:flex;flex-direction:column;align-items:center;pointer-events:none;padding:0 1rem;transform-origin:center;';

  const subTag = document.createElement('div');
  subTag.style.cssText =
    'font-size:11px;font-weight:700;letter-spacing:0.28em;text-transform:uppercase;color:#fde68a;text-shadow:0 2px 10px rgba(0,0,0,0.92);margin-bottom:4px;';

  const titleEl = document.createElement('div');
  titleEl.style.cssText =
    'font-size:clamp(1.65rem,4.6vw,2.85rem);font-weight:900;letter-spacing:0.14em;color:#ffffff;text-shadow:0 3px 18px rgba(0,0,0,0.95),0 0 22px rgba(255,255,255,0.45);line-height:1.12;text-align:center;';

  labelWrap.appendChild(subTag);
  labelWrap.appendChild(titleEl);
  root.appendChild(labelWrap);

  const skipHint = document.createElement('div');
  skipHint.textContent = '點擊畫面略過';
  skipHint.style.cssText =
    'position:absolute;right:max(1.1rem,env(safe-area-inset-right));bottom:max(0.85rem,env(safe-area-inset-bottom));font-size:11px;font-weight:600;letter-spacing:0.12em;color:rgba(241,245,249,0.78);background:rgba(15,23,42,0.68);border:1px solid rgba(255,255,255,0.22);border-radius:6px;padding:4px 9px;pointer-events:none;';
  root.appendChild(skipHint);

  document.body.appendChild(root);

  const ctx = canvas.getContext('2d');
  let viewW = 0;
  let viewH = 0;
  let dpr = 1;
  let active = false;
  let elapsed = 0;
  let duration = 0.65;
  let currentCfg: UltimateCutinConfig | null = null;

  // 零分配物件池（維持 iPhone 15 Pro 60 FPS）
  const speedLines: SpeedLineSlot[] = Array.from({ length: SPEED_LINE_COUNT }, () => ({
    angle: 0, dist: 0, len: 0, width: 1, speed: 1, alpha: 0.5,
  }));
  const feathers: FeatherSlot[] = Array.from({ length: FEATHER_COUNT }, () => ({
    x: 0, y: 0, vx: 0, vy: 0, rot: 0, vRot: 0, scale: 1, alpha: 1, isAccent: false,
  }));
  const slashTracks: SlashTrackSlot[] = Array.from({ length: SLASH_TRACK_COUNT }, () => ({
    x1: 0, y1: 0, x2: 0, y2: 0, width: 2, delay: 0, isAccent: false,
  }));

  function ensureCanvasSize(): void {
    const w = Math.max(320, window.innerWidth || 844);
    const h = Math.max(240, window.innerHeight || 390);
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w !== viewW || h !== viewH || nextDpr !== dpr) {
      viewW = w;
      viewH = h;
      dpr = nextDpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
  }

  function seedParticles(): void {
    for (let i = 0; i < SPEED_LINE_COUNT; i++) {
      const s = speedLines[i];
      s.angle = (i / SPEED_LINE_COUNT) * Math.PI * 2 + (i % 3) * 0.05;
      s.dist = 0.18 + ((i * 37) % 100) / 140;
      s.len = 0.25 + ((i * 53) % 100) / 170;
      s.width = 1.2 + (i % 4) * 0.9;
      s.speed = 1.4 + (i % 5) * 0.45;
      s.alpha = 0.35 + (i % 4) * 0.14;
    }
    for (let i = 0; i < FEATHER_COUNT; i++) {
      const f = feathers[i];
      const ang = (i / FEATHER_COUNT) * Math.PI * 2 + 0.15;
      const spd = 0.48 + ((i * 29) % 100) / 85;
      f.x = Math.cos(ang) * 0.06;
      f.y = Math.sin(ang) * 0.05;
      f.vx = Math.cos(ang) * spd;
      f.vy = Math.sin(ang) * spd * 0.68 - 0.14;
      f.rot = ang;
      f.vRot = (i % 2 === 0 ? 1 : -1) * (2.6 + (i % 5) * 0.9);
      f.scale = 0.65 + (i % 5) * 0.24;
      f.alpha = 0.72 + (i % 3) * 0.1;
      f.isAccent = i % 3 === 0;
    }
    for (let i = 0; i < SLASH_TRACK_COUNT; i++) {
      const st = slashTracks[i];
      const a = -0.68 + (i / (SLASH_TRACK_COUNT - 1)) * 1.36 + (i % 2 === 0 ? 0.12 : -0.14);
      const offsetY = ((i % 5) - 2) * 0.14;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      st.x1 = 0.5 - cosA * 0.75;
      st.y1 = 0.48 + offsetY - sinA * 0.75;
      st.x2 = 0.5 + cosA * 0.75;
      st.y2 = 0.48 + offsetY + sinA * 0.75;
      st.width = 2.2 + (i % 3) * 1.4;
      st.delay = i * 0.028;
      st.isAccent = i % 2 === 1;
    }
  }

  function finishCutin(): void {
    if (!active) return;
    const cb = currentCfg?.onComplete;
    forceClose();
    cb?.();
  }

  function forceClose(): void {
    active = false;
    elapsed = 0;
    currentCfg = null;
    root.style.display = 'none';
    if (ctx && canvas.width > 0 && canvas.height > 0) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function skip(): void {
    if (active) finishCutin();
  }

  const handleOverlayPointerDown = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // 保留 85ms 確認緩衝，避免同幀誤觸直接跳過
    if (!active || elapsed < 0.085) return;
    finishCutin();
  };
  root.addEventListener('pointerdown', handleOverlayPointerDown);

  function play(config: UltimateCutinConfig): void {
    ensureCanvasSize();
    active = true;
    elapsed = 0;
    duration = Math.max(0.35, config.duration ?? 0.65);
    currentCfg = config;
    seedParticles();

    const meta = WEAPON_CUTIN_META[config.weapon];
    subTag.textContent = meta.subtitle;
    subTag.style.color = config.accentHex;
    titleEl.textContent = meta.title;
    titleEl.style.textShadow = `0 3px 16px rgba(0,0,0,0.96), 0 0 24px ${config.primaryHex}`;
    root.style.display = 'block';
    renderFrame();
  }

  function update(dt: number): boolean {
    if (!active) return false;
    const safeDt = Math.max(0, Math.min(dt, 0.05));
    elapsed += safeDt;

    for (let i = 0; i < FEATHER_COUNT; i++) {
      const f = feathers[i];
      f.x += f.vx * safeDt;
      f.y += f.vy * safeDt;
      f.rot += f.vRot * safeDt;
    }

    if (elapsed >= duration) {
      finishCutin();
      return false;
    }
    renderFrame();
    return true;
  }

  function drawWingPair(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    span: number,
    spread: number,
    tilt: number,
    color: string,
    coreColor: string,
    layers: number,
    alpha: number
  ): void {
    c.save();
    c.globalAlpha = alpha;
    for (const side of [-1, 1]) {
      for (let l = 0; l < layers; l++) {
        const ratio = (l + 1) / layers;
        const a = side * (tilt + l * 0.24) - Math.PI * 0.5;
        const len = span * (0.64 + ratio * 0.36) * spread;
        const w = span * (0.11 + (1 - ratio) * 0.06);
        c.save();
        c.translate(cx, cy);
        c.rotate(a + side * spread * 0.22);
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(side * w * 1.4, -len * 0.45, side * w * 0.55, -len);
        c.quadraticCurveTo(-side * w * 0.4, -len * 0.52, 0, 0);
        c.closePath();
        c.fillStyle = l === 0 ? coreColor : color;
        c.fill();
        c.restore();
      }
    }
    c.restore();
  }

  function drawKnightSilhouette(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number,
    weapon: WeaponId,
    t: number,
    furHex: string,
    primaryHex: string,
    coreHex: string,
    accentHex: string
  ): void {
    c.save();
    c.translate(cx, cy);
    c.scale(scale, scale);

    c.strokeStyle = primaryHex;
    c.lineWidth = 3.5;
    c.fillStyle = '#090d1a';
    c.beginPath();
    c.moveTo(-42, 72);
    c.quadraticCurveTo(-56, 12, -26, -24);
    c.lineTo(26, -24);
    c.quadraticCurveTo(54, 14, 46, 72);
    c.closePath();
    c.fill();
    c.stroke();

    c.beginPath();
    c.arc(0, -48, 24, 0, Math.PI * 2);
    c.fillStyle = furHex;
    c.fill();
    c.lineWidth = 2.6;
    c.strokeStyle = '#0b1020';
    c.stroke();

    for (const [ex, er, ey] of [[-12, -0.14, -70], [12, 0.24, -68]] as const) {
      c.save();
      c.translate(ex, ey);
      c.rotate(er);
      c.beginPath();
      c.ellipse(0, -24, 7.5, 25, 0, 0, Math.PI * 2);
      c.fillStyle = furHex;
      c.fill();
      c.strokeStyle = primaryHex;
      c.lineWidth = 2;
      c.stroke();
      c.restore();
    }

    c.fillStyle = accentHex;
    c.beginPath();
    c.ellipse(-8, -48, 3.2, 4.2, 0, 0, Math.PI * 2);
    c.ellipse(8, -48, 3.2, 4.2, 0, 0, Math.PI * 2);
    c.fill();

    c.lineCap = 'round';
    if (weapon === 'katana') {
      c.save();
      c.rotate(-0.12 + Math.min(1, t * 2.2) * 0.22);
      c.strokeStyle = coreHex;
      c.lineWidth = 5;
      strokeSegment(c, -140, 10, 195, -18);
      c.strokeStyle = primaryHex;
      c.lineWidth = 11;
      c.globalAlpha = 0.55;
      strokeSegment(c, -150, 11, 220, -21);
      c.restore();
    } else if (weapon === 'greatsword') {
      const swing = t < 0.42 ? -1.15 : -1.15 + Math.min(1, (t - 0.42) / 0.26) * 2.15;
      c.save();
      c.translate(10, -22);
      c.rotate(swing);
      c.fillStyle = coreHex;
      c.strokeStyle = primaryHex;
      c.lineWidth = 3.5;
      c.beginPath();
      c.moveTo(-10, -10);
      c.lineTo(-15, -165);
      c.lineTo(0, -195);
      c.lineTo(15, -165);
      c.lineTo(10, -10);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    } else if (weapon === 'twinblades') {
      const closeT = Math.min(1, t * 1.6);
      for (const side of [-1, 1]) {
        c.save();
        c.rotate(side * (0.92 - closeT * 0.24));
        c.strokeStyle = side < 0 ? primaryHex : accentHex;
        c.lineWidth = 8;
        strokeSegment(c, 0, 38, 0, -110);
        c.strokeStyle = coreHex;
        c.lineWidth = 3;
        c.stroke();
        c.restore();
      }
    } else if (weapon === 'blood_scythe') {
      c.save();
      c.rotate(-0.35 + t * 0.45);
      c.strokeStyle = '#1e1b2e';
      c.lineWidth = 6;
      strokeSegment(c, -95, 58, 75, -88);
      c.beginPath();
      c.arc(46, -64, 58, -Math.PI * 0.4, Math.PI * 0.55);
      c.strokeStyle = primaryHex;
      c.lineWidth = 10;
      c.stroke();
      c.strokeStyle = coreHex;
      c.lineWidth = 3.5;
      c.stroke();
      c.restore();
    } else if (weapon === 'moon_staff') {
      c.strokeStyle = accentHex;
      c.lineWidth = 5;
      strokeSegment(c, 32, 60, 42, -96);
      c.beginPath();
      c.arc(43, -108, 16, 0, Math.PI * 2);
      c.strokeStyle = coreHex;
      c.lineWidth = 4;
      c.stroke();
    } else {
      c.save();
      c.rotate(-0.42);
      c.beginPath();
      c.arc(16, -8, 66, -Math.PI * 0.48, Math.PI * 0.48);
      c.strokeStyle = primaryHex;
      c.lineWidth = 6;
      c.stroke();
      c.strokeStyle = coreHex;
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(16, -74);
      c.lineTo(-14, -8);
      c.lineTo(16, 58);
      c.stroke();
      c.strokeStyle = accentHex;
      c.lineWidth = 4;
      strokeSegment(c, -14, -8, 135, -8);
      c.restore();
    }
    c.restore();
  }

  function renderWeaponCenterpiece(
    c: CanvasRenderingContext2D,
    w: number,
    h: number,
    cx: number,
    cy: number,
    t: number,
    cfg: UltimateCutinConfig,
    primary: string,
    core: string,
    accent: string
  ): void {
    const minDim = Math.min(w, h);
    c.save();
    c.globalCompositeOperation = 'lighter';

    if (cfg.weapon === 'katana') {
      const easeWing = 1 - Math.pow(1 - Math.min(1, t / 0.24), 3);
      drawWingPair(c, cx, cy - minDim * 0.03, minDim * 0.48, 0.55 + easeWing * 0.65, 0.42, primary, core, 3, 0.68);
      for (let i = 0; i < FEATHER_COUNT; i++) {
        const f = feathers[i];
        c.save();
        c.translate(cx + f.x * w * 0.55, cy + f.y * h * 0.65);
        c.rotate(f.rot);
        c.globalAlpha = Math.max(0, (1 - t) * f.alpha);
        c.fillStyle = f.isAccent ? accent : core;
        c.beginPath();
        c.ellipse(0, 0, 11 * f.scale, 3.2 * f.scale, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      c.globalAlpha = t < 0.14 ? t / 0.14 : Math.max(0, 1 - (t - 0.14) / 0.65);
      const slashGrad = c.createLinearGradient(0, cy, w, cy - h * 0.08);
      slashGrad.addColorStop(0, 'rgba(255,255,255,0)');
      slashGrad.addColorStop(0.35, primary);
      slashGrad.addColorStop(0.5, core);
      slashGrad.addColorStop(0.65, accent);
      slashGrad.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = slashGrad;
      c.beginPath();
      c.moveTo(0, cy + 16);
      c.lineTo(w, cy - h * 0.08 - 4);
      c.lineTo(w, cy - h * 0.08 + 14);
      c.lineTo(0, cy + 32);
      c.closePath();
      c.fill();
    } else if (cfg.weapon === 'greatsword') {
      const vortexR = minDim * (0.48 - t * 0.28);
      c.strokeStyle = primary;
      c.lineWidth = 4;
      for (let r = 0; r < 3; r++) {
        c.save();
        c.translate(cx, cy);
        c.rotate(t * (3.2 + r * 1.4) * (r % 2 === 0 ? 1 : -1));
        c.globalAlpha = 0.58 - r * 0.12;
        c.beginPath();
        c.arc(0, 0, Math.max(24, vortexR - r * 34), 0, Math.PI * 1.45);
        c.stroke();
        c.restore();
      }
      if (t > 0.36) {
        const slamT = Math.min(1, (t - 0.36) / 0.28);
        c.globalAlpha = Math.max(0, 1 - slamT * 0.65);
        c.fillStyle = accent;
        c.fillRect(cx - 18 * (1 - slamT * 0.4), 0, 36 * (1 - slamT * 0.4), h);
        c.fillStyle = core;
        c.fillRect(cx - 6, 0, 12, h);
      }
    } else if (cfg.weapon === 'twinblades') {
      for (let i = 0; i < SLASH_TRACK_COUNT; i++) {
        const st = slashTracks[i];
        const localT = Math.max(0, Math.min(1, (t - st.delay) / 0.24));
        if (localT <= 0) continue;
        c.globalAlpha = Math.max(0, 1 - localT * 0.45);
        c.strokeStyle = st.isAccent ? accent : primary;
        c.lineWidth = st.width * 2.1;
        strokeSegment(c, st.x1 * w, st.y1 * h, (st.x1 + (st.x2 - st.x1) * localT) * w, (st.y1 + (st.y2 - st.y1) * localT) * h);
        c.strokeStyle = core;
        c.lineWidth = st.width * 0.7;
        c.stroke();
      }
    } else if (cfg.weapon === 'blood_scythe') {
      const moonY = cy - minDim * (0.04 + t * 0.08);
      const moonR = minDim * 0.25;
      c.save();
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#05050a';
      c.beginPath();
      c.arc(cx, moonY, moonR, 0, Math.PI * 2);
      c.fill();
      c.restore();

      c.strokeStyle = primary;
      c.lineWidth = 8;
      c.beginPath();
      c.arc(cx, moonY, moonR + 4, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = accent;
      c.lineWidth = 3;
      c.beginPath();
      c.arc(cx, moonY, moonR + 12 + t * 24, 0, Math.PI * 2);
      c.stroke();

      c.save();
      c.translate(cx, cy);
      c.rotate(-0.4 + t * 1.1);
      c.strokeStyle = core;
      c.lineWidth = 7;
      c.beginPath();
      c.arc(0, 0, minDim * 0.42, -Math.PI * 0.35, Math.PI * 0.55);
      c.stroke();
      c.restore();
    } else if (cfg.weapon === 'moon_staff') {
      for (let layer = 0; layer < 2; layer++) {
        const r = minDim * (layer === 0 ? 0.38 : 0.26) * (0.7 + Math.min(0.45, t * 0.6));
        c.save();
        c.translate(cx, cy);
        c.rotate(t * (layer === 0 ? 1.8 : -2.6));
        c.strokeStyle = layer === 0 ? primary : accent;
        c.lineWidth = 3.2;
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.stroke();
        c.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (k / 6) * Math.PI * 2;
          if (k === 0) c.moveTo(Math.cos(ang) * r, Math.sin(ang) * r);
          else c.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
        }
        c.closePath();
        c.stroke();
        c.restore();
      }
      c.save();
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#03020a';
      c.beginPath();
      c.arc(cx, cy, minDim * (0.11 - t * 0.03), 0, Math.PI * 2);
      c.fill();
      c.restore();
      for (let m = 0; m < 4; m++) {
        const prog = Math.min(1, t * 1.65 - m * 0.12);
        if (prog <= 0) continue;
        const sx = w * (0.22 + m * 0.18);
        const sy = h * 0.05;
        const ex = cx + (m - 1.5) * 42;
        c.strokeStyle = m % 2 === 0 ? core : accent;
        c.lineWidth = 5;
        strokeSegment(c, sx, sy, sx + (ex - sx) * prog, sy + (cy - sy) * prog);
      }
    } else {
      const moonR = minDim * 0.27;
      c.strokeStyle = primary;
      c.lineWidth = 6;
      c.beginPath();
      c.arc(cx, cy - minDim * 0.04, moonR, 0, Math.PI * 2);
      c.stroke();
      c.strokeStyle = core;
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(cx, cy - minDim * 0.04, moonR * 0.86, 0, Math.PI * 2);
      c.stroke();

      for (let a = 0; a < SLASH_TRACK_COUNT; a++) {
        const prog = Math.max(0, Math.min(1, (t - a * 0.025) / 0.25));
        if (prog <= 0) continue;
        const ox = w * (0.12 + (a % 5) * 0.16);
        const oy = h * (0.88 - Math.floor(a / 5) * 0.12);
        const tx = ox + w * 0.58;
        const ty = oy - h * 0.78;
        c.strokeStyle = a % 2 === 0 ? core : accent;
        c.lineWidth = 3.6;
        strokeSegment(c, ox, oy, ox + (tx - ox) * prog, oy + (ty - oy) * prog);
      }
    }

    if (cfg.weapon !== 'katana' && cfg.wingStyle !== 'default') {
      drawWingPair(c, cx, cy, minDim * 0.42, 0.78 + t * 0.3, 0.48, primary, core, cfg.wingStyle === 'seraph' ? 3 : 2, 0.34);
    }
    c.restore();
  }

  function renderFrame(): void {
    ensureCanvasSize();
    if (!ctx || !currentCfg || viewW <= 0 || viewH <= 0) return;
    const cfg = currentCfg;
    const w = viewW;
    const h = viewH;
    const cx = w * 0.5;
    const cy = h * 0.47;
    const t = Math.min(1, elapsed / duration);

    let primary = cfg.primaryHex;
    const core = cfg.coreHex;
    let accent = cfg.accentHex;
    if (cfg.iridescent) {
      const hue = Math.round((t * 360 + 210) % 360);
      primary = `hsl(${hue}, 92%, 62%)`;
      accent = `hsl(${(hue + 55) % 360}, 96%, 68%)`;
    }

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const fadeIn = Math.min(1, t / 0.12);
    const fadeOut = t > 0.84 ? Math.max(0, 1 - (t - 0.84) / 0.16) : 1;
    const masterAlpha = fadeIn * fadeOut;
    ctx.globalAlpha = masterAlpha;

    ctx.fillStyle = 'rgba(4, 6, 15, 0.88)';
    ctx.fillRect(0, 0, w, h);

    const bandGrad = ctx.createLinearGradient(0, 0, w, h);
    bandGrad.addColorStop(0, 'rgba(10, 14, 28, 0.96)');
    bandGrad.addColorStop(0.5, primary);
    bandGrad.addColorStop(1, 'rgba(10, 14, 28, 0.96)');
    ctx.save();
    ctx.globalAlpha = masterAlpha * 0.34;
    ctx.fillStyle = bandGrad;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.24);
    ctx.lineTo(w, h * 0.14);
    ctx.lineTo(w, h * 0.8);
    ctx.lineTo(0, h * 0.9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const maxR = Math.hypot(w, h) * 0.62;
    for (let i = 0; i < SPEED_LINE_COUNT; i++) {
      const sl = speedLines[i];
      const prog = (sl.dist + t * sl.speed) % 1;
      const r0 = maxR * (0.22 + prog * 0.55);
      const r1 = r0 + maxR * sl.len * 0.45;
      const cosA = Math.cos(sl.angle);
      const sinA = Math.sin(sl.angle);
      ctx.strokeStyle = i % 3 === 0 ? accent : i % 2 === 0 ? core : primary;
      ctx.globalAlpha = masterAlpha * sl.alpha * (1 - prog * 0.55);
      ctx.lineWidth = sl.width;
      ctx.beginPath();
      ctx.moveTo(cx + cosA * r0, cy + sinA * r0);
      ctx.lineTo(cx + cosA * r1, cy + sinA * r1);
      ctx.stroke();
    }
    ctx.restore();

    renderWeaponCenterpiece(ctx, w, h, cx, cy, t, cfg, primary, core, accent);

    const knightScale = Math.min(w, h) / 360;
    const popScale = t < 0.16 ? 0.84 + (t / 0.16) * 0.22 : 1.06 + (t - 0.16) * 0.05;
    drawKnightSilhouette(ctx, cx, cy + h * 0.03, knightScale * popScale, cfg.weapon, t, cfg.furHex, primary, core, accent);

    const barH = Math.max(18, h * 0.075);
    ctx.fillStyle = '#03050c';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);

    ctx.strokeStyle = core;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.24);
    ctx.lineTo(w, h * 0.14);
    ctx.moveTo(0, h * 0.9);
    ctx.lineTo(w, h * 0.8);
    ctx.stroke();

    const labelScale = t < 0.18 ? 1.18 - (t / 0.18) * 0.18 : 1;
    labelWrap.style.opacity = String(masterAlpha);
    labelWrap.style.transform = `scale(${labelScale.toFixed(3)})`;
    ctx.restore();
  }

  function dispose(): void {
    forceClose();
    root.removeEventListener('pointerdown', handleOverlayPointerDown);
    root.remove();
  }

  return { play, update, isActive: () => active, skip, forceClose, dispose };
}
