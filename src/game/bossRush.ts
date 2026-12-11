import type { BossType } from './boss';

/**
 * 《月蝕無盡試煉》單輪基礎 3 波序列：
 * 第 1 波：星核岩龍・月蝕守衛 → 第 2 波：霜月巨狼・寒魄獵手 → 第 3 波：幽冥骸骨巨像・冥界守衛
 */
export const BOSS_RUSH_BASE_WAVES: readonly BossType[] = [
  'warden',
  'direwolf',
  'executioner',
] as const;

export const BOSS_RUSH_WAVES_PER_CYCLE = BOSS_RUSH_BASE_WAVES.length;

/** 每擊敗一位 Boss 的星靈祝福回復量：回復 40% 最大生命值 */
export const SPIRIT_BLESSING_HP_RATIO = 0.4;

/** 每擊敗一位 Boss 的星靈祝福回能：縮減 50% 剩餘無雙大招冷卻時間（等同加速回充半條能量） */
export const SPIRIT_BLESSING_ULT_REFUND_RATIO = 0.5;

/** 完成每 3 波里程碑時額外頒發的固定月光碎片紅利（會隨輪迴疊加） */
export const CYCLE_COMPLETION_BONUS_SHARDS = 120;

export type BossRushPhase =
  | 'idle'
  | 'fighting'
  | 'intermission'
  | 'cycle_clear_choice'
  | 'victory_settled'
  | 'defeat';

export interface BossRushBaseDefinition {
  bossType: BossType;
  codeName: string;
  title: string;
  subtitle: string;
  baseHpMultiplier: number;
  baseDamageMultiplier: number;
  baseShardReward: number;
}

export const BOSS_RUSH_ROSTER: Record<BossType, BossRushBaseDefinition> = {
  warden: {
    bossType: 'warden',
    codeName: '第 1 試煉影',
    title: '星核岩龍・月蝕守衛',
    subtitle: '黑曜岩甲・星核災厄龍威',
    baseHpMultiplier: 0.88,
    baseDamageMultiplier: 0.92,
    baseShardReward: 45,
  },
  direwolf: {
    bossType: 'direwolf',
    codeName: '第 2 試煉影',
    title: '霜月巨狼・寒魄獵手',
    subtitle: '銀霜戰鎧・寒冰結晶疾撲',
    baseHpMultiplier: 1.02,
    baseDamageMultiplier: 1.0,
    baseShardReward: 70,
  },
  executioner: {
    bossType: 'executioner',
    codeName: '第 3 試煉影',
    title: '幽冥骸骨巨像・冥界守衛',
    subtitle: '幽冥青焰・碎骨鎮獄巨兵',
    baseHpMultiplier: 1.18,
    baseDamageMultiplier: 1.08,
    baseShardReward: 110,
  },
};

export interface BossRushWaveSpec {
  /** 從 1 開始的總波次數 */
  waveNumber: number;
  /** 輪迴圈數（1 = 初次 3 波試煉；2+ = 無盡輪迴） */
  cycle: number;
  /** 該輪內的第幾波（0, 1, 2） */
  stageIndex: number;
  /** 是否為無盡輪迴（cycle >= 2） */
  isEndlessLoop: boolean;
  /** 此波次結束是否剛好完成一輪 3 波里程碑 */
  isCycleFinale: boolean;
  bossType: BossType;
  title: string;
  subtitle: string;
  /** 綜合 Boss 最大生命倍率 */
  hpMultiplier: number;
  /** 綜合 Boss 攻擊傷害倍率 */
  damageMultiplier: number;
  /** 擊破本波 Boss 立即獲得的月光碎片（已含輪迴倍率） */
  shardReward: number;
  /** 若為 3 波終點波，通關本輪額外獲得的里程碑碎片紅利 */
  cycleBonusShards: number;
}

export interface SpiritBlessingRecovery {
  /** 剛擊破的波次編號 */
  afterWave: number;
  /** 回復最大生命值比例（固定 0.4） */
  healMaxHpRatio: number;
  /** 無雙大招冷卻縮減比例（固定 0.5） */
  ultCooldownRefundRatio: number;
  /** 顯示給玩家的祝福標題 */
  blessingTitle: string;
  /** 顯示給玩家的祝福說明 */
  blessingDesc: string;
}

export interface BossRushRewardBreakdown {
  clearedWaves: number;
  completedCycles: number;
  waveShards: number;
  cycleBonusShards: number;
  settlementBonusShards: number;
  totalShards: number;
}

