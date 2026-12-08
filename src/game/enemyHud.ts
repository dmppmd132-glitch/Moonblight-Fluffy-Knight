import * as THREE from 'three';

export interface EnemyHudRegisterConfig {
  isElite: boolean;
  isBlademaster?: boolean;
  hasPoiseBar: boolean;
  tagLabel?: string;
  visibleInitially?: boolean;
}

export interface EnemyHudProjectionItem {
  id: number;
  x: number;
  y: number;
  z: number;
  visible?: boolean;
}

export interface EnemyHudViewport {
  width: number;
  height: number;
  maxDistance?: number;
}

export interface EnemyHudManager {
  hasLayer: () => boolean;
  registerEnemyHud: (id: number, config: EnemyHudRegisterConfig) => void;
  syncEnemyHud: (
    id: number,
    hpRatio: number,
    poiseRatio?: number,
    staggered?: boolean
  ) => void;
  setEnemyHudHidden: (id: number, hidden: boolean) => void;
  updateEnemyHuds: (
    items: readonly EnemyHudProjectionItem[],
    camera: THREE.Camera | null,
    viewport: EnemyHudViewport
  ) => void;
  hideAll: () => void;
  removeEnemyHud: (id: number) => void;
  clear: () => void;
  dispose: () => void;
}

interface EnemyHudEntry {
  wrap: HTMLDivElement;
  hpFill: HTMLDivElement;
  poiseFill: HTMLDivElement | null;
  hidden: boolean;
  lastOpacity: string;
  lastDisplay: string;
  lastTransform: string;
  lastHpWidth: string;
  lastPoiseWidth: string;
  lastBroken: boolean;
}

const DEFAULT_MAX_HUD_DISTANCE = 48;
const OFFSCREEN_MARGIN_X = 84;
const OFFSCREEN_MARGIN_TOP = 64;
const OFFSCREEN_MARGIN_BOTTOM = 84;

const _projVec = new THREE.Vector3();

function setEntryOpacity(entry: EnemyHudEntry, opacity: string): void {
  if (entry.lastOpacity !== opacity) {
    entry.lastOpacity = opacity;
    entry.wrap.style.opacity = opacity;
  }
}

function setEntryDisplay(entry: EnemyHudEntry, display: string): void {
  if (entry.lastDisplay !== display) {
    entry.lastDisplay = display;
    entry.wrap.style.display = display;
  }
}

