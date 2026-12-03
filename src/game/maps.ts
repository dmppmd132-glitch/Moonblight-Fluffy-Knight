import type { BossType } from './boss';

export type MapId = 'moonlight_ruins' | 'crimson_mire' | 'abyssal_throne';

export interface MapConfig {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  unlockCost: number;
  fogColor: number;
  fogDensity: number;
  ambientColor: number;
  moonlightColor: number;
  floorColor: number;
  crystalColor: number;
  enemyCount: number;
  enemyHpMultiplier: number;
  shardDropMultiplier: number;
  bossType: BossType;
  bossSpawnPosition: { x: number; y: number; z: number };
}

export const MAP_CONFIGS: Record<MapId, MapConfig> = {
  moonlight_ruins: {
    id: 'moonlight_ruins',
    name: '迷霧月光遺跡',
    subtitle: 'Moonlight Ruins',
    description: '冷冽月光與青藍符文流淌的古老石砌祭壇，適合初入迷霧的絨毛騎士試煉。',
    unlockCost: 0,
    fogColor: 0x090d16,
    fogDensity: 0.031,
    ambientColor: 0x192033,
    moonlightColor: 0xaec8ff,
    floorColor: 0xcad4e6,
    crystalColor: 0x38bdf8,
    enemyCount: 3,
    enemyHpMultiplier: 1.0,
    shardDropMultiplier: 1.0,
    bossType: 'direwolf',
    bossSpawnPosition: { x: 0, y: 9, z: -56 },
  },
  crimson_mire: {
    id: 'crimson_mire',
    name: '猩紅腐化沼澤',
    subtitle: 'Crimson Mire',
    description: '被赤紅蝕氣染透的沉淪石澤，腐化水晶令盤踞的怪物更加狂暴凶猛。',
    unlockCost: 40,
    fogColor: 0x1c0a12,
    fogDensity: 0.036,
    ambientColor: 0x361422,
    moonlightColor: 0xfda4af,
    floorColor: 0x8f4e5c,
    crystalColor: 0xf43f5e,
    enemyCount: 4,
    enemyHpMultiplier: 1.6,
    shardDropMultiplier: 2.0,
    bossType: 'executioner',
    bossSpawnPosition: { x: 0, y: 9, z: -56 },
  },
  abyssal_throne: {
    id: 'abyssal_throne',
    name: '深淵日蝕王座',
    subtitle: 'Abyssal Throne',
    description: '黑金濃霧壓境的日蝕終焉殿堂，高階精銳黑蝕衛士守衛著豐沛的微光礦脈。',
    unlockCost: 100,
    fogColor: 0x120f08,
    fogDensity: 0.04,
    ambientColor: 0x2d2312,
    moonlightColor: 0xfcd34d,
    floorColor: 0x9c8258,
    crystalColor: 0xf59e0b,
    enemyCount: 5,
    enemyHpMultiplier: 2.5,
    shardDropMultiplier: 3.5,
    bossType: 'warden',
    bossSpawnPosition: { x: 0, y: 9, z: -56 },
  },
};

export const MAP_LIST: MapConfig[] = [
  MAP_CONFIGS.moonlight_ruins,
  MAP_CONFIGS.crimson_mire,
  MAP_CONFIGS.abyssal_throne,
];
