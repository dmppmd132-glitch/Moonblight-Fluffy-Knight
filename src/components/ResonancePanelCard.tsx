import React from 'react';
import { Lock, ShieldCheck, Sparkles, Unlock } from 'lucide-react';
import type { SaveData } from '../game/saveData';
import { soundManager } from '../game/sound';
import {
  getUnlockedSetPieceCount,
  resolveActiveResonance,
  THEME_SET_DEFINITIONS,
  THEME_SET_ORDER,
  type ResonanceLockState,
  type ThemeSetId,
} from '../systems/fashionResonance';

export interface ResonancePanelCardProps {
  saveData: SaveData;
  onSetResonanceLock?: (lockState: ResonanceLockState) => void;
}

export const ResonancePanelCard: React.FC<ResonancePanelCardProps> = ({
  saveData,
  onSetResonanceLock,
}) => {
  const active = resolveActiveResonance(
    saveData.equippedCosmetics,
    saveData.unlockedCosmetics,
    saveData.resonanceLock
  );

  const eligibleLockSets = THEME_SET_ORDER.filter(
    (setId) => getUnlockedSetPieceCount(setId, saveData.unlockedCosmetics) >= 2
  );

  const activeDef = active.activeSetId ? THEME_SET_DEFINITIONS[active.activeSetId] : null;
  const isLocked = Boolean(saveData.resonanceLock.enabled && saveData.resonanceLock.setId);

  const handleToggleLock = (): void => {
    soundManager.unlock();
    if (isLocked) {
      soundManager.playUiClick(0.94);
      onSetResonanceLock?.({ enabled: false, setId: saveData.resonanceLock.setId });
      return;
    }
    const fallbackSet: ThemeSetId | null =
      saveData.resonanceLock.setId && eligibleLockSets.includes(saveData.resonanceLock.setId)
        ? saveData.resonanceLock.setId
        : active.activeSetId && eligibleLockSets.includes(active.activeSetId)
          ? active.activeSetId
          : (eligibleLockSets[0] ?? null);
    if (!fallbackSet) {
      soundManager.playUiLocked();
      return;
    }
    soundManager.playUiClick(1.1);
    onSetResonanceLock?.({ enabled: true, setId: fallbackSet });
  };

  return (
    <section
      aria-label="風格共鳴與自由幻化"
      className="rounded-xl border border-[#cfa95a]/45 bg-slate-900/82 p-2.5 flex flex-col gap-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
          <span className="text-xs font-bold text-[#f3d999] truncate">
            風格共鳴系統（2/4 件觸發）
          </span>
        </div>
        <button
          type="button"
          onClick={handleToggleLock}
          disabled={eligibleLockSets.length === 0 && !isLocked}
          className={`shrink-0 px-2 py-0.5 rounded-md border text-[10px] font-semibold flex items-center gap-1 cursor-pointer touch-manipulation transition-all whitespace-nowrap ${
            isLocked
              ? 'border-amber-300/75 bg-amber-500/25 text-amber-100'
              : eligibleLockSets.length > 0
                ? 'border-slate-500/50 bg-slate-800/85 text-slate-200 hover:border-amber-300/60'
                : 'border-slate-700/70 bg-slate-900/60 text-slate-500 cursor-not-allowed'
          }`}
        >
          {isLocked ? (
            <Lock className="w-2.5 h-2.5 text-amber-300" aria-hidden="true" />
          ) : (
            <Unlock className="w-2.5 h-2.5 text-slate-400" aria-hidden="true" />
          )}
          <span>{isLocked ? '幻化鎖定中' : '鎖定共鳴套裝效果'}</span>
        </button>
      </div>

      {activeDef && active.activeTier > 0 ? (
        <div
          className="rounded-lg border px-2 py-1.5 flex flex-col gap-1"
          style={{
            borderColor: `${activeDef.accentHex}66`,
            backgroundColor: `${activeDef.accentHex}14`,
          }}
        >
          <div className="flex items-center justify-between gap-1.5">
            <span
              className="text-[11px] font-bold flex items-center gap-1 truncate"
              style={{ color: activeDef.accentHex }}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                {activeDef.name} · {active.activeTier} 件共鳴生效
              </span>
            </span>
            {active.isTransmogLocked && (
              <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-300/50 text-amber-200 shrink-0">
                自由混搭中
              </span>
            )}
          </div>
          <p className="text-[10px] text-slate-200 leading-snug">
            <strong className="text-amber-200">{activeDef.twoPieceTitle}：</strong>
            {activeDef.twoPieceDesc}
          </p>
          {active.activeTier >= 4 && (
            <p className="text-[10px] text-slate-100 leading-snug">
              <strong className="text-sky-200">{activeDef.fourPieceTitle}：</strong>
              {activeDef.fourPieceDesc}
            </p>
          )}
        </div>
      ) : (
        <p className="text-[10px] text-slate-400 leading-snug">
          同時穿戴同主題 2 件或 4 件外觀（頭飾／毛色／背飾／刀光）即可啟動專屬戰鬥共鳴；擁有 ≥2 件後可開啟幻化鎖定自由混搭。
        </p>
      )}

      {isLocked && eligibleLockSets.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {eligibleLockSets.map((setId) => {
            const def = THEME_SET_DEFINITIONS[setId];
            const unlockedCount = getUnlockedSetPieceCount(setId, saveData.unlockedCosmetics);
            const selected = saveData.resonanceLock.setId === setId;
            return (
              <button
                key={setId}
                type="button"
                onClick={() => {
                  soundManager.unlock();
                  soundManager.playUiClick(1.06);
                  onSetResonanceLock?.({ enabled: true, setId });
                }}
                style={selected ? { borderColor: def.accentHex, color: def.accentHex } : undefined}
                className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer touch-manipulation ${
                  selected
                    ? 'bg-slate-800/95'
                    : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                {def.shortName} ({unlockedCount >= 4 ? '4件' : '2件'})
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-4 gap-1">
        {THEME_SET_ORDER.map((setId) => {
          const def = THEME_SET_DEFINITIONS[setId];
          const equippedCount = active.pieceCounts[setId] || 0;
          const unlockedCount = getUnlockedSetPieceCount(setId, saveData.unlockedCosmetics);
          return (
            <div
              key={setId}
              className="rounded-md border border-slate-700/60 bg-slate-950/65 px-1.5 py-1 text-center"
            >
              <div
                className="text-[9.5px] font-bold truncate"
                style={{ color: def.accentHex }}
              >
                {def.shortName}
              </div>
              <div className="text-[9px] text-slate-300 tabular-nums">
                穿{equippedCount}/藏{unlockedCount}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default ResonancePanelCard;
