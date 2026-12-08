import type { BossType } from './boss';
import type { BattlefieldLevelConfig, OutpostConfig } from './levelTypes';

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
    bossSpawnPosition: { x: 0, y: 9, z: -72 },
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

function createStandardWingOutposts(
  mapId: 'moonlight_ruins' | 'crimson_mire'
): readonly OutpostConfig[] {
  const isMire = mapId === 'crimson_mire';
  const baseRate = isMire ? 5.5 : 6.0;
  const killMult = isMire ? 1.5 : 1.4;
  const killBonus = isMire ? 22 : 24;
  const energyGain = isMire ? 5.0 : 4.5;

  return [
    {
      id: 'west_torii',
      name: '朱紅鳥居神社據點',
      position: { x: -30, y: 4, z: 12 },
      captureRadius: 17,
      triggerRadius: 15,
      initialOwner: 'enemy',
      baseCaptureRate: baseRate,
      killAccelerationMult: killMult,
      killProgressBonus: killBonus,
      guardWave: {
        guardCount: 3,
        spawnRadius: 8.0,
        eliteArchetype: 'slammer',
      },
      effects: {
        suppressSpawnIds: [`${mapId}_west_flank_reinforce`],
        unlockZoneIds: ['west_shrine_seal'],
        frontlineAdvance: 50,
        advanceFrontlineTo: 'tier2_wing_front',
        frontlineTier: 1,
        healAmount: 25,
        awakeningGain: energyGain,
      },
    },
    {
      id: 'east_observatory',
      name: '白玉星象台據點',
      position: { x: 30, y: 4, z: 12 },
      captureRadius: 17,
      triggerRadius: 15,
      initialOwner: 'enemy',
      baseCaptureRate: baseRate,
      killAccelerationMult: killMult,
      killProgressBonus: killBonus,
      guardWave: {
        guardCount: 3,
        spawnRadius: 8.0,
        eliteArchetype: 'slammer',
      },
      effects: {
        suppressSpawnIds: [`${mapId}_east_flank_reinforce`],
        unlockZoneIds: ['east_observatory_seal'],
        frontlineAdvance: 50,
        advanceFrontlineTo: 'tier3_sanctum_front',
        frontlineTier: 2,
        healAmount: 25,
        awakeningGain: energyGain,
      },
    },
  ];
}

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
        baseCaptureRate: 8.5,
        killAccelerationMult: 1.5,
        killProgressBonus: 26,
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
          healAmount: 25,
          awakeningGain: 4.5,
        },
      },
      {
        id: 'supply_relay',
        name: '中繼補給陣地 · 星象迴廊',
        position: { x: 35, y: 4, z: 12 },
        captureRadius: 13.5,
        triggerRadius: 15.5,
        initialOwner: 'enemy',
        baseCaptureRate: 7.5,
        killAccelerationMult: 1.5,
        killProgressBonus: 24,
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
          healAmount: 30,
          awakeningGain: 5.5,
        },
      },
      {
        id: 'eclipse_altar_post',
        name: '月蝕祭壇前哨 · 神殿門庭',
        position: { x: 0, y: 9, z: -41 },
        captureRadius: 10.5,
        triggerRadius: 12.5,
        initialOwner: 'enemy',
        baseCaptureRate: 6.8,
        killAccelerationMult: 1.6,
        killProgressBonus: 22,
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
          healAmount: 35,
          awakeningGain: 7.5,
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
    outposts: createStandardWingOutposts('crimson_mire'),
    maxFrontline: 100,
    initialFrontlineId: 'tier1_entry_front',
    frontlineStages: [
      { id: 'tier1_entry_front', tier: 0, label: '第一層 · 猩紅澤畔前線', advanceThresholdZ: 45 },
      { id: 'tier2_wing_front', tier: 1, label: '第二層 · 血蝕雙翼戰線', advanceThresholdZ: 12 },
      { id: 'tier3_sanctum_front', tier: 2, label: '第三層 · 猩紅刑場決戰線', advanceThresholdZ: -32 },
    ],
    reinforcementZones: [
      {
        id: 'crimson_mire_west_flank_reinforce',
        name: '西側腐化增援點',
        center: { x: -30, y: 4, z: 12 },
        radius: 19,
        spawnTags: ['west_torii'],
      },
      {
        id: 'crimson_mire_east_flank_reinforce',
        name: '東側血星增援點',
        center: { x: 30, y: 4, z: 12 },
        radius: 19,
        spawnTags: ['east_observatory'],
      },
    ],
    unlockableZones: [
      {
        id: 'sanctum_boss_gate',
        name: '第三層神殿首領封印',
        kind: 'gate',
        requiredOutpostIds: ['west_torii', 'east_observatory'],
      },
    ],
  },
  abyssal_throne: {
    ...MAP_CONFIGS.abyssal_throne,
    outposts: [
      {
        id: 'west_torii',
        name: '西翼碎月高台',
        position: { x: -29.5, y: 2.8, z: 12.0 },
        captureRadius: 12.5,
        triggerRadius: 15,
        initialOwner: 'enemy',
        baseCaptureRate: 5.0,
        killAccelerationMult: 1.6,
        killProgressBonus: 20,
        guardWave: {
          guardCount: 4,
          spawnRadius: 8.0,
          eliteArchetype: 'blademaster',
        },
        effects: {
          suppressSpawnIds: ['abyssal_throne_west_wing_reinforce'],
          unlockZoneIds: ['west_sky_bridge_seal'],
          frontlineAdvance: 50,
          advanceFrontlineTo: 'tier2_wing_front',
          frontlineTier: 1,
          healAmount: 25,
          awakeningGain: 6.0,
        },
      },
      {
        id: 'east_observatory',
        name: '東翼星環高台',
        position: { x: 29.5, y: 2.8, z: 12.0 },
        captureRadius: 12.5,
        triggerRadius: 15,
        initialOwner: 'enemy',
        baseCaptureRate: 5.0,
        killAccelerationMult: 1.6,
        killProgressBonus: 20,
        guardWave: {
          guardCount: 4,
          spawnRadius: 8.0,
          eliteArchetype: 'blademaster',
        },
        effects: {
          suppressSpawnIds: ['abyssal_throne_east_wing_reinforce'],
          unlockZoneIds: ['east_sky_bridge_seal'],
          frontlineAdvance: 50,
          advanceFrontlineTo: 'tier3_sanctum_front',
          frontlineTier: 2,
          healAmount: 25,
          awakeningGain: 6.0,
        },
      },
    ],
    maxFrontline: 100,
    initialFrontlineId: 'tier1_entry_front',
    frontlineStages: [
      { id: 'tier1_entry_front', tier: 0, label: '星海浮石前線', advanceThresholdZ: 45 },
      { id: 'tier2_wing_front', tier: 1, label: '雙翼浮台戰線', advanceThresholdZ: 12 },
      { id: 'tier3_sanctum_front', tier: 2, label: '月蝕終焉聖壇', advanceThresholdZ: -28 },
    ],
    reinforcementZones: [
      {
        id: 'abyssal_throne_west_wing_reinforce',
        name: '西翼浮台增援點',
        center: { x: -29.5, y: 2.8, z: 12.0 },
        radius: 15,
        spawnTags: ['west_torii'],
      },
      {
        id: 'abyssal_throne_east_wing_reinforce',
        name: '東翼浮台增援點',
        center: { x: 29.5, y: 2.8, z: 12.0 },
        radius: 15,
        spawnTags: ['east_observatory'],
      },
    ],
    unlockableZones: [
      {
        id: 'sanctum_boss_gate',
        name: '月蝕終焉聖壇封印',
        kind: 'altar',
        requiredOutpostIds: ['west_torii', 'east_observatory'],
      },
    ],
  },
};

export function getBattlefieldLevelConfig(mapId: MapId): BattlefieldLevelConfig {
  return BATTLEFIELD_LEVEL_CONFIGS[mapId];
}
