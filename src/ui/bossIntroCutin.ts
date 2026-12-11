import type { BossType } from '../game/boss';

export interface BossIntroCutinConfig {
  bossType: BossType;
  titleOverride?: string;
  waveLabel?: string;
  duration?: number;
  onComplete?: () => void;
}

export interface BossIntroCutinController {
  play: (config: BossIntroCutinConfig) => void;
  update: (dt: number) => boolean;
  isActive: () => boolean;
  skip: () => void;
  forceClose: () => void;
  dispose: () => void;
}

interface BossCutinPalette {
  title: string;
  subtitle: string;
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
}

const BOSS_CUTIN_META: Record<BossType, BossCutinPalette> = {
  warden: {
    title: '【月蝕災厄・星核岩龍】',
    subtitle: 'ECLIPSE CALAMITY · STARCORE WYVERN',
    primaryHex: '#f43f5e',
    secondaryHex: '#a855f7',
    accentHex: '#38bdf8',
  },
  direwolf: {
    title: '【寒魄銀狼・霜月巨狼】',
    subtitle: 'FROSTMOON HUNTER · CRYSTAL FANG',
    primaryHex: '#38bdf8',
    secondaryHex: '#6366f1',
    accentHex: '#bae6fd',
  },
  executioner: {
    title: '【幽冥冥衛・骸骨巨像】',
    subtitle: 'GHOSTFIRE COLOSSUS · ABYSSAL KEEPER',
    primaryHex: '#2dd4bf',
    secondaryHex: '#a855f7',
    accentHex: '#5eead4',
  },
};

interface DebrisShardSlot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  isCrystal: boolean;
}

interface BoltSlot {
  seed: number;
  angle: number;
  dist: number;
}

const DEBRIS_COUNT = 28;
const BOLT_COUNT = 8;

