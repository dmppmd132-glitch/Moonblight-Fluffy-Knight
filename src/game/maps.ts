import type { BossType } from './boss';
import type { BattlefieldLevelConfig } from './levelTypes';
import {
  STAGE2_CRIMSON_MIRE_EXPANSION,
  STAGE3_ABYSSAL_THRONE_EXPANSION,
} from './stageOutpostConfigs';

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
  bossHpMultiplier?: number;
  bossDamageMultiplier?: number;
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
    shardDropMultiplier: 1.2,
    bossType: 'warden',
    bossHpMultiplier: 0.68,
    bossDamageMultiplier: 0.85,
    bossSpawnPosition: { x: 0, y: 9, z: -72 },
  },
  crimson_mire: {
    id: 'crimson_mire',
    name: '猩紅腐化沼澤',
    subtitle: 'Crimson Mire',
    description: '被赤紅蝕氣染透的沉淪石澤，腐化水晶令盤踞的怪物更加狂暴凶猛。',
    unlockCost: 35,
    fogColor: 0x1c0a12,
    fogDensity: 0.036,
    ambientColor: 0x361422,
    moonlightColor: 0xfda4af,
    floorColor: 0x8f4e5c,
    crystalColor: 0xf43f5e,
    enemyCount: 4,
    enemyHpMultiplier: 1.6,
    shardDropMultiplier: 2.2,
    bossType: 'direwolf',
    bossSpawnPosition: STAGE2_CRIMSON_MIRE_EXPANSION.bossSpawnPosition,
  },
  abyssal_throne: {
    id: 'abyssal_throne',
    name: '月蝕浮空遺蹟',
    subtitle: 'Eclipse Sky Ruins',
    description: '碎裂白石神殿懸浮於日蝕星海之上，以共鳴光波召喚月光之橋，或乘風滑翔奇襲精銳月影劍衛。',
    unlockCost: 90,
    fogColor: 0x070a17,
    fogDensity: 0.0085,
    ambientColor: 0x1e2948,
    moonlightColor: 0xdbeafe,
    floorColor: 0xe2e8f0,
    crystalColor: 0x38bdf8,
    enemyCount: 6,
    enemyHpMultiplier: 2.35,
    shardDropMultiplier: 3.6,
    bossType: 'executioner',
    bossSpawnPosition: STAGE3_ABYSSAL_THRONE_EXPANSION.bossSpawnPosition,
  },
};

export const MAP_LIST: MapConfig[] = [
  MAP_CONFIGS.moonlight_ruins,
  MAP_CONFIGS.crimson_mire,
  MAP_CONFIGS.abyssal_throne,
];

