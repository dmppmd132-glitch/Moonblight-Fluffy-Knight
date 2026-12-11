import React from 'react';
import { Flame, Skull, Sparkles, Swords, Timer, Trophy } from 'lucide-react';
import { formatBossRushTime } from '../game/bossRush';
import { formatMaterialDropsSummary, type HuntingMaterialInventory } from '../systems/bossHunt';

export type BattleResult = 'playing' | 'victory' | 'defeat';

export interface BossRushResultSummary {
  clearedWaves: number;
  elapsedSec: number;
  threeWaveClearTimeSec: number | null;
  isNewBestWave: boolean;
  isNewBestTime: boolean;
}

export interface BattleResultOverlayProps {
  battleResult: Exclude<BattleResult, 'playing'>;
  mapName: string;
  sessionKills: number;
  sessionShards: number;
  bankedShards: number;
  sessionMaterials?: HuntingMaterialInventory;
  activeResonanceLabel?: string;
  newlyUnlockedCosmetics?: readonly string[];
  bossRushSummary?: BossRushResultSummary | null;
  temperedActive?: boolean;
  onReturnToCampfire: () => void;
}

export const BattleResultOverlay: React.FC<BattleResultOverlayProps> = ({
  battleResult,
  mapName,
  sessionKills,
  sessionShards,
  bankedShards,
  sessionMaterials,
  activeResonanceLabel,
  newlyUnlockedCosmetics,
  bossRushSummary,
  temperedActive,
  onReturnToCampfire,
}) => {
  const isVictory = battleResult === 'victory';
  const materialSummary = sessionMaterials ? formatMaterialDropsSummary(sessionMaterials) : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isVictory ? '凱旋結算' : '戰敗結算'}
      className="fixed inset-0 z-40 pointer-events-auto flex items-center justify-center bg-slate-950/88 pt-[max(1.5rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1.5rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] select-none"
    >
      <div
        className={`w-full max-w-[440px] rounded-2xl border p-6 sm:p-8 shadow-[0_24px_70px_rgba(0,0,0,0.85)] flex flex-col items-center text-center gap-5 ${
          isVictory
            ? 'border-amber-400/45 bg-gradient-to-b from-slate-900/95 via-slate-950/95 to-amber-950/35'
            : 'border-red-500/45 bg-gradient-to-b from-slate-950/95 via-[#16080b]/95 to-red-950/40'
        }`}
      >
        {/* 魂系結算大字標語 */}
        <div className="w-full flex flex-col items-center gap-1.5">
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <span className="text-[11px] font-semibold tracking-[0.26em] uppercase text-slate-400">
              {mapName}
            </span>
            {temperedActive && (
              <span className="px-2 py-0.5 rounded border border-rose-400/60 bg-rose-500/20 text-[10px] font-bold text-rose-200">
                🩸 歷戰・血月 (+40% 碎片)
              </span>
            )}
          </div>
          <h2
            className={`text-2xl sm:text-3xl font-black tracking-[0.14em] ${
              isVictory
                ? 'text-amber-300 drop-shadow-[0_0_20px_rgba(251,191,36,0.45)]'
                : 'text-red-500 drop-shadow-[0_0_22px_rgba(239,68,68,0.55)]'
            }`}
          >
            {isVictory ? 'TRIUMPH / 滿載而歸' : 'YOU DIED / 微光熄滅'}
          </h2>
          <div
            className={`mt-1 h-px w-4/5 bg-gradient-to-r from-transparent ${
              isVictory ? 'via-amber-400/60' : 'via-red-500/65'
            } to-transparent`}
          />
          <p className="mt-1.5 text-xs sm:text-sm text-slate-300/85 leading-relaxed">
            {bossRushSummary
              ? isVictory
                ? `試煉榮耀結算！已成功突破 ${bossRushSummary.clearedWaves} 波首領連戰並獲得額外結算紅利。`
                : `你在無盡試煉第 ${bossRushSummary.clearedWaves + 1} 波力竭倒下，已為你結算保留 75% 試煉戰利品。`
              : isVictory
                ? '你穿越迷霧平安歸返，本趟戰利品已 100% 封存至營地。'
                : '你在迷霧中力竭倒下，未帶回的微光碎片散失了一半（保留 50%）。'}
          </p>
        </div>

        {/* 本趟戰果統計 */}
        <div className="w-full grid grid-cols-2 gap-3">
          {bossRushSummary ? (
            <div className="rounded-xl border border-slate-500/25 bg-slate-900/70 px-4 py-3.5 flex flex-col items-center gap-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Trophy className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                <span>突破波次</span>
              </div>
              <div className="text-xl sm:text-2xl font-bold text-amber-200 tabular-nums">
                {bossRushSummary.clearedWaves} 波
              </div>
              <div className="flex items-center gap-1 text-[11px] text-sky-300/90 tabular-nums">
                <Timer className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{formatBossRushTime(bossRushSummary.elapsedSec)}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-500/25 bg-slate-900/70 px-4 py-3.5 flex flex-col items-center gap-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <Skull className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                <span>擊殺黑蝕怪</span>
              </div>
              <div className="text-xl sm:text-2xl font-bold text-slate-100 tabular-nums">
                {sessionKills}
              </div>
            </div>
          )}

          <div
            className={`rounded-xl border px-4 py-3.5 flex flex-col items-center justify-center gap-1 ${
              isVictory
                ? 'border-amber-400/35 bg-amber-950/25'
                : 'border-sky-400/25 bg-slate-900/70'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              <span>最終入袋碎片</span>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-sky-200 tabular-nums">
              💎 {bankedShards}
            </div>
          </div>
        </div>

        {bossRushSummary && (bossRushSummary.isNewBestWave || bossRushSummary.isNewBestTime) && (
          <div className="w-full rounded-xl border border-amber-300/45 bg-amber-500/15 px-3.5 py-2 text-xs text-amber-100 flex items-center justify-center gap-2 tabular-nums">
            <Trophy className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span>
              刷新本機試煉紀錄：
              {bossRushSummary.isNewBestWave ? ` 最高 ${bossRushSummary.clearedWaves} 波` : ''}
              {bossRushSummary.isNewBestWave && bossRushSummary.isNewBestTime ? ' ·' : ''}
              {bossRushSummary.isNewBestTime && bossRushSummary.threeWaveClearTimeSec !== null
                ? ` 三連戰最快 ${formatBossRushTime(bossRushSummary.threeWaveClearTimeSec)}`
                : ''}
            </span>
          </div>
        )}

        {!bossRushSummary && !isVictory && sessionShards > 0 && (
          <div className="w-full rounded-lg border border-red-500/25 bg-red-950/25 px-3 py-2 text-xs text-red-200/85 flex items-center justify-center gap-1.5 tabular-nums">
            <Swords className="w-3.5 h-3.5 shrink-0 text-red-400" aria-hidden="true" />
            <span>
              本趟收集 {sessionShards} 顆 · 戰敗折損 {sessionShards - bankedShards} 顆
            </span>
          </div>
        )}

        {materialSummary && (
          <div className="w-full rounded-xl border border-rose-400/40 bg-rose-950/25 px-3.5 py-2 text-xs text-rose-100 flex items-center justify-center gap-2">
            <Flame className="w-4 h-4 shrink-0 text-rose-300" aria-hidden="true" />
            <span className="leading-snug">
              獵龍素材入手：<strong>{materialSummary}</strong>
            </span>
          </div>
        )}

        {activeResonanceLabel && (
          <div className="w-full rounded-xl border border-purple-400/35 bg-purple-950/20 px-3 py-1.5 text-[11px] text-purple-200 flex items-center justify-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 shrink-0 text-purple-300" aria-hidden="true" />
            <span>本戰啟用共鳴：{activeResonanceLabel}</span>
          </div>
        )}

        {newlyUnlockedCosmetics && newlyUnlockedCosmetics.length > 0 && (
          <div className="w-full rounded-xl border border-amber-300/45 bg-amber-500/15 px-3.5 py-2.5 text-xs text-amber-100 flex items-center justify-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
            <span className="leading-snug">
              騎士衣櫃新解鎖：<strong>{newlyUnlockedCosmetics.join('、')}</strong>
            </span>
          </div>
        )}

        {/* 返回月光篝火大按鈕 */}
        <button
          type="button"
          onClick={onReturnToCampfire}
          className={`w-full min-h-[52px] px-6 py-3.5 rounded-xl border text-sm sm:text-base font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 ${
            isVictory
              ? 'border-amber-300/70 bg-amber-500/25 text-amber-100 hover:bg-amber-500/35 focus-visible:ring-amber-300'
              : 'border-red-400/60 bg-red-900/40 text-red-100 hover:bg-red-800/55 focus-visible:ring-red-400'
          }`}
        >
          <Flame className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>返回月光篝火</span>
        </button>
      </div>
    </div>
  );
};

export default BattleResultOverlay;
