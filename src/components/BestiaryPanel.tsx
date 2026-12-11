import React, { useState } from 'react';
import { ArrowLeft, Award, BookOpen, Check, Gift, Swords } from 'lucide-react';
import type { SaveData } from '../game/saveData';
import { soundManager } from '../game/sound';
import { WEAPON_LIST } from '../game/weapons';
import { formatMaterialDropsSummary } from '../systems/bossHunt';
import {
  BESTIARY_BOSS_CATALOG,
  BESTIARY_BOSS_ORDER,
  BESTIARY_MILESTONES,
  getClaimableBestiaryMilestoneCount,
} from '../systems/huntingBestiary';

export interface BestiaryPanelProps {
  saveData: SaveData;
  onClose: () => void;
  onClaimMilestone?: (milestoneId: string) => void;
}

type BestiaryTab = 'bosses' | 'weapons' | 'milestones';

export const BestiaryPanel: React.FC<BestiaryPanelProps> = ({
  saveData,
  onClose,
  onClaimMilestone,
}) => {
  const [tab, setTab] = useState<BestiaryTab>('bosses');
  const bestiary = saveData.bestiary;
  const claimableCount = getClaimableBestiaryMilestoneCount(bestiary);

  return (
    <aside
      aria-label="巨獸狩獵圖鑑"
      className="pointer-events-auto fixed top-[max(3.6rem,calc(env(safe-area-inset-top)+3.35rem))] bottom-[max(0.65rem,env(safe-area-inset-bottom))] right-[max(0.65rem,env(safe-area-inset-right))] z-20 w-[332px] sm:w-[392px] max-w-[calc(100vw-1.3rem-env(safe-area-inset-left)-env(safe-area-inset-right))] overflow-hidden rounded-2xl border border-[#cfa95a]/45 bg-slate-950/92 shadow-[0_20px_50px_rgba(0,0,0,0.78)] flex flex-col transition-all duration-300"
    >
      {/* 頂部固定標題列與分類分頁 */}
      <div className="shrink-0 px-3.5 py-2.5 border-b border-[#cfa95a]/25 bg-slate-950/95 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-wider text-[#f3d999] flex items-center gap-1.5 truncate">
              <BookOpen className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span>狩獵圖鑑・巨獸錄</span>
            </h2>
            <p className="text-[11px] font-medium text-slate-400 tabular-nums truncate">
              部位破壞紀錄 · 兵器統計 · 血月勝場 {bestiary.temperedVictories}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundManager.unlock();
              soundManager.playUiClick(0.92);
              onClose();
            }}
            aria-label="返回篝火"
            className="shrink-0 min-h-[40px] px-3 py-1 rounded-lg border border-[#cfa95a]/45 bg-slate-900/90 text-amber-100 hover:border-[#e7c87d]/80 hover:bg-slate-800/95 active:scale-95 transition-all duration-150 flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap touch-manipulation"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>返回</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5" role="tablist" aria-label="圖鑑頁籤">
          {(
            [
              { id: 'bosses', label: '🐉 巨獸紀錄' },
              { id: 'weapons', label: '⚔️ 兵器統計' },
              {
                id: 'milestones',
                label: claimableCount > 0 ? `🏆 獎勵 (${claimableCount})` : '🏆 里程碑',
              },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  soundManager.unlock();
                  soundManager.playUiClick(active ? 0.96 : 1.06);
                  setTab(item.id);
                }}
                className={`min-h-[34px] px-2 py-1 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer touch-manipulation whitespace-nowrap ${
                  active
                    ? 'border-amber-300/75 bg-amber-500/20 text-amber-100'
                    : 'border-slate-700/75 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 中間捲動內容區 */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3 flex flex-col gap-2.5">
        {tab === 'bosses' &&
          BESTIARY_BOSS_ORDER.map((bossType) => {
            const info = BESTIARY_BOSS_CATALOG[bossType];
            const rec = bestiary.bossRecords[bossType];
            return (
              <article
                key={bossType}
                className="rounded-xl border border-slate-600/35 bg-slate-900/75 p-3 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: info.accentHex,
                          boxShadow: `0 0 8px ${info.accentHex}`,
                        }}
                        aria-hidden="true"
                      />
                      <h3 className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                        {info.name}
                      </h3>
                    </div>
                    <p className="mt-0.5 text-[10px] tracking-[0.14em] uppercase text-slate-400">
                      {info.habitat}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-bold text-amber-200 tabular-nums">
                    討伐 {rec.kills} 次
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-lg border border-slate-700/60 bg-slate-950/65 px-2 py-1.5">
                    <div className="text-[10px] text-slate-400">累計討伐</div>
                    <div className="text-sm font-bold text-slate-100 tabular-nums">{rec.kills}</div>
                  </div>
                  <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 px-2 py-1.5">
                    <div className="text-[10px] text-rose-300/85">斷尾斬斷</div>
                    <div className="text-sm font-bold text-rose-200 tabular-nums">
                      {rec.tailSevers}
                    </div>
                  </div>
                  <div className="rounded-lg border border-sky-500/30 bg-sky-950/20 px-2 py-1.5">
                    <div className="text-[10px] text-sky-300/85">甲殼粉碎</div>
                    <div className="text-sm font-bold text-sky-200 tabular-nums">
                      {rec.armorShatters}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-300/90">
                  <strong className="text-amber-200/90">獵法提示：</strong>
                  {info.weaknessTip}
                </p>
              </article>
            );
          })}

        {tab === 'weapons' && (
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs text-slate-300 px-0.5">
              <span className="font-semibold flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
                <span>各武器出戰凱旋統計</span>
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">含通關與試煉勝場</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {WEAPON_LIST.map((weapon) => {
                const count = bestiary.weaponSorties[weapon.id] || 0;
                const hex = `#${weapon.themeColor.toString(16).padStart(6, '0')}`;
                const isUnlocked = saveData.unlockedWeapons.includes(weapon.id);
                return (
                  <div
                    key={weapon.id}
                    className={`rounded-xl border p-2.5 flex flex-col gap-1 ${
                      isUnlocked
                        ? 'border-slate-600/40 bg-slate-900/75'
                        : 'border-slate-800/60 bg-slate-950/60 opacity-75'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: hex, boxShadow: `0 0 6px ${hex}` }}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {weapon.name}
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between mt-1">
                      <span className="text-[10px] text-slate-400">凱旋次數</span>
                      <span className="text-base font-bold text-amber-200 tabular-nums">
                        {count}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {tab === 'milestones' &&
          BESTIARY_MILESTONES.map((milestone) => {
            const current = milestone.getProgress(bestiary);
            const clamped = Math.min(milestone.target, current);
            const pct = Math.round((clamped / Math.max(1, milestone.target)) * 100);
            const claimed = bestiary.claimedMilestones.includes(milestone.id);
            const canClaim = !claimed && current >= milestone.target;
            const matText = milestone.reward.materials
              ? formatMaterialDropsSummary(milestone.reward.materials)
              : '';

            return (
              <article
                key={milestone.id}
                className={`rounded-xl border p-3 flex flex-col gap-2 ${
                  canClaim
                    ? 'border-amber-300/65 bg-amber-950/20 shadow-[0_0_18px_rgba(251,191,36,0.14)]'
                    : claimed
                      ? 'border-emerald-500/30 bg-slate-900/55 opacity-80'
                      : 'border-slate-600/35 bg-slate-900/75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-bold text-slate-100 flex items-center gap-1.5">
                      <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                      <span className="truncate">{milestone.title}</span>
                    </h3>
                    <p className="mt-0.5 text-[11px] text-slate-300/90">{milestone.description}</p>
                  </div>
                  <span className="shrink-0 text-[11px] font-bold text-sky-200 tabular-nums">
                    {clamped} / {milestone.target}
                  </span>
                </div>

                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      claimed
                        ? 'bg-emerald-400'
                        : canClaim
                          ? 'bg-amber-400'
                          : 'bg-sky-400/80'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <div className="text-[11px] text-amber-200/95 font-medium truncate">
                    💎 +{milestone.reward.shards}
                    {matText ? ` · ${matText}` : ''}
                  </div>
                  {claimed ? (
                    <span className="shrink-0 px-2.5 py-1 rounded-md border border-emerald-400/40 bg-emerald-500/15 text-[11px] font-semibold text-emerald-300 flex items-center gap-1">
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>已領取</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canClaim}
                      onClick={() => {
                        if (!canClaim) return;
                        soundManager.unlock();
                        soundManager.playUnlockSkin();
                        onClaimMilestone?.(milestone.id);
                      }}
                      className={`shrink-0 min-h-[34px] px-3 py-1 rounded-lg border text-xs font-bold flex items-center gap-1 transition-all ${
                        canClaim
                          ? 'border-amber-300/80 bg-amber-500/25 text-amber-100 hover:bg-amber-500/40 active:scale-95 cursor-pointer'
                          : 'border-slate-700 bg-slate-900/75 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{canClaim ? '領取獎勵' : '未達成'}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
      </div>
    </aside>
  );
};

export default BestiaryPanel;