export function createEnemyHud(container?: HTMLElement | null): EnemyHudManager {
  const layer =
    container !== undefined
      ? container
      : typeof document !== 'undefined'
        ? document.getElementById('enemy-hud-layer')
        : null;

  const entries = new Map<number, EnemyHudEntry>();

  function removeEnemyHud(id: number): void {
    const entry = entries.get(id);
    if (!entry) return;
    if (entry.wrap.parentNode) {
      entry.wrap.parentNode.removeChild(entry.wrap);
    }
    entries.delete(id);
  }

  function registerEnemyHud(id: number, config: EnemyHudRegisterConfig): void {
    if (!layer) return;
    if (entries.has(id)) {
      removeEnemyHud(id);
    }

    const wrap = document.createElement('div');
    wrap.className = config.isElite ? 'enemy-hp-wrap is-elite' : 'enemy-hp-wrap';

    if (config.isElite) {
      const tagEl = document.createElement('div');
      tagEl.className = 'enemy-elite-tag';
      tagEl.textContent = config.tagLabel ?? (config.isBlademaster ? '⚔️ 月影劍衛' : '👑 小隊長');
      wrap.appendChild(tagEl);
    }

    const hpTrack = document.createElement('div');
    hpTrack.className = 'enemy-hp-track';
    const hpFill = document.createElement('div');
    hpFill.className = 'enemy-hp-fill';
    hpTrack.appendChild(hpFill);
    wrap.appendChild(hpTrack);

    let poiseFill: HTMLDivElement | null = null;
    if (config.hasPoiseBar) {
      const poiseTrack = document.createElement('div');
      poiseTrack.className = 'enemy-poise-track';
      poiseFill = document.createElement('div');
      poiseFill.className = 'enemy-poise-fill';
      poiseTrack.appendChild(poiseFill);
      wrap.appendChild(poiseTrack);
    }

    const initialOpacity = config.visibleInitially ? '1' : '0';
    wrap.style.opacity = initialOpacity;
    layer.appendChild(wrap);

    entries.set(id, {
      wrap,
      hpFill,
      poiseFill,
      hidden: false,
      lastOpacity: initialOpacity,
      lastDisplay: '',
      lastTransform: '',
      lastHpWidth: '100.0%',
      lastPoiseWidth: '100.0%',
      lastBroken: false,
    });
  }

  function syncEnemyHud(
    id: number,
    hpRatio: number,
    poiseRatio?: number,
    staggered = false
  ): void {
    const entry = entries.get(id);
    if (!entry) return;

    const clampedHp = Math.max(0, Math.min(1, hpRatio));
    const hpWidth = `${(clampedHp * 100).toFixed(1)}%`;
    if (entry.lastHpWidth !== hpWidth) {
      entry.lastHpWidth = hpWidth;
      entry.hpFill.style.width = hpWidth;
    }

    if (entry.poiseFill && poiseRatio !== undefined) {
      const clampedPoise = Math.max(0, Math.min(1, poiseRatio));
      const poiseWidth = `${(clampedPoise * 100).toFixed(1)}%`;
      if (entry.lastPoiseWidth !== poiseWidth) {
        entry.lastPoiseWidth = poiseWidth;
        entry.poiseFill.style.width = poiseWidth;
      }
      if (entry.lastBroken !== staggered) {
        entry.lastBroken = staggered;
        entry.poiseFill.classList.toggle('broken', staggered);
      }
    }
  }

  function setEnemyHudHidden(id: number, hidden: boolean): void {
    const entry = entries.get(id);
    if (!entry) return;
    entry.hidden = hidden;
    if (hidden) {
      setEntryOpacity(entry, '0');
      setEntryDisplay(entry, 'none');
    } else {
      setEntryDisplay(entry, '');
    }
  }

  function hideAll(): void {
    entries.forEach((entry) => {
      setEntryOpacity(entry, '0');
    });
  }

  function updateEnemyHuds(
    items: readonly EnemyHudProjectionItem[],
    camera: THREE.Camera | null,
    viewport: EnemyHudViewport
  ): void {
    if (!layer || entries.size === 0) return;

    if (!camera) {
      hideAll();
      return;
    }

    const width = viewport.width;
    const height = viewport.height;
    const maxDist = viewport.maxDistance ?? DEFAULT_MAX_HUD_DISTANCE;
    const maxDistSq = maxDist > 0 ? maxDist * maxDist : 0;
    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const entry = entries.get(item.id);
      if (!entry) continue;

      if (item.visible === false || entry.hidden) {
        setEntryOpacity(entry, '0');
        continue;
      }

      if (maxDistSq > 0) {
        const dx = item.x - camX;
        const dy = item.y - camY;
        const dz = item.z - camZ;
        if (dx * dx + dy * dy + dz * dz > maxDistSq) {
          setEntryOpacity(entry, '0');
          continue;
        }
      }

      _projVec.set(item.x, item.y, item.z);
      _projVec.project(camera);

      if (_projVec.z > 1 || _projVec.z < -1) {
        setEntryOpacity(entry, '0');
        continue;
      }

      const sx = (_projVec.x + 1) * 0.5 * width;
      const sy = (-_projVec.y + 1) * 0.5 * height;

      if (
        sx < -OFFSCREEN_MARGIN_X ||
        sx > width + OFFSCREEN_MARGIN_X ||
        sy < -OFFSCREEN_MARGIN_TOP ||
        sy > height + OFFSCREEN_MARGIN_BOTTOM
      ) {
        setEntryOpacity(entry, '0');
        continue;
      }

      setEntryDisplay(entry, '');
      setEntryOpacity(entry, '1');
      const transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      if (entry.lastTransform !== transform) {
        entry.lastTransform = transform;
        entry.wrap.style.transform = transform;
      }
    }
  }

  function clear(): void {
    entries.forEach((entry) => {
      if (entry.wrap.parentNode) {
        entry.wrap.parentNode.removeChild(entry.wrap);
      }
    });
    entries.clear();
  }

  return {
    hasLayer: () => layer !== null,
    registerEnemyHud,
    syncEnemyHud,
    setEnemyHudHidden,
    updateEnemyHuds,
    hideAll,
    removeEnemyHud,
    clear,
    dispose: clear,
  };
}