export function createBossIntroCutinController(): BossIntroCutinController {
  const root = document.createElement('div');
  root.id = 'boss-intro-cutin-overlay';
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText =
    'position:fixed;inset:0;z-index:56;display:none;pointer-events:auto;touch-action:manipulation;user-select:none;-webkit-user-select:none;overflow:hidden;background:transparent;';

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  root.appendChild(canvas);

  const labelWrap = document.createElement('div');
  labelWrap.style.cssText =
    'position:absolute;left:0;right:0;bottom:max(11%,calc(env(safe-area-inset-bottom)+1.5rem));display:flex;flex-direction:column;align-items:center;pointer-events:none;padding:0 1rem;transform-origin:center;';

  const subTag = document.createElement('div');
  subTag.style.cssText =
    'font-size:11px;font-weight:700;letter-spacing:0.26em;text-transform:uppercase;color:#7dd3fc;text-shadow:0 2px 10px rgba(0,0,0,0.95);margin-bottom:5px;';

  const titleEl = document.createElement('div');
  titleEl.style.cssText =
    'font-size:clamp(1.75rem,4.9vw,3.15rem);font-weight:900;letter-spacing:0.1em;color:#ffffff;text-shadow:0 4px 20px rgba(0,0,0,0.98),0 0 26px rgba(244,63,94,0.65);line-height:1.12;text-align:center;';

  labelWrap.appendChild(subTag);
  labelWrap.appendChild(titleEl);
  root.appendChild(labelWrap);

  const skipHint = document.createElement('button');
  skipHint.type = 'button';
  skipHint.textContent = '點擊畫面略過';
  skipHint.style.cssText =
    'position:absolute;right:max(1.1rem,env(safe-area-inset-right));bottom:max(0.85rem,env(safe-area-inset-bottom));min-height:40px;font-size:12px;font-weight:700;letter-spacing:0.1em;color:rgba(241,245,249,0.88);background:rgba(15,23,42,0.82);border:1px solid rgba(255,255,255,0.24);border-radius:8px;padding:6px 12px;cursor:pointer;';
  root.appendChild(skipHint);

  document.body.appendChild(root);

  const ctx = canvas.getContext('2d');
  let viewW = 0;
  let viewH = 0;
  let dpr = 1;
  let active = false;
  let elapsed = 0;
  let duration = 0.85;
  let currentCfg: BossIntroCutinConfig | null = null;

  const debrisPool: DebrisShardSlot[] = Array.from({ length: DEBRIS_COUNT }, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 8,
    rot: 0,
    vRot: 0,
    isCrystal: false,
  }));

  const boltPool: BoltSlot[] = Array.from({ length: BOLT_COUNT }, (_, i) => ({
    seed: i * 1.73,
    angle: (i / BOLT_COUNT) * Math.PI * 2,
    dist: 0.14 + (i % 3) * 0.06,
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

  function seedDebris(): void {
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const d = debrisPool[i];
      const spreadX = ((i / (DEBRIS_COUNT - 1)) - 0.5) * 1.1;
      d.x = 0.5 + spreadX * 0.45;
      d.y = 0.78 + (i % 4) * 0.05;
      d.vx = spreadX * (0.45 + (i % 3) * 0.22);
      d.vy = -(0.65 + (i % 5) * 0.24);
      d.size = 7 + (i % 5) * 4.5;
      d.rot = (i * 0.9) % Math.PI;
      d.vRot = (i % 2 === 0 ? 1 : -1) * (2.5 + (i % 4) * 1.2);
      d.isCrystal = i % 3 === 0;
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

  const handlePointerDown = (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!active || elapsed < 0.09) return;
    finishCutin();
  };
  root.addEventListener('pointerdown', handlePointerDown);

  function play(config: BossIntroCutinConfig): void {
    ensureCanvasSize();
    active = true;
    elapsed = 0;
    duration = Math.max(0.4, config.duration ?? 0.85);
    currentCfg = config;
    seedDebris();

    const meta = BOSS_CUTIN_META[config.bossType];
    subTag.textContent = config.waveLabel ? `${config.waveLabel} · ${meta.subtitle}` : meta.subtitle;
    subTag.style.color = meta.accentHex;
    titleEl.textContent = config.titleOverride ? `【${config.titleOverride}】` : meta.title;
    titleEl.style.textShadow = `0 4px 20px rgba(0,0,0,0.98), 0 0 26px ${meta.primaryHex}`;
    root.style.display = 'block';
    renderFrame();
  }

  function update(dt: number): boolean {
    if (!active) return false;
    const safeDt = Math.max(0, Math.min(dt, 0.05));
    elapsed += safeDt;
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const d = debrisPool[i];
      d.x += d.vx * safeDt;
      d.y += d.vy * safeDt;
      d.vy += 0.9 * safeDt;
      d.rot += d.vRot * safeDt;
    }
    if (elapsed >= duration) {
      finishCutin();
      return false;
    }
    renderFrame();
    return true;
  }

  function drawStarcoreDragonSilhouette(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number,
    t: number,
    meta: BossCutinPalette
  ): void {
    const roarOpen = Math.sin(Math.min(1, t / 0.45) * Math.PI * 0.65);
    const surgeY = (1 - Math.min(1, t / 0.25)) * 72;

    c.save();
    c.translate(cx, cy + surgeY);
    c.scale(scale, scale);

    // 1. 掃過畫面邊緣的蝕影龍尾弧線
    const tailSweep = Math.min(1, t / 0.36);
    c.save();
    c.strokeStyle = meta.primaryHex;
    c.lineWidth = 24;
    c.lineCap = 'round';
    c.globalAlpha = 0.35 * (1 - t * 0.2);
    c.beginPath();
    c.moveTo(-290, 95);
    c.quadraticCurveTo(-80, 145 - tailSweep * 40, 280 * tailSweep, 20);
    c.stroke();

    c.fillStyle = '#090b14';
    c.strokeStyle = meta.secondaryHex;
    c.lineWidth = 4;
    c.globalAlpha = 0.96;
    c.beginPath();
    c.moveTo(-280, 118);
    c.quadraticCurveTo(-130, 132, -45, 76);
    c.lineTo(-22, 52);
    c.quadraticCurveTo(-125, 102, -262, 86);
    c.lineTo(-300, 102);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();

    // 2. 寬厚黑曜岩龍身、肩翼尖刺與星核晶甲輪廓
    c.fillStyle = '#0a0c16';
    c.strokeStyle = meta.primaryHex;
    c.lineWidth = 3.6;
    c.beginPath();
    c.moveTo(-145, 115);
    c.lineTo(-168, -28);
    c.lineTo(-105, -78);
    c.lineTo(-42, -55);
    c.lineTo(0, -82);
    c.lineTo(52, -52);
    c.lineTo(122, -74);
    c.lineTo(175, -18);
    c.lineTo(148, 115);
    c.closePath();
    c.fill();
    c.stroke();

    // 身軀發光緋紅／暗紫裂縫
    c.strokeStyle = meta.primaryHex;
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-72, -16);
    c.lineTo(-32, 18);
    c.lineTo(-56, 62);
    c.moveTo(74, -14);
    c.lineTo(36, 22);
    c.lineTo(58, 64);
    c.stroke();

    // 胸口與雙肩發光星核晶甲
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = meta.accentHex;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.2;
    for (const [px, py, pw, ph] of [
      [0, 14, 28, 38],
      [-92, -34, 18, 32],
      [92, -34, 18, 32],
    ] as const) {
      c.beginPath();
      c.moveTo(px, py - ph);
      c.lineTo(px + pw, py);
      c.lineTo(px, py + ph);
      c.lineTo(px - pw, py);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.restore();

    // 3. 仰天咆哮龍首與彎曲黑曜雙角
    c.save();
    c.translate(0, -76);
    c.rotate(-0.18 - roarOpen * 0.12);

    // 頭頂彎曲雙角
    c.fillStyle = '#070912';
    c.strokeStyle = meta.secondaryHex;
    c.lineWidth = 3.2;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(side * 22, -26);
      c.quadraticCurveTo(side * 86, -86, side * 52, -148);
      c.quadraticCurveTo(side * 58, -82, side * 12, -14);
      c.closePath();
      c.fill();
      c.stroke();
    }

    // 上顎龍頭輪廓
    c.fillStyle = '#0c0f1c';
    c.strokeStyle = meta.primaryHex;
    c.lineWidth = 3.4;
    c.beginPath();
    c.moveTo(-36, 0);
    c.lineTo(-26, -34);
    c.lineTo(28, -36);
    c.lineTo(44, -8);
    c.lineTo(18, 6);
    c.closePath();
    c.fill();
    c.stroke();

    // 張開咆哮下顎與口內紫紅星核光
    c.fillStyle = '#070911';
    c.beginPath();
    c.moveTo(-26, 8);
    c.lineTo(24, 10 + roarOpen * 20);
    c.lineTo(14, 26 + roarOpen * 22);
    c.lineTo(-22, 22);
    c.closePath();
    c.fill();
    c.stroke();

    c.fillStyle = meta.primaryHex;
    c.beginPath();
    c.ellipse(-11, -16, 6, 3.2, -0.2, 0, Math.PI * 2);
    c.ellipse(13, -16, 6, 3.2, 0.2, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // 4. 星核晶甲閃耀雷光
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = meta.accentHex;
    c.lineWidth = 2.4;
    for (let i = 0; i < BOLT_COUNT; i++) {
      const b = boltPool[i];
      const a = b.angle + t * 1.4;
      const r0 = 36 + b.dist * 180;
      const r1 = r0 + 55 + Math.sin(t * 28 + b.seed) * 18;
      const midA = a + (i % 2 === 0 ? 0.16 : -0.16);
      c.beginPath();
      c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.78);
      c.lineTo(Math.cos(midA) * ((r0 + r1) * 0.5), Math.sin(midA) * ((r0 + r1) * 0.39));
      c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.78);
      c.stroke();
    }
    c.restore();

    c.restore();
  }

  function drawFrostmoonWolfSilhouette(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number,
    t: number,
    meta: BossCutinPalette
  ): void {
    const howlOpen = Math.sin(Math.min(1, t / 0.42) * Math.PI * 0.65);
    const leapX = (1 - Math.min(1, t / 0.24)) * -85;
    c.save();
    c.translate(cx + leapX, cy + 16);
    c.scale(scale, scale);

    // 寒霜新月爪痕斬線
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = meta.accentHex;
    c.lineWidth = 7;
    for (let s = -1; s <= 1; s++) {
      c.globalAlpha = 0.55 - Math.abs(s) * 0.14;
      c.beginPath();
      c.moveTo(-240, 62 + s * 22);
      c.quadraticCurveTo(0, -18 + s * 18, 250, -76 + s * 26);
      c.stroke();
    }
    c.restore();

    // 銀霜巨狼身軀、肩甲與冰晶背刺
    c.fillStyle = '#0c1220';
    c.strokeStyle = meta.primaryHex;
    c.lineWidth = 3.4;
    c.beginPath();
    c.moveTo(-165, 92);
    c.lineTo(-142, -18);
    c.lineTo(-68, -62);
    c.lineTo(14, -74);
    c.lineTo(104, -44);
    c.lineTo(156, 8);
    c.lineTo(132, 96);
    c.closePath();
    c.fill();
    c.stroke();

    // 背脊連排冰藍結晶柱
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = meta.primaryHex;
    c.strokeStyle = meta.accentHex;
    c.lineWidth = 2;
    for (const [sx, sy, sh, tilt] of [
      [-92, -46, 56, -0.45],
      [-46, -68, 72, -0.35],
      [2, -74, 64, -0.25],
      [48, -62, 48, -0.18],
    ] as const) {
      c.save();
      c.translate(sx, sy);
      c.rotate(tilt);
      c.beginPath();
      c.moveTo(-11, 0);
      c.lineTo(0, -sh);
      c.lineTo(11, 0);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
    c.restore();

    // 仰首咆哮狼首與寒冰雙瞳
    c.save();
    c.translate(58, -56);
    c.rotate(-0.22 - howlOpen * 0.16);
    c.fillStyle = '#0f172a';
    c.strokeStyle = meta.accentHex;
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-48, 22);
    c.lineTo(-26, -42);
    c.lineTo(-42, -92);
    c.lineTo(-8, -52);
    c.lineTo(20, -88);
    c.lineTo(26, -38);
    c.lineTo(94, -18);
    c.lineTo(42, 12);
    c.lineTo(78, 32 + howlOpen * 22);
    c.lineTo(-10, 34);
    c.closePath();
    c.fill();
    c.stroke();

    c.fillStyle = meta.accentHex;
    c.beginPath();
    c.ellipse(16, -20, 8, 3.6, -0.25, 0, Math.PI * 2);
    c.fill();
    c.restore();

    c.restore();
  }

  function drawBoneColossusSilhouette(
    c: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number,
    t: number,
    meta: BossCutinPalette
  ): void {
    const slamLift = (1 - Math.min(1, t / 0.25)) * 78;
    c.save();
    c.translate(cx, cy + slamLift);
    c.scale(scale, scale);

    // 背後幽冥青紫雙重魂火輪
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = meta.secondaryHex;
    c.lineWidth = 4;
    c.beginPath();
    c.arc(0, -18, 126, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = meta.primaryHex;
    c.lineWidth = 2.6;
    c.beginPath();
    c.arc(0, -18, 96, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    // 巨像骸骨胸廓與肩甲輪廓
    c.fillStyle = '#0b0816';
    c.strokeStyle = meta.secondaryHex;
    c.lineWidth = 3.8;
    c.beginPath();
    c.moveTo(-136, 114);
    c.lineTo(-172, -32);
    c.lineTo(-112, -88);
    c.lineTo(-44, -62);
    c.lineTo(44, -62);
    c.lineTo(118, -88);
    c.lineTo(174, -26);
    c.lineTo(138, 114);
    c.closePath();
    c.fill();
    c.stroke();

    // 肋籠縫隙與胸腔燃燒幽冥青焰魂核
    c.strokeStyle = '#4c3f69';
    c.lineWidth = 5.5;
    for (let r = -1; r <= 1; r++) {
      c.beginPath();
      c.moveTo(-78, r * 26 + 8);
      c.quadraticCurveTo(0, r * 26 + 26, 78, r * 26 + 8);
      c.stroke();
    }
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = meta.primaryHex;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(28, 16);
    c.lineTo(0, 56);
    c.lineTo(-28, 16);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();

    // 巨角骷髏頭盔與冥界戰斧輪廓
    c.fillStyle = '#0f0b1d';
    c.strokeStyle = meta.primaryHex;
    c.lineWidth = 3.4;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.moveTo(side * 24, -78);
      c.quadraticCurveTo(side * 96, -124, side * 72, -168);
      c.quadraticCurveTo(side * 64, -110, side * 14, -68);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.beginPath();
    c.moveTo(-36, -54);
    c.lineTo(-28, -96);
    c.lineTo(28, -96);
    c.lineTo(36, -54);
    c.lineTo(22, -32);
    c.lineTo(-22, -32);
    c.closePath();
    c.fill();
    c.stroke();

    c.fillStyle = meta.accentHex;
    c.beginPath();
    c.ellipse(-12, -72, 7, 3.5, 0.2, 0, Math.PI * 2);
    c.ellipse(12, -72, 7, 3.5, -0.2, 0, Math.PI * 2);
    c.fill();

    // 幽冥巨斧斜切寒芒
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = meta.accentHex;
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(118, -118);
    c.quadraticCurveTo(188, -16, 152, 98);
    c.stroke();
    c.restore();

    c.restore();
  }

  function renderFrame(): void {
    ensureCanvasSize();
    if (!ctx || !currentCfg || viewW <= 0 || viewH <= 0) return;

    const w = viewW;
    const h = viewH;
    const cx = w * 0.5;
    const cy = h * 0.48;
    const minDim = Math.min(w, h);
    const t = Math.min(1, elapsed / duration);
    const meta = BOSS_CUTIN_META[currentCfg.bossType];

    const fadeIn = Math.min(1, t / 0.1);
    const fadeOut = t > 0.84 ? Math.max(0, 1 - (t - 0.84) / 0.16) : 1;
    const alpha = fadeIn * fadeOut;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = alpha;

    // 暗沉背景壓暗與電影寬銀幕邊條
    ctx.fillStyle = 'rgba(3, 5, 13, 0.9)';
    ctx.fillRect(0, 0, w, h);

    // 日全蝕黑月背景展開
    const moonProgress = Math.min(1, t / 0.28);
    const moonR = minDim * (0.16 + moonProgress * 0.18);
    const moonY = cy - minDim * 0.08;
    const coronaGrad = ctx.createRadialGradient(cx, moonY, moonR * 0.82, cx, moonY, moonR * 1.55);
    coronaGrad.addColorStop(0, meta.primaryHex);
    coronaGrad.addColorStop(0.45, meta.secondaryHex);
    coronaGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = coronaGrad;
    ctx.beginPath();
    ctx.arc(cx, moonY, moonR * 1.55, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#04050c';
    ctx.beginPath();
    ctx.arc(cx, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = meta.accentHex;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, moonY, moonR + 3, 0, Math.PI * 2);
    ctx.stroke();

    // 剪影與角色主題渲染
    const figScale = (minDim / 360) * (0.94 + Math.min(1, t / 0.25) * 0.14);
    if (currentCfg.bossType === 'direwolf') {
      drawFrostmoonWolfSilhouette(ctx, cx, cy + h * 0.04, figScale, t, meta);
    } else if (currentCfg.bossType === 'executioner') {
      drawBoneColossusSilhouette(ctx, cx, cy + h * 0.04, figScale, t, meta);
    } else {
      drawStarcoreDragonSilhouette(ctx, cx, cy + h * 0.04, figScale, t, meta);
    }

    // 破土碎岩與晶甲火花
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const d = debrisPool[i];
      ctx.save();
      ctx.translate(d.x * w, d.y * h);
      ctx.rotate(d.rot);
      ctx.fillStyle = d.isCrystal ? meta.accentHex : '#1e293b';
      ctx.strokeStyle = d.isCrystal ? '#ffffff' : meta.primaryHex;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -d.size);
      ctx.lineTo(d.size * 0.65, 0);
      ctx.lineTo(0, d.size * 0.8);
      ctx.lineTo(-d.size * 0.7, d.size * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const barH = Math.max(18, h * 0.075);
    ctx.fillStyle = '#020308';
    ctx.fillRect(0, 0, w, barH);
    ctx.fillRect(0, h - barH, w, barH);

    const titleScale = t < 0.2 ? 1.24 - (t / 0.2) * 0.24 : 1;
    labelWrap.style.opacity = String(alpha);
    labelWrap.style.transform = `scale(${titleScale.toFixed(3)})`;
    ctx.restore();
  }

  function dispose(): void {
    forceClose();
    root.removeEventListener('pointerdown', handlePointerDown);
    root.remove();
  }

  return { play, update, isActive: () => active, skip, forceClose, dispose };
}
