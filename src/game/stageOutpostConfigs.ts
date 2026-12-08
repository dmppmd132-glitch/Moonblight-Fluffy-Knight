import type { EnemyArchetype } from './enemies';
import type {
  FrontlineStageConfig,
  OutpostConfig,
  ReinforcementZoneConfig,
  UnlockableZoneConfig,
  Vec3Like,
} from './levelTypes';
import type { BarrierSpec } from './outpostVisuals';

export interface StageEnemyPlacement {
  readonly x: number;
  readonly z: number;
  readonly archetype: EnemyArchetype;
  readonly isElite?: boolean;
}

export interface StageBattlefieldExpansion {
  readonly bossSpawnPosition: Vec3Like;
  readonly outposts: readonly OutpostConfig[];
  readonly maxFrontline: number;
  readonly initialFrontlineId: string;
  readonly frontlineStages: readonly FrontlineStageConfig[];
  readonly reinforcementZones: readonly ReinforcementZoneConfig[];
  readonly unlockableZones: readonly UnlockableZoneConfig[];
  readonly barriers: readonly BarrierSpec[];
  readonly pathSpawnPoints: ReadonlyArray<[number, number]>;
  readonly cliffPlacements: readonly StageEnemyPlacement[];
}

/**
 * 第二關《猩紅腐化沼澤》3 據點階梯推進配置：
 * - 據點 1：中層中央血門前哨 (0, 4, 21) → 解鎖西側血祠屏障、抑制前哨增援
 * - 據點 2：西翼朱紅血祠據點 (-35, 4, 12) → 解鎖西北腐沼捷徑與神橋屏障、抑制西翼增援
 * - 據點 3：第三層血蝕斷罪祭壇 (0, 9, -41) → 解除北側刑場封印、召喚血蝕劊子手 (0, 9, -72)
 */
