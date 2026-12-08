import React from 'react';
import { Flame, Sparkles, Timer, Trophy } from 'lucide-react';
import {
  formatBossRushTime,
  type BossRushRewardBreakdown,
  type BossRushWaveSpec,
} from '../game/bossRush';

export interface BossRushChoiceOverlayProps {
  clearedWaves: number;
  currentCycle: number;
  elapsedSec: number;
  threeWaveClearTimeSec: number | null;
  settlementRewards: BossRushRewardBreakdown;
  nextLoopWaveSpec: BossRushWaveSpec;
  onSettle: () => void;
  onContinueEndless: () => void;
}

export const BossRushChoiceOverlay: React.FC<BossRushChoiceOverlayProps> = ({
  clearedWaves,
  currentCycle,
  elapsedSec,
  threeWaveClearTimeSec,
  settlementRewards,
  nextLoopWaveSpec,
  onSettle,
  onContinueEndless,
}) => {
  const hpBoostPct = Math.round((nextLoopWaveSpec.hpMultiplier / 0.92 - 1) * 100);
  const dmgBoostPct = Math.round((nextLoopWaveSpec.damageMultiplier / 0.95 - 1) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="月蝕無盡試煉抉擇"
      className="fixed inset-0 z-40 pointer-events-auto flex items-center justify-center bg-slate-950/82 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] select-none"
    >
      <div className="w-full max-w-[480px] rounded-2xl border border-amber-300/45 bg-gradient-to-b from-slate-900/95 via-slate-950/96 to-amber-950/30 p-4 sm:p-6 shadow-[0_24px_70px_rgba(0,0,0,0.88)] flex flex-col gap-3.5 text-center">
        <div className="flex flex-col items-center gap-1">
          <span className="text-[11px] font-semibold tracking-[0.22em] uppercase text-amber-300/85">
            ECLIPSE TRIAL · 第 {currentCycle} 輪突破
          </span>
          <h2 className="text-xl sm:text-2xl font-black tracking-wider text-amber-200 drop-shadow-[0_0_16px_rgba(251,191,36,0.4)]">
            已連破 {clearedWaves} 波強敵！
          </h2>
          <p className="text-xs text-slate-300/85 leading-relaxed">
            星靈祝福已為你整補 40% 最大生命與無雙冷卻。你要見好就收領取獎勵，還是深入輪迴？
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-slate-500/25 bg-slate-900/75 px-2.5 py-2 flex flex-col items-center gap-0.5">
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Timer className="w-3 h-3 text-sky-300" aria-hidden="true" />
              <span>累計秒數</span>
            </span>
            <span className="text-sm sm:text-base font-bold text-slate-100 tabular-nums">
              {formatBossRushTime(elapsedSec)}
            </span>
          </div>

          <div className="rounded-xl border border-amber-400/35 bg-amber-950/25 px-2.5 py-2 flex flex-col items-center gap-0.5">
            <span className="flex items-center gap-1 text-[10px] text-amber-200/80">
              <Sparkles className="w-3 h-3 text-amber-300" aria-hidden="true" />
              <span>結算可得</span>
            </span>
            <span className="text-sm sm:text-base font-bold text-amber-200 tabular-nums">
              💎 {settlementRewards.totalShards}
            </span>
          </div>

          <div className="rounded-xl border border-slate-500/25 bg-slate-900/75 px-2.5 py-2 flex flex-col items-center gap-0.5">
            <span className="flex items-center gap-1 text-[10px] text-slate-400">
              <Trophy className="w-3 h-3 text-amber-300" aria-hidden="true" />
              <span>三連戰用時</span>
            </span>
            <span className="text-sm sm:text-base font-bold text-sky-200 tabular-nums">
              {formatBossRushTime(threeWaveClearTimeSec)}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-rose-400/30 bg-rose-950/25 px-3 py-2 text-[11px] text-rose-200/90 leading-snug">
          下一輪無盡輪迴（第 {nextLoopWaveSpec.waveNumber} 波起）：首領血量約 +{Math.max(22, hpBoostPct)}%・攻擊 +{Math.max(12, dmgBoostPct)}%，但碎片獎勵同步提升至{' '}
          <strong className="text-amber-200">每波 {nextLoopWaveSpec.shardReward}+ 💎</strong>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-0.5">
          <button
            type="button"
            onClick={onSettle}
            className="min-h-[48px] px-4 py-2.5 rounded-xl border border-amber-300/75 bg-amber-500/25 text-amber-100 hover:bg-amber-500/38 active:scale-[0.98] transition-all duration-150 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>結算領取月光碎片</span>
          </button>

          <button
            type="button"
            onClick={onContinueEndless}
            className="min-h-[48px] px-4 py-2.5 rounded-xl border border-rose-400/70 bg-rose-600/30 text-rose-100 hover:bg-rose-500/42 active:scale-[0.98] transition-all duration-150 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>挑戰無盡輪迴</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default BossRushChoiceOverlay;
