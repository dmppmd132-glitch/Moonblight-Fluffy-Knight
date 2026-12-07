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
    name: '月蝕浮空遺蹟',
    subtitle: 'Eclipse Sky Ruins',
    description: '碎裂白石神殿懸浮於日蝕星海之上，以共鳴光波召喚月光之橋，或乘風滑翔奇襲精銳月影劍衛。',
    unlockCost: 100,
    fogColor: 0x070a17,
    fogDensity: 0.0085,
    ambientColor: 0x1e2948,
    moonlightColor: 0xdbeafe,
    floorColor: 0xe2e8f0,
    crystalColor: 0x38bdf8,
    enemyCount: 6,
    enemyHpMultiplier: 2.35,
    shardDropMultiplier: 3.5,
    bossType: 'warden',
    bossSpawnPosition: { x: 0, y: 2, z: -52 },
  },
};

export const MAP_LIST: MapConfig[] = [
  MAP_CONFIGS.moonlight_ruins,
  MAP_CONFIGS.crimson_mire,
  MAP_CONFIGS.abyssal_throne,
];
