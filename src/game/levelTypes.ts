import type { BossType } from './boss';
import type { EnemyArchetype } from './enemies';

export type LevelId = 'moonlight_ruins' | 'crimson_mire' | 'abyssal_throne';

export type OutpostOwner = 'neutral' | 'enemy' | 'allied';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface OutpostCompletionEffects {
  /** 壓制完成後抑制的增援群組 ID 清單 */
  suppressSpawnIds: readonly string[];
  /** 壓制完成後直接解鎖的區域或通道 ID 清單 */
  unlockZoneIds: readonly string[];
  /** 壓制完成後推進的戰線推進值（累計至關卡戰線總進度） */
  frontlineAdvance: number;
  /** 壓制完成後推進的目標戰線階段 ID（可選） */
  advanceFrontlineTo?: string;
  /** 壓制完成後嘗試推進到的戰線階層索引（0 起算） */
  frontlineTier?: number;
  /** 壓制完成後回復的玩家生命值 */
  healAmount: number;
  /** 壓制完成後回復的月蝕覺醒能量（等效縮減無雙冷卻秒數） */
  awakeningGain: number;
}

export interface OutpostGuardWaveConfig {
  guardCount: number;
  spawnRadius: number;
  eliteArchetype: EnemyArchetype;
}

export interface OutpostConfig {
  id: string;
  name: string;
  position: Vec3Like;
  /** 據點壓制有效半徑（用於計算站圈進度與圈內擊殺加成） */
  captureRadius: number;
  /** 關卡開始時的初始歸屬陣營 */
  initialOwner: OutpostOwner;
  /** 基礎壓制速度（% / 秒，範圍 0 ~ 100） */
  baseCaptureRate: number;
  /** 圈內擊殺加速倍率（作用於 killProgressBonus） */
  killAccelerationMult: number;
  /** 每次圈內擊殺提供的基礎壓制進度（%） */
  killProgressBonus: number;
  /** 觸發據點守衛生成的偵測半徑（未指定時預設同 captureRadius） */
  triggerRadius?: number;
  /** 據點守衛波次設定（可選） */
  guardWave?: OutpostGuardWaveConfig;
  /** 據點壓制完成後的戰線／增援／通道與資源回饋 */
  effects: OutpostCompletionEffects;
}

export interface OutpostRuntimeState {
  readonly id: string;
  readonly name: string;
  readonly position: Readonly<Vec3Like>;
  readonly captureRadius: number;
  readonly triggerRadius: number;
  readonly initialOwner: OutpostOwner;
  /** 當前歸屬陣營 */
  owner: OutpostOwner;
  /** 目前壓制進度（0 ~ 100） */
  progress: number;
  /** 是否已完成壓制 */
  captured: boolean;
  /** 壓制完成後是否已鎖定為我方據點（不可逆轉） */
  locked: boolean;
  playerInside: boolean;
  readonly baseCaptureRate: number;
  readonly killAccelerationMult: number;
  readonly killProgressBonus: number;
  readonly effects: OutpostCompletionEffects;
}

export interface ReinforcementZoneConfig {
  id: string;
  name: string;
  center: Vec3Like;
  radius: number;
  spawnTags?: readonly string[];
}

export interface UnlockableZoneConfig {
  id: string;
  name: string;
  kind: 'gate' | 'bridge' | 'altar' | 'shortcut';
  requiredOutpostIds: readonly string[];
}

export interface FrontlineStageConfig {
  id: string;
  tier: number;
  label: string;
  advanceThresholdZ?: number;
}

export interface BattlefieldLevelConfig {
  id: LevelId;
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
  bossSpawnPosition: Vec3Like;
  /** 關卡戰場據點清單 */
  outposts: readonly OutpostConfig[];
  /** 關卡戰線滿額總值（預設 100） */
  maxFrontline?: number;
  /** 初始戰線階段 ID */
  initialFrontlineId: string;
  /** 戰線推進階段清單 */
  frontlineStages: readonly FrontlineStageConfig[];
  /** 可被據點壓制抑制的增援區域定義 */
  reinforcementZones: readonly ReinforcementZoneConfig[];
  /** 需由據點壓制解鎖的區域或通道定義 */
  unlockableZones: readonly UnlockableZoneConfig[];
}

export interface FrontlineState {
  currentId: string;
  currentTier: number;
  label: string;
  /** 累計戰線推進進度（0 ~ maxFrontline） */
  progress: number;
  maxProgress: number;
  capturedCount: number;
  totalOutposts: number;
}

export interface OutpostCaptureEvent {
  outpostId: string;
  outpostName: string;
  suppressSpawnIds: readonly string[];
  unlockedZoneIds: readonly string[];
  frontlineAdvance: number;
  frontlineProgress: number;
  advancedFrontlineTo?: string;
  frontlineTier?: number;
  healAmount: number;
  awakeningGain: number;
}