export const BATTLEFIELD_LEVEL_CONFIGS: Record<MapId, BattlefieldLevelConfig> = {
  moonlight_ruins: {
    ...MAP_CONFIGS.moonlight_ruins,
    outposts: [
      {
        id: 'vanguard_post',
        name: '前哨哨站 · 月門守望',
        position: { x: 0, y: 4, z: 21 },
        captureRadius: 10.5,
        triggerRadius: 13.5,
        initialOwner: 'enemy',
        baseCaptureRate: 9.5,
        killAccelerationMult: 1.55,
        killProgressBonus: 28,
        guardWave: {
          guardCount: 3,
          spawnRadius: 7.2,
          eliteArchetype: 'dasher',
        },
        effects: {
          suppressSpawnIds: ['moonlight_ruins_vanguard_reinforce'],
          unlockZoneIds: ['mid_relay_gate'],
          frontlineAdvance: 34,
          advanceFrontlineTo: 'tier2_relay_front',
          frontlineTier: 1,
          healAmount: 30,
          awakeningGain: 5.5,
        },
      },
      {
        id: 'supply_relay',
        name: '中繼補給陣地 · 星象迴廊',
        position: { x: 35, y: 4, z: 12 },
        captureRadius: 13.5,
        triggerRadius: 15.5,
        initialOwner: 'enemy',
        baseCaptureRate: 8.5,
        killAccelerationMult: 1.55,
        killProgressBonus: 26,
        guardWave: {
          guardCount: 4,
          spawnRadius: 8.5,
          eliteArchetype: 'slammer',
        },
        effects: {
          suppressSpawnIds: ['moonlight_ruins_supply_reinforce'],
          unlockZoneIds: ['altar_outpost_gate'],
          frontlineAdvance: 33,
          advanceFrontlineTo: 'tier2_shortcut_front',
          frontlineTier: 2,
          healAmount: 35,
          awakeningGain: 6.5,
        },
      },
      {
        id: 'eclipse_altar_post',
        name: '月蝕祭壇前哨 · 神殿門庭',
        position: { x: 0, y: 9, z: -41 },
        captureRadius: 10.5,
        triggerRadius: 12.5,
        initialOwner: 'enemy',
        baseCaptureRate: 7.8,
        killAccelerationMult: 1.65,
        killProgressBonus: 24,
        guardWave: {
          guardCount: 4,
          spawnRadius: 7.5,
          eliteArchetype: 'shielded',
        },
        effects: {
          suppressSpawnIds: ['moonlight_ruins_altar_reinforce'],
          unlockZoneIds: ['sanctum_boss_gate'],
          frontlineAdvance: 33,
          advanceFrontlineTo: 'tier3_sanctum_front',
          frontlineTier: 3,
          healAmount: 40,
          awakeningGain: 8.0,
        },
      },
    ],
    maxFrontline: 100,
    initialFrontlineId: 'tier1_entry_front',
    frontlineStages: [
      { id: 'tier1_entry_front', tier: 0, label: '第一層 · 水鏡前哨線', advanceThresholdZ: 45 },
      { id: 'tier2_relay_front', tier: 1, label: '第二層 · 東翼中繼戰線', advanceThresholdZ: 12 },
      { id: 'tier2_shortcut_front', tier: 2, label: '星象捷徑 · 北上突破線', advanceThresholdZ: -12 },
      { id: 'tier3_sanctum_front', tier: 3, label: '第三層 · 月神殿決戰線', advanceThresholdZ: -52 },
    ],
    reinforcementZones: [
      {
        id: 'moonlight_ruins_vanguard_reinforce',
        name: '月門前哨增援區',
        center: { x: 0, y: 4, z: 21 },
        radius: 22,
        spawnTags: ['vanguard_post', 'vanguard_patrol'],
      },
      {
        id: 'moonlight_ruins_supply_reinforce',
        name: '星象中繼增援區',
        center: { x: 35, y: 4, z: 12 },
        radius: 23,
        spawnTags: ['supply_relay', 'supply_patrol'],
      },
      {
        id: 'moonlight_ruins_altar_reinforce',
        name: '祭壇前哨增援區',
        center: { x: 0, y: 9, z: -41 },
        radius: 22,
        spawnTags: ['eclipse_altar_post', 'altar_patrol'],
      },
    ],
    unlockableZones: [
      {
        id: 'mid_relay_gate',
        name: '東翼中繼陣地屏障',
        kind: 'bridge',
        requiredOutpostIds: ['vanguard_post'],
      },
      {
        id: 'altar_outpost_gate',
        name: '北側神橋捷徑屏障',
        kind: 'shortcut',
        requiredOutpostIds: ['vanguard_post', 'supply_relay'],
      },
      {
        id: 'sanctum_boss_gate',
        name: '第三層神殿首領封印',
        kind: 'gate',
        requiredOutpostIds: ['vanguard_post', 'supply_relay', 'eclipse_altar_post'],
      },
    ],
  },
  crimson_mire: {
    ...MAP_CONFIGS.crimson_mire,
    outposts: STAGE2_CRIMSON_MIRE_EXPANSION.outposts,
    maxFrontline: STAGE2_CRIMSON_MIRE_EXPANSION.maxFrontline,
    initialFrontlineId: STAGE2_CRIMSON_MIRE_EXPANSION.initialFrontlineId,
    frontlineStages: STAGE2_CRIMSON_MIRE_EXPANSION.frontlineStages,
    reinforcementZones: STAGE2_CRIMSON_MIRE_EXPANSION.reinforcementZones,
    unlockableZones: STAGE2_CRIMSON_MIRE_EXPANSION.unlockableZones,
  },
  abyssal_throne: {
    ...MAP_CONFIGS.abyssal_throne,
    outposts: STAGE3_ABYSSAL_THRONE_EXPANSION.outposts,
    maxFrontline: STAGE3_ABYSSAL_THRONE_EXPANSION.maxFrontline,
    initialFrontlineId: STAGE3_ABYSSAL_THRONE_EXPANSION.initialFrontlineId,
    frontlineStages: STAGE3_ABYSSAL_THRONE_EXPANSION.frontlineStages,
    reinforcementZones: STAGE3_ABYSSAL_THRONE_EXPANSION.reinforcementZones,
    unlockableZones: STAGE3_ABYSSAL_THRONE_EXPANSION.unlockableZones,
  },
};

export function getBattlefieldLevelConfig(mapId: MapId): BattlefieldLevelConfig {
  return BATTLEFIELD_LEVEL_CONFIGS[mapId];
}