export const STAGE2_CRIMSON_MIRE_EXPANSION: StageBattlefieldExpansion = {
  bossSpawnPosition: { x: 0, y: 9, z: -72 },
  outposts: [
    {
      id: 'mire_vanguard_post',
      name: '腐沼血門前哨 · 中樞哨塔',
      position: { x: 0, y: 4, z: 21 },
      captureRadius: 10.5,
      triggerRadius: 13.5,
      initialOwner: 'enemy',
      baseCaptureRate: 8.0,
      killAccelerationMult: 1.5,
      killProgressBonus: 25,
      guardWave: {
        guardCount: 4,
        spawnRadius: 7.4,
        eliteArchetype: 'dasher',
      },
      effects: {
        suppressSpawnIds: ['crimson_mire_vanguard_reinforce'],
        unlockZoneIds: ['mire_west_gate'],
        frontlineAdvance: 34,
        advanceFrontlineTo: 'tier2_west_front',
        frontlineTier: 1,
        healAmount: 25,
        awakeningGain: 5.0,
      },
    },
    {
      id: 'west_torii_mire',
      name: '朱紅血祠據點 · 腐化神社',
      position: { x: -35, y: 4, z: 12 },
      captureRadius: 13.5,
      triggerRadius: 15.5,
      initialOwner: 'enemy',
      baseCaptureRate: 7.0,
      killAccelerationMult: 1.5,
      killProgressBonus: 23,
      guardWave: {
        guardCount: 4,
        spawnRadius: 8.5,
        eliteArchetype: 'slammer',
      },
      effects: {
        suppressSpawnIds: ['crimson_mire_west_reinforce'],
        unlockZoneIds: ['mire_north_bridge_gate'],
        frontlineAdvance: 33,
        advanceFrontlineTo: 'tier2_causeway_front',
        frontlineTier: 2,
        healAmount: 30,
        awakeningGain: 6.0,
      },
    },
    {
      id: 'mire_altar_post',
      name: '血蝕斷罪祭壇 · 刑場門庭',
      position: { x: 0, y: 9, z: -41 },
      captureRadius: 10.5,
      triggerRadius: 12.5,
      initialOwner: 'enemy',
      baseCaptureRate: 6.5,
      killAccelerationMult: 1.6,
      killProgressBonus: 22,
      guardWave: {
        guardCount: 4,
        spawnRadius: 7.6,
        eliteArchetype: 'shielded',
      },
      effects: {
        suppressSpawnIds: ['crimson_mire_altar_reinforce'],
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
    { id: 'tier1_entry_front', tier: 0, label: '第一層 · 猩紅澤畔前線', advanceThresholdZ: 45 },
    { id: 'tier2_west_front', tier: 1, label: '第二層 · 西翼血祠突破線', advanceThresholdZ: 12 },
    { id: 'tier2_causeway_front', tier: 2, label: '西北捷徑 · 神橋推進線', advanceThresholdZ: -12 },
    { id: 'tier3_sanctum_front', tier: 3, label: '第三層 · 猩紅刑場決戰線', advanceThresholdZ: -52 },
  ],
  reinforcementZones: [
    {
      id: 'crimson_mire_vanguard_reinforce',
      name: '中樞血門增援區',
      center: { x: 0, y: 4, z: 21 },
      radius: 22,
      spawnTags: ['mire_vanguard_post', 'mire_vanguard_patrol'],
    },
    {
      id: 'crimson_mire_west_reinforce',
      name: '朱紅血祠增援區',
      center: { x: -35, y: 4, z: 12 },
      radius: 23,
      spawnTags: ['west_torii_mire', 'mire_west_patrol'],
    },
    {
      id: 'crimson_mire_altar_reinforce',
      name: '刑場門庭增援區',
      center: { x: 0, y: 9, z: -41 },
      radius: 22,
      spawnTags: ['mire_altar_post', 'mire_altar_patrol'],
    },
  ],
  unlockableZones: [
    {
      id: 'mire_west_gate',
      name: '西翼朱紅血祠能量屏障',
      kind: 'bridge',
      requiredOutpostIds: ['mire_vanguard_post'],
    },
    {
      id: 'mire_north_bridge_gate',
      name: '西北捷徑與神橋封印',
      kind: 'shortcut',
      requiredOutpostIds: ['mire_vanguard_post', 'west_torii_mire'],
    },
    {
      id: 'sanctum_boss_gate',
      name: '第三層猩紅刑場首領封印',
      kind: 'gate',
      requiredOutpostIds: ['mire_vanguard_post', 'west_torii_mire', 'mire_altar_post'],
    },
  ],
  barriers: [
    { zoneId: 'mire_west_gate', x: -15.2, y: 4, z: 12, width: 16.2, height: 3.6, yaw: Math.PI / 2 },
    { zoneId: 'mire_west_gate', x: -16.2, y: 4, z: 28.0, width: 9.8, height: 3.6, yaw: Math.PI / 2 },
    { zoneId: 'mire_north_bridge_gate', x: -27.0, y: 4, z: 1.8, width: 23.5, height: 3.6, yaw: 0 },
    { zoneId: 'mire_north_bridge_gate', x: -16.2, y: 4, z: -2.5, width: 13.0, height: 3.6, yaw: Math.PI / 2 },
    { zoneId: 'mire_north_bridge_gate', x: 0, y: 4, z: -4.5, width: 15.2, height: 3.6, yaw: 0 },
    { zoneId: 'sanctum_boss_gate', x: 0, y: 9, z: -50.8, width: 24.0, height: 3.8, yaw: 0 },
  ],
  pathSpawnPoints: [
    [-3.8, 56.0],
    [3.8, 56.0],
    [26.5, 42.0],
    [0.0, 14.0],
    [-7.5, 22.0],
    [-27.0, 28.0],
    [-27.0, 12.0],
    [-39.0, 14.0],
    [-26.0, -39.0],
    [0.0, -35.0],
  ],
  cliffPlacements: [
    { x: -4.5, z: 43.0, archetype: 'dasher' },
    { x: 26.5, z: 24.0, archetype: 'dasher' },
    { x: 24.0, z: 12.0, archetype: 'ranged' },
    { x: 30.0, z: 12.0, archetype: 'shielded', isElite: true },
    { x: -27.0, z: 28.0, archetype: 'ranged' },
    { x: -24.0, z: -4.5, archetype: 'ranged' },
    { x: -26.0, z: -38.0, archetype: 'shielded' },
    { x: 0.0, z: -18.0, archetype: 'dasher' },
    { x: -4.2, z: -26.0, archetype: 'shielded' },
  ],
};

/**
 * 第三關《月蝕浮空遺蹟》4 據點立體浮空戰場配置：
 * - 據點 1：中央雙翼神殿樞紐 (0, 1.0, 14.0) → 解鎖東西翼浮台入口、抑制中樞增援
 * - 據點 2：西翼碎月高台 (-32.5, 2.8, 12.0) → 抑制西翼增援、聯動解鎖北側斷橋
 * - 據點 3：東翼星環高台 (32.5, 2.8, 12.0) → 抑制東翼增援、聯動解鎖北側斷橋
 * - 據點 4：月蝕終焉前哨 (0, 2.0, -33.5) → 解除最終聖壇封印、召喚蒼白聖女 (0, 2.0, -65)
 */
export const STAGE3_ABYSSAL_THRONE_EXPANSION: StageBattlefieldExpansion = {
  bossSpawnPosition: { x: 0, y: 2, z: -65 },
  outposts: [
    {
      id: 'sky_central_gate',
      name: '星海樞紐 · 雙翼門庭',
      position: { x: 0, y: 1.0, z: 14.0 },
      captureRadius: 11.5,
      triggerRadius: 14.5,
      initialOwner: 'enemy',
      baseCaptureRate: 7.5,
      killAccelerationMult: 1.6,
      killProgressBonus: 24,
      guardWave: {
        guardCount: 4,
        spawnRadius: 8.2,
        eliteArchetype: 'shielded',
      },
      effects: {
        suppressSpawnIds: ['abyssal_throne_central_reinforce'],
        unlockZoneIds: ['sky_wings_gate'],
        frontlineAdvance: 25,
        advanceFrontlineTo: 'tier2_wings_open',
        frontlineTier: 1,
        healAmount: 25,
        awakeningGain: 5.5,
      },
    },
    {
      id: 'west_torii',
      name: '西翼碎月高台',
      position: { x: -32.5, y: 2.8, z: 12.0 },
      captureRadius: 13.0,
      triggerRadius: 15.0,
      initialOwner: 'enemy',
      baseCaptureRate: 6.2,
      killAccelerationMult: 1.6,
      killProgressBonus: 22,
      guardWave: {
        guardCount: 4,
        spawnRadius: 8.0,
        eliteArchetype: 'blademaster',
      },
      effects: {
        suppressSpawnIds: ['abyssal_throne_west_wing_reinforce'],
        unlockZoneIds: ['west_sky_bridge_seal'],
        frontlineAdvance: 25,
        advanceFrontlineTo: 'tier2_wing_front',
        frontlineTier: 2,
        healAmount: 25,
        awakeningGain: 6.0,
      },
    },
    {
      id: 'east_observatory',
      name: '東翼星環高台',
      position: { x: 32.5, y: 2.8, z: 12.0 },
      captureRadius: 13.0,
      triggerRadius: 15.0,
      initialOwner: 'enemy',
      baseCaptureRate: 6.2,
      killAccelerationMult: 1.6,
      killProgressBonus: 22,
      guardWave: {
        guardCount: 4,
        spawnRadius: 8.0,
        eliteArchetype: 'blademaster',
      },
      effects: {
        suppressSpawnIds: ['abyssal_throne_east_wing_reinforce'],
        unlockZoneIds: ['east_sky_bridge_seal'],
        frontlineAdvance: 25,
        advanceFrontlineTo: 'tier2_wing_front',
        frontlineTier: 2,
        healAmount: 25,
        awakeningGain: 6.0,
      },
    },
    {
      id: 'sky_altar_gatehouse',
      name: '月蝕終焉前哨 · 聖壇門關',
      position: { x: 0, y: 2.0, z: -33.5 },
      captureRadius: 11.5,
      triggerRadius: 14.0,
      initialOwner: 'enemy',
      baseCaptureRate: 6.0,
      killAccelerationMult: 1.7,
      killProgressBonus: 20,
      guardWave: {
        guardCount: 5,
        spawnRadius: 8.0,
        eliteArchetype: 'blademaster',
      },
      effects: {
        suppressSpawnIds: ['abyssal_throne_altar_reinforce'],
        unlockZoneIds: ['sanctum_boss_gate'],
        frontlineAdvance: 25,
        advanceFrontlineTo: 'tier3_sanctum_front',
        frontlineTier: 3,
        healAmount: 35,
        awakeningGain: 8.0,
      },
    },
  ],
  maxFrontline: 100,
  initialFrontlineId: 'tier1_entry_front',
  frontlineStages: [
    { id: 'tier1_entry_front', tier: 0, label: '星海浮石 · 南側前庭線', advanceThresholdZ: 45 },
    { id: 'tier2_wings_open', tier: 1, label: '雙翼樞紐 · 側翼突襲線', advanceThresholdZ: 14 },
    { id: 'tier2_wing_front', tier: 2, label: '星環渡橋 · 北境突破線', advanceThresholdZ: -12 },
    { id: 'tier3_sanctum_front', tier: 3, label: '月蝕終焉聖壇 · 最終決戰', advanceThresholdZ: -45 },
  ],
  reinforcementZones: [
    {
      id: 'abyssal_throne_central_reinforce',
      name: '中央浮島樞紐增援區',
      center: { x: 0, y: 1.0, z: 14.0 },
      radius: 20,
      spawnTags: ['sky_central_gate', 'sky_central_patrol'],
    },
    {
      id: 'abyssal_throne_west_wing_reinforce',
      name: '西翼浮台增援區',
      center: { x: -32.5, y: 2.8, z: 12.0 },
      radius: 17,
      spawnTags: ['west_torii'],
    },
    {
      id: 'abyssal_throne_east_wing_reinforce',
      name: '東翼浮台增援區',
      center: { x: 32.5, y: 2.8, z: 12.0 },
      radius: 17,
      spawnTags: ['east_observatory'],
    },
    {
      id: 'abyssal_throne_altar_reinforce',
      name: '終焉前哨增援區',
      center: { x: 0, y: 2.0, z: -33.5 },
      radius: 16,
      spawnTags: ['sky_altar_gatehouse'],
    },
  ],
  unlockableZones: [
    {
      id: 'sky_wings_gate',
      name: '雙翼碎月高台能量屏障',
      kind: 'bridge',
      requiredOutpostIds: ['sky_central_gate'],
    },
    {
      id: 'sky_north_approach_gate',
      name: '北側終焉光橋結界',
      kind: 'bridge',
      requiredOutpostIds: ['sky_central_gate', 'west_torii', 'east_observatory'],
    },
    {
      id: 'sanctum_boss_gate',
      name: '月蝕終焉聖壇封印',
      kind: 'altar',
      requiredOutpostIds: [
        'sky_central_gate',
        'west_torii',
        'east_observatory',
        'sky_altar_gatehouse',
      ],
    },
  ],
  barriers: [
    { zoneId: 'sky_wings_gate', x: -16.8, y: 1.0, z: 12.0, width: 10.6, height: 3.8, yaw: Math.PI / 2 },
    { zoneId: 'sky_wings_gate', x: 16.8, y: 1.0, z: 12.0, width: 10.6, height: 3.8, yaw: Math.PI / 2 },
    { zoneId: 'sky_wings_gate', x: -18.0, y: 1.0, z: -5.5, width: 8.6, height: 3.8, yaw: Math.PI / 2 },
    { zoneId: 'sky_wings_gate', x: 18.0, y: 1.0, z: -5.5, width: 8.6, height: 3.8, yaw: Math.PI / 2 },
    { zoneId: 'sky_north_approach_gate', x: 0, y: 1.0, z: -3.8, width: 14.0, height: 3.8, yaw: 0 },
    { zoneId: 'sky_north_approach_gate', x: -32.0, y: 2.8, z: -6.2, width: 8.2, height: 3.8, yaw: 0 },
    { zoneId: 'sky_north_approach_gate', x: 32.0, y: 2.8, z: -6.2, width: 8.2, height: 3.8, yaw: 0 },
    { zoneId: 'sanctum_boss_gate', x: 0, y: 2.0, z: -43.0, width: 17.6, height: 4.0, yaw: 0 },
  ],
  pathSpawnPoints: [
    [-4.8, 61.5],
    [4.8, 61.5],
    [-6.5, 19.5],
    [6.5, 19.5],
    [-23.0, -5.5],
    [23.0, -5.5],
    [-32.5, 16.0],
    [32.5, 16.0],
    [-32.0, -24.0],
    [32.0, -24.0],
    [-11.0, -35.0],
    [11.0, -35.0],
    [0.0, -29.0],
  ],
  cliffPlacements: [
    { x: 0.0, z: 32.5, archetype: 'shielded' },
    { x: -14.5, z: 22.0, archetype: 'dasher' },
    { x: 14.5, z: 22.0, archetype: 'dasher' },
    { x: -26.5, z: 9.5, archetype: 'ranged' },
    { x: -36.0, z: 14.5, archetype: 'ranged' },
    { x: 26.5, z: 9.5, archetype: 'ranged' },
    { x: 36.0, z: 14.5, archetype: 'ranged' },
    { x: -32.0, z: -18.0, archetype: 'ranged' },
    { x: 32.0, z: -18.0, archetype: 'ranged' },
    { x: 0.0, z: -22.5, archetype: 'shielded' },
    { x: 0.0, z: -38.5, archetype: 'blademaster', isElite: true },
  ],
};