export interface BossRushStateSnapshot {
  phase: BossRushPhase;
  /** 目前進行中（或待切換）的波次，idle 時為 0 */
  currentWave: number;
  /** 已成功擊破的波次數量 */
  clearedWaves: number;
  /** 目前所處輪迴（1 起算） */
  currentCycle: number;
  /** 已啟動的無盡輪迴次數（完成第 1 輪選擇繼續後成為 1） */
  endlessLoopCount: number;
  /** 僅於實戰 fighting 期間累計的試煉總秒數 */
  elapsedSec: number;
  /** 首次完成第 3 波時的總實戰秒數（尚未完成第 3 波時為 null） */
  firstCycleClearTimeSec: number | null;
  /** 本場累積已領取／結算前累計碎片 */
  accumulatedShards: number;
  /** 本場中途擊破過的 Boss 類型清單 */
  defeatedBosses: BossType[];
  /** 最近一次觸發的星靈祝福整補資訊 */
  lastBlessing: SpiritBlessingRecovery | null;
  /** 當前波次規格（idle / settled / defeat 時亦保留最近一波或 null） */
  currentWaveSpec: BossRushWaveSpec | null;
}

export interface BossRushTrialCompletionSummary {
  phase: Extract<BossRushPhase, 'victory_settled' | 'defeat'>;
  clearedWaves: number;
  completedCycles: number;
  elapsedSec: number;
  /** 若完成至少 3 波，回傳第 3 波通關時間供最快紀錄比對 */
  threeWaveClearTimeSec: number | null;
  rewards: BossRushRewardBreakdown;
  defeatedBosses: BossType[];
}

/**
 * 根據波次編號（1-based）推算該波 Boss、生命／攻擊遞增倍率與獎勵碎片。
 * - 第 1~3 波為基礎試煉；第 4 波起進入「無盡輪迴」，Boss 血量與攻擊每輪微幅遞增，獎勵同步倍增。
 */
export function getBossRushWaveSpec(waveNumber: number): BossRushWaveSpec {
  const safeWave = Math.max(1, Math.floor(waveNumber));
  const stageIndex = (safeWave - 1) % BOSS_RUSH_WAVES_PER_CYCLE;
  const cycle = Math.floor((safeWave - 1) / BOSS_RUSH_WAVES_PER_CYCLE) + 1;
  const loopOffset = cycle - 1;
  const bossType = BOSS_RUSH_BASE_WAVES[stageIndex];
  const base = BOSS_RUSH_ROSTER[bossType];

  // 每輪無盡輪迴：Boss 血量 +22%、攻擊 +12%（溫和遞增並保有操作空間），碎片獎勵同步 +65%
  const endlessHpScale = 1 + loopOffset * 0.22;
  const endlessDmgScale = 1 + loopOffset * 0.12;
  const endlessRewardScale = 1 + loopOffset * 0.65;

  const isCycleFinale = stageIndex === BOSS_RUSH_WAVES_PER_CYCLE - 1;
  const cycleBonusShards = isCycleFinale
    ? Math.round(CYCLE_COMPLETION_BONUS_SHARDS * (1 + loopOffset * 0.75))
    : 0;

  return {
    waveNumber: safeWave,
    cycle,
    stageIndex,
    isEndlessLoop: loopOffset > 0,
    isCycleFinale,
    bossType,
    title: loopOffset > 0 ? `${base.title}・輪迴 ${cycle}` : base.title,
    subtitle: base.subtitle,
    hpMultiplier: Math.round(base.baseHpMultiplier * endlessHpScale * 100) / 100,
    damageMultiplier: Math.round(base.baseDamageMultiplier * endlessDmgScale * 100) / 100,
    shardReward: Math.round(base.baseShardReward * endlessRewardScale),
    cycleBonusShards,
  };
}

/**
 * 產生波次轉換間隙的「星靈祝福整補」設定（40% 最大生命回復 + 半條無雙冷卻回充）。
 */
export function getSpiritBlessingRecovery(afterWave: number): SpiritBlessingRecovery {
  const safeWave = Math.max(1, Math.floor(afterWave));
  return {
    afterWave: safeWave,
    healMaxHpRatio: SPIRIT_BLESSING_HP_RATIO,
    ultCooldownRefundRatio: SPIRIT_BLESSING_ULT_REFUND_RATIO,
    blessingTitle: '星靈祝福整補',
    blessingDesc: '回復 40% 最大生命值，並縮減 50% 無雙大招剩餘冷卻',
  };
}

/**
 * 依據玩家的當前最大生命值與剩餘無雙冷卻秒數，計算星靈祝福實際應套用的整補數值。
 */
