import * as THREE from 'three';
import type { MapId } from '../game/maps';

export type GraphicsQualityMode = 'high' | 'balanced';

export interface GraphicsQualityPreset {
  id: GraphicsQualityMode;
  label: string;
  shortLabel: string;
  maxPixelRatio: number;
  shadowMapSize: number;
  shadowType: THREE.ShadowMapType;
  toneMappingExposure: number;
  campfireEnvIntensity: number;
  combatEnvIntensity: number;
  dustOpacityScale: number;
}

export const GRAPHICS_QUALITY_PRESETS: Record<GraphicsQualityMode, GraphicsQualityPreset> = {
  high: {
    id: 'high',
    label: '高畫質',
    shortLabel: '✨ 高畫質',
    maxPixelRatio: 2,
    shadowMapSize: 1024,
    shadowType: THREE.PCFSoftShadowMap,
    toneMappingExposure: 1.12,
    campfireEnvIntensity: 0.44,
    combatEnvIntensity: 0.46,
    dustOpacityScale: 1.0,
  },
  balanced: {
    id: 'balanced',
    label: '60FPS 穩跑',
    shortLabel: '⚡ 60FPS 穩跑',
    maxPixelRatio: 1.35,
    shadowMapSize: 512,
    shadowType: THREE.PCFShadowMap,
    toneMappingExposure: 1.06,
    campfireEnvIntensity: 0.34,
    combatEnvIntensity: 0.36,
    dustOpacityScale: 0.65,
  },
};

export function isValidGraphicsQualityMode(value: unknown): value is GraphicsQualityMode {
  return value === 'high' || value === 'balanced';
}

export function getGraphicsQualityPreset(mode: GraphicsQualityMode): GraphicsQualityPreset {
  return GRAPHICS_QUALITY_PRESETS[mode] ?? GRAPHICS_QUALITY_PRESETS.high;
}

export function resolveTargetPixelRatio(
  mode: GraphicsQualityMode,
  isSoftwareGl: boolean
): number {
  if (isSoftwareGl) return 1;
  const preset = getGraphicsQualityPreset(mode);
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(dpr, preset.maxPixelRatio);
}

export function applyRendererQualitySettings(
  renderer: THREE.WebGLRenderer,
  mode: GraphicsQualityMode,
  isSoftwareGl: boolean,
  shadowLights: ReadonlyArray<THREE.DirectionalLight | THREE.PointLight | null | undefined> = []
): void {
  const preset = getGraphicsQualityPreset(mode);
  renderer.setPixelRatio(resolveTargetPixelRatio(mode, isSoftwareGl));
  renderer.toneMappingExposure = preset.toneMappingExposure;

  if (!isSoftwareGl) {
    if (renderer.shadowMap.type !== preset.shadowType) {
      renderer.shadowMap.type = preset.shadowType;
    }
    const targetShadowSize = preset.shadowMapSize;
    for (let i = 0; i < shadowLights.length; i++) {
      const light = shadowLights[i];
      if (!light || !light.castShadow) continue;
      const isPointLight = light instanceof THREE.PointLight;
      const desired = isPointLight ? Math.min(512, targetShadowSize) : targetShadowSize;
      if (light.shadow.mapSize.x !== desired || light.shadow.mapSize.y !== desired) {
        light.shadow.mapSize.set(desired, desired);
        if (light.shadow.map) {
          light.shadow.map.dispose();
          light.shadow.map = null;
        }
      }
    }
  }
}

let _cachedSoftContactShadowTex: THREE.CanvasTexture | null = null;

/**
 * 生成並快取共用柔邊徑向接地陰影貼圖（消除硬邊黑圓盤，零每幀額外開銷）
 */
export function getSoftContactShadowTexture(): THREE.CanvasTexture {
  if (_cachedSoftContactShadowTex) {
    return _cachedSoftContactShadowTex;
  }
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(3, 5, 12, 0.96)');
  grad.addColorStop(0.42, 'rgba(3, 5, 12, 0.72)');
  grad.addColorStop(0.75, 'rgba(3, 5, 12, 0.24)');
  grad.addColorStop(1.0, 'rgba(3, 5, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _cachedSoftContactShadowTex = tex;
  return tex;
}

export interface StageAtmosphereTuning {
  rimColorHex: number;
  rimIntensity: number;
  fogBlendHex: number;
  fogBlendFactor: number;
  moonBlendHex: number;
  moonBlendFactor: number;
  ambientBoost: number;
}

export function resolveStageAtmosphereTuning(
  mapId: MapId,
  temperedActive: boolean
): StageAtmosphereTuning {
  let base: StageAtmosphereTuning;
  if (mapId === 'crimson_mire') {
    base = {
      rimColorHex: 0xfb7185,
      rimIntensity: 1.32,
      fogBlendHex: 0x200814,
      fogBlendFactor: 0.18,
      moonBlendHex: 0xfda4af,
      moonBlendFactor: 0.1,
      ambientBoost: 1.0,
    };
  } else if (mapId === 'abyssal_throne') {
    base = {
      rimColorHex: 0x7dd3fc,
      rimIntensity: 1.4,
      fogBlendHex: 0x070c1c,
      fogBlendFactor: 0.12,
      moonBlendHex: 0xe0f2fe,
      moonBlendFactor: 0.12,
      ambientBoost: 1.04,
    };
  } else {
    base = {
      rimColorHex: 0x67e8f9,
      rimIntensity: 1.28,
      fogBlendHex: 0x0b1020,
      fogBlendFactor: 0.12,
      moonBlendHex: 0xbfdbfe,
      moonBlendFactor: 0.08,
      ambientBoost: 1.0,
    };
  }

  if (!temperedActive) {
    return base;
  }

  return {
    rimColorHex: 0xf43f5e,
    rimIntensity: base.rimIntensity + 0.22,
    fogBlendHex: 0x260813,
    fogBlendFactor: 0.42,
    moonBlendHex: 0xfb7185,
    moonBlendFactor: 0.28,
    ambientBoost: 0.94,
  };
}
