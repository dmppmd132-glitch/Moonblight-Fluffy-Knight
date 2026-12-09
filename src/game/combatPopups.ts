import * as THREE from 'three';

export type CombatPopupVariant = 'normal' | 'crit' | 'ult' | 'shield' | 'break';

interface PopupItem {
  el: HTMLDivElement;
  active: boolean;
  age: number;
  duration: number;
  wx: number;
  wy: number;
  wz: number;
  vy: number;
  gravity: number;
  offsetX: number;
  offsetY: number;
  baseScale: number;
  peakScale: number;
}

const POOL_SIZE = 36;
const pool: PopupItem[] = [];
const projVec = new THREE.Vector3();
let layerEl: HTMLElement | null = null;
let initialized = false;
let spawnCounter = 0;

function resetPopupItem(item: PopupItem): void {
  item.active = false;
  item.age = 0;
  item.el.style.opacity = '0';
  item.el.style.visibility = 'hidden';
  item.el.style.transform = 'translate3d(-9999px, -9999px, 0) scale(0.8)';
}

export function initCombatPopups(): void {
  const host = document.getElementById('damage-popup-layer');
  if (!host) return;
  if (initialized && layerEl === host) {
    clearCombatPopups();
    return;
  }

  layerEl = host;
  host.innerHTML = '';
  pool.length = 0;

  for (let i = 0; i < POOL_SIZE; i++) {
    const el = document.createElement('div');
    el.className = 'dmg-popup normal';
    el.style.opacity = '0';
    el.style.visibility = 'hidden';
    el.style.transform = 'translate3d(-9999px, -9999px, 0) scale(0.8)';
    host.appendChild(el);
    pool.push({
      el,
      active: false,
      age: 0,
      duration: 0.72,
      wx: 0,
      wy: 0,
      wz: 0,
      vy: 2.0,
      gravity: 4.5,
      offsetX: 0,
      offsetY: 0,
      baseScale: 1,
      peakScale: 1.15,
    });
  }
  initialized = true;
}

export function clearCombatPopups(): void {
  for (let i = 0; i < pool.length; i++) {
    resetPopupItem(pool[i]);
  }
}

export function disposeCombatPopups(): void {
  clearCombatPopups();
  if (layerEl) {
    layerEl.innerHTML = '';
  }
  pool.length = 0;
  layerEl = null;
  initialized = false;
}

function acquirePopup(): PopupItem | null {
  if (!initialized || pool.length === 0) return null;
  let oldest: PopupItem = pool[0];
  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p.active) return p;
    if (p.age > oldest.age) oldest = p;
  }
  return oldest;
}

export function spawnDamagePopup(
  x: number,
  y: number,
  z: number,
  damage: number,
  variant: CombatPopupVariant = 'normal',
): void {
  const item = acquirePopup();
  if (!item) return;

  const val = Math.max(1, Math.round(damage));
  spawnCounter = (spawnCounter + 1) % 7;
  const spreadAngle = ((spawnCounter - 3) / 3) * 26;

  item.active = true;
  item.age = 0;
  item.el.style.visibility = 'visible';
  item.wx = x + (Math.random() - 0.5) * 0.42;
  item.wy = y;
  item.wz = z + (Math.random() - 0.5) * 0.42;
  item.offsetX = spreadAngle + (Math.random() - 0.5) * 8;
  item.offsetY = variant === 'crit' ? -10 : variant === 'ult' ? -6 : 0;

  if (variant === 'crit') {
    item.duration = 0.88;
    item.vy = 2.85;
    item.gravity = 5.4;
    item.baseScale = 1.14;
    item.peakScale = 1.56;
    item.el.className = 'dmg-popup crit';
    item.el.textContent = `⚡ ${val}`;
  } else if (variant === 'ult') {
    item.duration = 0.82;
    item.vy = 2.55;
    item.gravity = 5.0;
    item.baseScale = 1.06;
    item.peakScale = 1.4;
    item.el.className = 'dmg-popup ult';
    item.el.textContent = `${val}`;
  } else if (variant === 'shield') {
    item.duration = 0.62;
    item.vy = 1.7;
    item.gravity = 4.2;
    item.baseScale = 0.92;
    item.peakScale = 1.05;
    item.el.className = 'dmg-popup shield';
    item.el.textContent = `${val}`;
  } else {
    item.duration = 0.68;
    item.vy = 2.05;
    item.gravity = 4.6;
    item.baseScale = 0.98;
    item.peakScale = 1.18;
    item.el.className = 'dmg-popup normal';
    item.el.textContent = `${val}`;
  }
}

export function spawnBreakPopup(
  x: number,
  y: number,
  z: number,
  label = '💥 破防 BREAK'
): void {
  const item = acquirePopup();
  if (!item) return;

  item.active = true;
  item.age = 0;
  item.duration = 1.05;
  item.wx = x;
  item.wy = y + 0.35;
  item.wz = z;
  item.vy = 2.6;
  item.gravity = 3.8;
  item.offsetX = 0;
  item.offsetY = -22;
  item.baseScale = 1.08;
  item.peakScale = 1.48;
  item.el.style.visibility = 'visible';
  item.el.className = 'dmg-popup break';
  item.el.textContent = label;
}

export function updateCombatPopups(dt: number, camera: THREE.Camera): void {
  if (!initialized || pool.length === 0) return;
  const w = window.innerWidth;
  const h = window.innerHeight;

  for (let i = 0; i < pool.length; i++) {
    const p = pool[i];
    if (!p.active) continue;

    p.age += dt;
    if (p.age >= p.duration) {
      resetPopupItem(p);
      continue;
    }

    p.wy += p.vy * dt;
    p.vy -= p.gravity * dt;

    projVec.set(p.wx, p.wy, p.wz).project(camera);
    if (projVec.z < -1 || projVec.z > 1) {
      p.el.style.opacity = '0';
      continue;
    }

    const sx = (projVec.x * 0.5 + 0.5) * w + p.offsetX;
    const sy = (-projVec.y * 0.5 + 0.5) * h + p.offsetY;
    const t = p.age / p.duration;

    // Fast elastic pop-in during first 16% of lifetime, then settle to baseScale
    let scale = p.baseScale;
    if (t < 0.16) {
      const k = t / 0.16;
      const easeOut = 1 - (1 - k) * (1 - k);
      scale = 0.72 + (p.peakScale - 0.72) * easeOut;
    } else if (t < 0.34) {
      const k = (t - 0.16) / 0.18;
      scale = p.peakScale + (p.baseScale - p.peakScale) * k;
    }

    const opacity = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
    p.el.style.opacity = opacity.toFixed(2);
    p.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(3)})`;
  }
}