export function applySpiritBlessingToStats(params: {
  currentHp: number;
  maxHp: number;
  ultCooldownRemaining: number;
  blessing?: SpiritBlessingRecovery;
}): {
  nextHp: number;
  healedHp: number;
  nextUltCooldownRemaining: number;
  refundedCooldownSec: number;
} {
  const maxHp = Math.max(1, params.maxHp);
  const currentHp = Math.max(0, Math.min(maxHp, params.currentHp));
  const blessing = params.blessing ?? getSpiritBlessingRecovery(1);

  const healAmount = Math.round(maxHp * blessing.healMaxHpRatio);
  const nextHp = Math.min(maxHp, currentHp + healAmount);
  const healedHp = Math.max(0, nextHp - currentHp);

  const currentCd = Math.max(0, params.ultCooldownRemaining);
  const nextUltCooldownRemaining = Math.max(
    0,
    Math.round(currentCd * (1 - blessing.ultCooldownRefundRatio) * 100) / 100
  );
  const refundedCooldownSec = Math.max(0, currentCd - nextUltCooldownRemaining);

  return {
    nextHp,
    healedHp,
    nextUltCooldownRemaining,
    refundedCooldownSec,
  };
}

/**
 * 純函式結算試煉獎勵：統計已完成波次、輪迴紅利與主動見好就收的結算加碼。
 */
export function calculateBossRushRewards(
  clearedWaves: number,
  settledSafely: boolean
): BossRushRewardBreakdown {
  const safeCleared = Math.max(0, Math.floor(clearedWaves));
  let waveShards = 0;
  let cycleBonusShards = 0;

  for (let w = 1; w <= safeCleared; w++) {
    const spec = getBossRushWaveSpec(w);
    waveShards += spec.shardReward;
    cycleBonusShards += spec.cycleBonusShards;
  }

  const completedCycles = Math.floor(safeCleared / BOSS_RUSH_WAVES_PER_CYCLE);
  // 主動選擇結算（通關三波或無盡見好就收）提供 +25% 榮耀結算紅利；戰敗則保留已取得戰利品的 75%
  const subtotal = waveShards + cycleBonusShards;
  const settlementBonusShards = settledSafely
    ? Math.round(subtotal * 0.25)
    : -Math.floor(subtotal * 0.25);

  return {
    clearedWaves: safeCleared,
    completedCycles,
    waveShards,
    cycleBonusShards,
    settlementBonusShards,
    totalShards: Math.max(0, subtotal + settlementBonusShards),
  };
}

/**
 * 格式化試煉經過時間（例如 02:14.6），適用於 iPhone 15 橫向 HUD 與戰績面板。
 */
export function formatBossRushTime(seconds: number | null | undefined, showTenths = true): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return showTenths ? '--:--.-' : '--:--';
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds - mins * 60;
  const minsStr = String(mins).padStart(2, '0');
  if (!showTenths) {
    const wholeSecs = Math.floor(secs);
    return `${minsStr}:${String(wholeSecs).padStart(2, '0')}`;
  }
  const wholeSecs = Math.floor(secs);
  const tenths = Math.floor((secs - wholeSecs) * 10);
  return `${minsStr}:${String(wholeSecs).padStart(2, '0')}.${tenths}`;
}

export class BossRushManager {
  private phase: BossRushPhase = 'idle';
  private currentWave = 0;
  private clearedWaves = 0;
  private endlessLoopCount = 0;
  private elapsedSec = 0;
  private firstCycleClearTimeSec: number | null = null;
  private defeatedBossSet = new Set<BossType>();
  private lastBlessing: SpiritBlessingRecovery | null = null;

  public reset(): BossRushStateSnapshot {
    this.phase = 'idle';
    this.currentWave = 0;
    this.clearedWaves = 0;
    this.endlessLoopCount = 0;
    this.elapsedSec = 0;
    this.firstCycleClearTimeSec = null;
    this.defeatedBossSet.clear();
    this.lastBlessing = null;
    return this.getSnapshot();
  }

  /**
   * 啟動全新一輪《月蝕無盡試煉》，從第 1 波「星核岩龍・月蝕守衛」開始。
   */
  public startTrial(): BossRushWaveSpec {
    this.reset();
    this.phase = 'fighting';
    this.currentWave = 1;
    return getBossRushWaveSpec(1);
  }

  /**
   * 推進試煉計時器（僅於實戰 'fighting' 期間累計，整補或抉擇畫面自動暫停計時）。
   */
  public tick(dt: number): void {
    if (this.phase !== 'fighting') {
      return;
    }
    if (typeof dt === 'number' && Number.isFinite(dt) && dt > 0) {
      this.elapsedSec = Math.round((this.elapsedSec + dt) * 1000) / 1000;
    }
  }

  /**
   * 宣告當前波次 Boss 已擊倒：
   * - 發動星靈祝福整補（回復 40% 最大生命 + 半條無雙冷卻回充）
   * - 若完成每 3 波里程碑，進入 `'cycle_clear_choice'` 讓玩家選擇「結算領獎」或「進入無盡輪迴」
   * - 其餘波次進入 `'intermission'` 等待進入下一波
   */
  public completeCurrentWave(): {
    snapshot: BossRushStateSnapshot;
    blessing: SpiritBlessingRecovery;
    waveSpec: BossRushWaveSpec;
  } {
    const activeWave = Math.max(1, this.currentWave);
    const waveSpec = getBossRushWaveSpec(activeWave);

    this.clearedWaves = Math.max(this.clearedWaves, activeWave);
    this.defeatedBossSet.add(waveSpec.bossType);

    if (waveSpec.waveNumber === BOSS_RUSH_WAVES_PER_CYCLE && this.firstCycleClearTimeSec === null) {
      this.firstCycleClearTimeSec = Math.round(this.elapsedSec * 100) / 100;
    }

    const blessing = getSpiritBlessingRecovery(activeWave);
    this.lastBlessing = blessing;
    this.phase = waveSpec.isCycleFinale ? 'cycle_clear_choice' : 'intermission';

    return {
      snapshot: this.getSnapshot(),
      blessing,
      waveSpec,
    };
  }

  /**
   * 由波次整補階段（intermission）進入下一波實戰。
   */
  public advanceToNextWave(): BossRushWaveSpec {
    if (this.phase !== 'intermission') {
      return this.getCurrentWaveSpec() ?? getBossRushWaveSpec(Math.max(1, this.currentWave));
    }
    this.currentWave += 1;
    this.phase = 'fighting';
    return getBossRushWaveSpec(this.currentWave);
  }

  /**
   * 於通關 3 波里程碑後選擇進入「無盡輪迴」，Boss 血量、攻擊與獎勵將按輪次遞增。
   */
  public enterEndlessLoop(): BossRushWaveSpec {
    if (this.phase !== 'cycle_clear_choice') {
      return this.getCurrentWaveSpec() ?? getBossRushWaveSpec(Math.max(1, this.currentWave));
    }
    this.endlessLoopCount += 1;
    this.currentWave += 1;
    this.phase = 'fighting';
    return getBossRushWaveSpec(this.currentWave);
  }

  /**
   * 通關 3 波後選擇見好就收、結算領取豐厚月光碎片獎勵。
   */
  public settleTrial(): BossRushTrialCompletionSummary {
    this.phase = 'victory_settled';
    return this.buildCompletionSummary('victory_settled', true);
  }

  /**
   * 試煉中力竭戰敗，結算已擊破波次戰利品。
   */
  public failTrial(): BossRushTrialCompletionSummary {
    this.phase = 'defeat';
    return this.buildCompletionSummary('defeat', false);
  }

  public getCurrentWaveSpec(): BossRushWaveSpec | null {
    if (this.currentWave <= 0) {
      return null;
    }
    return getBossRushWaveSpec(this.currentWave);
  }

  public getSnapshot(): BossRushStateSnapshot {
    const waveSpec = this.getCurrentWaveSpec();
    const rewards = calculateBossRushRewards(this.clearedWaves, this.phase === 'victory_settled');
    return {
      phase: this.phase,
      currentWave: this.currentWave,
      clearedWaves: this.clearedWaves,
      currentCycle: waveSpec ? waveSpec.cycle : 1,
      endlessLoopCount: this.endlessLoopCount,
      elapsedSec: Math.round(this.elapsedSec * 100) / 100,
      firstCycleClearTimeSec: this.firstCycleClearTimeSec,
      accumulatedShards: rewards.totalShards,
      defeatedBosses: Array.from(this.defeatedBossSet),
      lastBlessing: this.lastBlessing ? { ...this.lastBlessing } : null,
      currentWaveSpec: waveSpec,
    };
  }

  private buildCompletionSummary(
    phase: Extract<BossRushPhase, 'victory_settled' | 'defeat'>,
    settledSafely: boolean
  ): BossRushTrialCompletionSummary {
    const rewards = calculateBossRushRewards(this.clearedWaves, settledSafely);
    return {
      phase,
      clearedWaves: this.clearedWaves,
      completedCycles: rewards.completedCycles,
      elapsedSec: Math.round(this.elapsedSec * 100) / 100,
      threeWaveClearTimeSec: this.firstCycleClearTimeSec,
      rewards,
      defeatedBosses: Array.from(this.defeatedBossSet),
    };
  }
}

export function createBossRushManager(): BossRushManager {
  return new BossRushManager();
}
