import React from 'react';
import { ArrowLeft, Check, Lock, Sparkles } from 'lucide-react';
import {
  getActiveWeaponAwakeningState,
  SPIRIT_COSMETICS,
  SPIRIT_COSMETIC_ORDER,
  SPIRIT_SKILL_CONFIGS,
  SPIRIT_SKILL_ORDER,
  type SpiritCosmeticId,
  type SpiritSkillId,
} from '../game/forgeAndSpirits';
import {
  getHpUpgradeCost,
  getMaxHp,
  getWeaponUpgradeCost,
  MAX_UPGRADE_LEVEL,
  type AnyCosmeticId,
  type SaveData,
} from '../game/saveData';
import { soundManager } from '../game/sound';
import { WEAPON_LIST, type WeaponId } from '../game/weapons';
import {
  ECLIPSE_FAMILIARS,
  ECLIPSE_FAMILIAR_ORDER,
  type EclipseFamiliarId,
} from '../systems/eclipseFamiliar';
import { EclipseCraftTab } from './EclipseCraftTab';

export type ForgeTab = 'all' | 'craft' | 'weapons' | 'spirits';

export interface ForgePanelProps {
  /** 本地存檔資料（碎片、生命與武器鍛造等級、星靈外觀與輔助技） */
  saveData: SaveData;
  /** 關閉鍛造台返回篝火主選單 */
  onClose: () => void;
  /** 點擊強化生命上限祝福 */
  onUpgradeMaxHp?: () => void;
  /** 點擊強化指定武器鍛造等級 */
  onUpgradeWeapon?: (weaponId: WeaponId) => void;
  /** 使用狩獵素材與碎片鑄造主題傳說外觀 */
  onCraftCosmeticWithMaterials?: (cosmeticId: AnyCosmeticId) => void;
  /** 使用狩獵素材執行武器月蝕熔煉（0～3 階） */
  onRefineWeapon?: (weaponId: WeaponId) => void;
  /** 點擊解鎖或切換隨行星靈外觀頭飾／光暈 */
  onUnlockOrEquipSpiritCosmetic?: (cosmeticId: SpiritCosmeticId) => void;
  /** 點擊切換隨行星靈輔助技能（二選一） */
  onEquipSpiritSkill?: (skillId: SpiritSkillId) => void;
  /** 點擊解鎖或切換隨行月蝕使魔 */
  onUnlockOrEquipFamiliar?: (familiarId: EclipseFamiliarId) => void;
}

function toHexColor(colorNum: number): string {
  return `#${colorNum.toString(16).padStart(6, '0')}`;
}

export const ForgePanel: React.FC<ForgePanelProps> = ({
  saveData,
  onClose,
  onUpgradeMaxHp,
  onUpgradeWeapon,
  onCraftCosmeticWithMaterials,
  onRefineWeapon,
  onUnlockOrEquipSpiritCosmetic,
  onEquipSpiritSkill,
  onUnlockOrEquipFamiliar,
}) => {
  const [forgeTab, setForgeTab] = React.useState<ForgeTab>('all');

  const currentMaxHp = getMaxHp(saveData);
  const hpLevel = saveData.hpLevel;
  const isHpMaxed = hpLevel >= MAX_UPGRADE_LEVEL;
  const nextMaxHp = isHpMaxed ? currentMaxHp : currentMaxHp + 20;
  const hpUpgradeCost = getHpUpgradeCost(hpLevel);
  const canAffordHp = !isHpMaxed && saveData.shards >= hpUpgradeCost;

  const activeSpiritCosmetic =
    SPIRIT_COSMETICS[saveData.equippedSpiritCosmetic] ?? SPIRIT_COSMETICS.crescent_sprout;
  const activeSpiritSkill =
    SPIRIT_SKILL_CONFIGS[saveData.equippedSpiritSkill] ?? SPIRIT_SKILL_CONFIGS.heal_aura;

  const handleTabChange = (nextTab: ForgeTab): void => {
    soundManager.unlock();
    soundManager.playUiClick(nextTab === forgeTab ? 0.96 : 1.08);
    setForgeTab(nextTab);
  };

  const handleClose = (): void => {
    soundManager.unlock();
    soundManager.playUiClick(0.92);
    onClose();
  };

  return (
    <aside
      aria-label="月光鍛造與星靈養成面板"
      className="pointer-events-auto fixed top-[max(3.6rem,calc(env(safe-area-inset-top)+3.35rem))] bottom-[max(0.65rem,env(safe-area-inset-bottom))] right-[max(0.65rem,env(safe-area-inset-right))] z-20 w-[314px] sm:w-[348px] max-w-[calc(100vw-1.3rem-env(safe-area-inset-left)-env(safe-area-inset-right))] overflow-hidden rounded-2xl border border-[#cfa95a]/45 bg-slate-950/90 shadow-[0_20px_50px_rgba(0,0,0,0.72)] flex flex-col transition-all duration-300"
    >
      {/* 頂部固定標題列與分類分頁 */}
      <div className="shrink-0 px-3 py-2 border-b border-[#cfa95a]/25 bg-slate-950/95 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-wider text-[#f3d999] truncate">
              ⚒️ 月光鍛造台
            </h2>
            <p className="text-[11px] font-medium text-amber-200/75 truncate">
              屬性強化 · 武器覺醒 · 凱娜星靈
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="返回篝火"
            className="shrink-0 min-h-[36px] px-3 py-1 rounded-lg border border-[#cfa95a]/45 bg-slate-900/90 text-amber-100 hover:border-[#e7c87d]/80 hover:bg-slate-800/95 active:scale-95 transition-all duration-150 shadow-[0_2px_10px_rgba(0,0,0,0.45)] flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>返回</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1" role="tablist" aria-label="鍛造與星靈分類切換">
          {(
            [
              { id: 'all', label: '✨ 全部' },
              { id: 'craft', label: '🌋 獵龍鍛造' },
              { id: 'weapons', label: '⚒️ 鍛造覺醒' },
              { id: 'spirits', label: '🧚 凱娜星靈' },
            ] as const
          ).map((tab) => {
            const active = forgeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabChange(tab.id)}
                className={`min-h-[32px] px-1 py-1 rounded-lg border text-[10.5px] font-semibold transition-all cursor-pointer touch-manipulation whitespace-nowrap ${
                  active
                    ? 'border-amber-300/70 bg-amber-500/20 text-amber-100'
                    : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 中間獨立垂直捲動內容區 */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-2.5 sm:p-3 flex flex-col gap-3">
        {forgeTab === 'craft' && (
          <EclipseCraftTab
            saveData={saveData}
            onCraftCosmeticWithMaterials={onCraftCosmeticWithMaterials}
            onRefineWeapon={onRefineWeapon}
          />
        )}
        {(forgeTab === 'all' || forgeTab === 'weapons') && (
          <>
            {/* 區塊一：生命上限強化卡 */}
            <section className="rounded-xl border border-rose-400/35 bg-slate-900/75 p-2.5 sm:p-3 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-rose-100 truncate">
                  ❤️ 月光生命祝福（Lv.{hpLevel}/{MAX_UPGRADE_LEVEL}）
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-300 tabular-nums">
                  {isHpMaxed ? (
                    <span className="text-emerald-300">
                      最大生命值 {currentMaxHp} HP（已達上限）
                    </span>
                  ) : (
                    <span>
                      血量上限 <strong className="text-slate-100">{currentMaxHp}</strong> →{' '}
                      <strong className="text-emerald-300">{nextMaxHp}</strong>
                    </span>
                  )}
                </div>
              </div>

              {isHpMaxed ? (
                <span className="shrink-0 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-amber-400/55 bg-amber-500/15 text-[11px] font-bold text-amber-300 whitespace-nowrap flex items-center">
                  MAX
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.unlock();
                    if (!canAffordHp) {
                      soundManager.playUiLocked();
                      return;
                    }
                    onUpgradeMaxHp?.();
                  }}
                  aria-disabled={!canAffordHp}
                  className={`shrink-0 min-h-[36px] px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold tabular-nums whitespace-nowrap touch-manipulation transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                    canAffordHp
                      ? 'border-amber-300/75 bg-amber-500/20 text-amber-100 hover:bg-amber-500/35 active:scale-95 cursor-pointer'
                      : 'border-slate-700 bg-slate-900/75 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  💎 {hpUpgradeCost} 強化
                </button>
              )}
            </section>

            {/* 區塊二：武器鍛造與 +3 / +5 進階覺醒詞條 */}
            <section className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <h3 className="text-xs font-semibold tracking-wider text-slate-200">
                  武器鍛造與進階詞條覺醒
                </h3>
                <span className="text-[11px] text-slate-400">每級 +15% · +3/+5 覺醒</span>
              </div>

              {WEAPON_LIST.map((weapon) => {
                const isUnlocked = saveData.unlockedWeapons.includes(weapon.id);
                const isEquipped = saveData.equippedWeapon === weapon.id;
                const lv = saveData.weaponLevels[weapon.id] || 0;
                const isMaxed = lv >= MAX_UPGRADE_LEVEL;
                const cost = getWeaponUpgradeCost(lv);
                const canAfford = isUnlocked && !isMaxed && saveData.shards >= cost;
                const accentHex = toHexColor(weapon.themeColor);
                const awakening = getActiveWeaponAwakeningState(weapon.id, lv);

                return (
                  <div
                    key={`forge-${weapon.id}`}
                    className={`rounded-xl border p-2.5 flex flex-col gap-2 transition-all duration-150 ${
                      isUnlocked
                        ? isEquipped
                          ? 'border-amber-300/45 bg-slate-900/80'
                          : 'border-slate-500/30 bg-slate-900/65'
                        : 'border-slate-700/60 bg-slate-900/40 opacity-85'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          <span
                            className="inline-block w-2 h-2 rounded-full shrink-0"
                            style={{
                              backgroundColor: accentHex,
                              boxShadow: `0 0 8px ${accentHex}`,
                            }}
                            aria-hidden="true"
                          />
                          <span className="text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap">
                            {weapon.name}
                          </span>
                          <span
                            className="shrink-0 text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-slate-800/90"
                            style={{ color: accentHex }}
                          >
                            +{lv}
                          </span>
                          {isEquipped && (
                            <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-amber-200">
                              裝備中
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-300 tabular-nums">
                          攻擊加成{' '}
                          <span className="text-amber-200 font-semibold">
                            +{lv * 15 + (saveData.weaponRefinements?.[weapon.id] || 0) * 12}%
                          </span>
                          {(saveData.weaponRefinements?.[weapon.id] || 0) > 0 && (
                            <span className="text-rose-300 ml-1">
                              (熔煉★{saveData.weaponRefinements[weapon.id]})
                            </span>
                          )}
                          <span className="text-slate-500 mx-1">·</span>
                          <span className="text-slate-400">
                            覺醒 {awakening.unlockedPerks.length}/{awakening.perks.length}
                          </span>
                        </div>
                      </div>

                      {!isUnlocked ? (
                        <span className="shrink-0 text-[11px] font-medium text-slate-400 whitespace-nowrap">
                          需於衣櫃解鎖
                        </span>
                      ) : isMaxed ? (
                        <span className="shrink-0 min-h-[36px] px-2.5 py-1.5 rounded-lg border border-amber-400/55 bg-amber-500/15 text-[11px] font-bold text-amber-300 whitespace-nowrap flex items-center">
                          MAX
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.unlock();
                            if (!canAfford) {
                              soundManager.playUiLocked();
                              return;
                            }
                            onUpgradeWeapon?.(weapon.id);
                          }}
                          aria-disabled={!canAfford}
                          className={`shrink-0 min-h-[36px] px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold tabular-nums whitespace-nowrap touch-manipulation transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                            canAfford
                              ? 'border-sky-400/70 bg-sky-500/20 text-sky-100 hover:bg-sky-500/35 active:scale-95 cursor-pointer'
                              : 'border-slate-700 bg-slate-900/75 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          💎 {cost} 鍛造
                        </button>
                      )}
                    </div>

                    {/* +3 與 +5 覺醒詞條狀態清單 */}
                    <div className="flex flex-col gap-1.5 pt-1.5 border-t border-slate-700/45">
                      {awakening.perks.map((perk) => {
                        const unlocked = lv >= perk.tier;
                        return (
                          <div
                            key={perk.id}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] leading-snug transition-colors ${
                              unlocked
                                ? 'border-emerald-400/35 bg-emerald-950/35 text-emerald-100'
                                : 'border-slate-700/45 bg-slate-950/45 text-slate-400'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-semibold flex items-center gap-1 min-w-0 truncate">
                                <span
                                  className={`shrink-0 px-1 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                                    unlocked
                                      ? 'bg-emerald-500/25 text-emerald-200'
                                      : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  +{perk.tier}
                                </span>
                                <span
                                  className={
                                    unlocked ? 'text-amber-100 truncate' : 'text-slate-300 truncate'
                                  }
                                >
                                  {perk.name}
                                </span>
                              </span>
                              {unlocked ? (
                                <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-300 whitespace-nowrap">
                                  <Check className="w-3 h-3" aria-hidden="true" />
                                  已覺醒
                                </span>
                              ) : (
                                <span className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-medium text-slate-500 whitespace-nowrap">
                                  <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                                  未解鎖
                                </span>
                              )}
                            </div>
                            <p
                              className={`mt-0.5 text-[10px] leading-relaxed ${
                                unlocked ? 'text-slate-200/90' : 'text-slate-400/80'
                              }`}
                            >
                              {perk.summary}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </section>
          </>
        )}

        {(forgeTab === 'all' || forgeTab === 'spirits') && (
          <>
            {/* 區塊三：《凱娜》隨行星靈外觀頭飾／光暈養成 */}
            <section className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wider text-cyan-100 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  <span>《凱娜》隨行星靈外觀</span>
                </h3>
                <span className="text-[11px] text-slate-400 truncate">
                  目前：{activeSpiritCosmetic.name}
                </span>
              </div>

              {SPIRIT_COSMETIC_ORDER.map((cosmeticId) => {
                const cfg = SPIRIT_COSMETICS[cosmeticId];
                const isUnlocked = saveData.unlockedSpiritCosmetics.includes(cosmeticId);
                const isEquipped = saveData.equippedSpiritCosmetic === cosmeticId;
                const canAfford = saveData.shards >= cfg.unlockCost;
                const coreCss = toHexColor(cfg.coreHex);
                const auraCss = toHexColor(cfg.auraHex);
                const haloCss = toHexColor(cfg.haloHex);

                return (
                  <button
                    key={cosmeticId}
                    type="button"
                    onClick={() => {
                      soundManager.unlock();
                      if (!isUnlocked && !canAfford) {
                        soundManager.playUiLocked();
                        return;
                      }
                      onUnlockOrEquipSpiritCosmetic?.(cosmeticId);
                    }}
                    style={
                      isEquipped
                        ? {
                            borderColor: cfg.accentHex,
                            boxShadow: `0 0 16px ${cfg.accentHex}2e`,
                          }
                        : undefined
                    }
                    className={`w-full min-h-[48px] text-left rounded-xl border p-2.5 transition-all duration-150 touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                      isEquipped
                        ? 'bg-slate-900/90'
                        : isUnlocked
                          ? 'border-slate-500/35 bg-slate-900/65 hover:border-slate-400/60 active:scale-[0.985]'
                          : 'border-slate-700/60 bg-slate-900/45 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {/* 星靈雙層發光色樣預覽點 */}
                        <span
                          className="shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center"
                          style={{
                            borderColor: haloCss,
                            backgroundColor: coreCss,
                            boxShadow: `0 0 10px ${auraCss}`,
                          }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                            {cfg.name}
                          </div>
                          <div className="text-[10px] tracking-wider uppercase text-slate-400 truncate">
                            {cfg.subtitle}
                          </div>
                        </div>
                      </div>

                      {isEquipped ? (
                        <span
                          className="shrink-0 px-2 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                          style={{
                            borderColor: `${cfg.accentHex}88`,
                            backgroundColor: `${cfg.accentHex}22`,
                            color: cfg.accentHex,
                          }}
                        >
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>伴隨中</span>
                        </span>
                      ) : isUnlocked ? (
                        <span className="shrink-0 px-2 py-1 rounded-md border border-slate-500/45 bg-slate-800/80 text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                          點擊切換
                        </span>
                      ) : (
                        <span
                          className={`shrink-0 px-2 py-1 rounded-md border text-[11px] font-semibold tabular-nums flex items-center gap-1 whitespace-nowrap ${
                            canAfford
                              ? 'border-sky-400/65 bg-sky-500/20 text-sky-100'
                              : 'border-slate-700 bg-slate-900/80 text-slate-500'
                          }`}
                        >
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>💎 {cfg.unlockCost} 解鎖</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300/90">
                      {cfg.summary}
                    </p>
                  </button>
                );
              })}
            </section>

            {/* 區塊四：星靈輔助技能二選一 */}
            <section className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wider text-emerald-100">
                  星靈輔助技能（二選一）
                </h3>
                <span className="text-[11px] text-slate-400 truncate">
                  啟用：{activeSpiritSkill.name}
                </span>
              </div>

              {SPIRIT_SKILL_ORDER.map((skillId) => {
                const skill = SPIRIT_SKILL_CONFIGS[skillId];
                const isSelected = saveData.equippedSpiritSkill === skillId;

                return (
                  <button
                    key={skillId}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      soundManager.unlock();
                      onEquipSpiritSkill?.(skillId);
                    }}
                    style={
                      isSelected
                        ? {
                            borderColor: skill.accentHex,
                            boxShadow: `0 0 16px ${skill.accentHex}28`,
                          }
                        : undefined
                    }
                    className={`w-full min-h-[48px] text-left rounded-xl border p-2.5 transition-all duration-150 touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                      isSelected
                        ? 'bg-slate-900/90'
                        : 'border-slate-600/35 bg-slate-900/60 hover:border-slate-400/60 active:scale-[0.985]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold"
                          style={{
                            backgroundColor: `${skill.accentHex}24`,
                            color: skill.accentHex,
                          }}
                        >
                          {skill.planLabel}
                        </span>
                        <span className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                          {skill.name}
                        </span>
                      </div>

                      {isSelected ? (
                        <span
                          className="shrink-0 px-2 py-0.5 rounded-md border text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                          style={{
                            borderColor: `${skill.accentHex}80`,
                            backgroundColor: `${skill.accentHex}20`,
                            color: skill.accentHex,
                          }}
                        >
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>啟用中</span>
                        </span>
                      ) : (
                        <span className="shrink-0 text-[11px] font-medium text-slate-400 whitespace-nowrap">
                          點擊切換
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300/90">
                      {skill.summary}
                    </p>
                  </button>
                );
              })}
            </section>

            {/* 區塊五：隨行月蝕使魔 */}
            <section className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-xs font-semibold tracking-wider text-purple-200">
                  🦊 隨行月蝕使魔（自動吸材＋破綻警示）
                </h3>
                <span className="text-[11px] text-slate-400 truncate">
                  伴隨：{ECLIPSE_FAMILIARS[saveData.equippedFamiliar]?.name ?? '影絨使魔'}
                </span>
              </div>

              {ECLIPSE_FAMILIAR_ORDER.map((familiarId) => {
                const cfg = ECLIPSE_FAMILIARS[familiarId];
                const isUnlocked = saveData.unlockedFamiliars.includes(familiarId);
                const isEquipped = saveData.equippedFamiliar === familiarId;
                const canAfford = saveData.shards >= cfg.unlockCost;

                return (
                  <button
                    key={familiarId}
                    type="button"
                    onClick={() => {
                      soundManager.unlock();
                      if (!isUnlocked && !canAfford) {
                        soundManager.playUiLocked();
                        return;
                      }
                      onUnlockOrEquipFamiliar?.(familiarId);
                    }}
                    style={
                      isEquipped
                        ? {
                            borderColor: cfg.accentCss,
                            boxShadow: `0 0 16px ${cfg.accentCss}2e`,
                          }
                        : undefined
                    }
                    className={`w-full min-h-[48px] text-left rounded-xl border p-2.5 transition-all duration-150 touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-300 ${
                      isEquipped
                        ? 'bg-slate-900/90'
                        : isUnlocked
                          ? 'border-slate-500/35 bg-slate-900/65 hover:border-slate-400/60 active:scale-[0.985]'
                          : 'border-slate-700/60 bg-slate-900/45 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="shrink-0 w-6 h-6 rounded-full border-2"
                          style={{
                            borderColor: toHexColor(cfg.secondaryHex),
                            backgroundColor: toHexColor(cfg.primaryHex),
                            boxShadow: `0 0 10px ${cfg.accentCss}`,
                          }}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                            {cfg.name}
                          </div>
                          <div className="text-[10px] tracking-wider uppercase text-slate-400 truncate">
                            {cfg.subtitle} · 吸材 +{cfg.orbMagnetBonusRadius}m
                          </div>
                        </div>
                      </div>

                      {isEquipped ? (
                        <span
                          className="shrink-0 px-2 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1 whitespace-nowrap"
                          style={{
                            borderColor: `${cfg.accentCss}88`,
                            backgroundColor: `${cfg.accentCss}22`,
                            color: cfg.accentCss,
                          }}
                        >
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>同行中</span>
                        </span>
                      ) : isUnlocked ? (
                        <span className="shrink-0 px-2 py-1 rounded-md border border-slate-500/45 bg-slate-800/80 text-[11px] font-semibold text-slate-200 whitespace-nowrap">
                          點擊切換
                        </span>
                      ) : (
                        <span
                          className={`shrink-0 px-2 py-1 rounded-md border text-[11px] font-semibold tabular-nums flex items-center gap-1 whitespace-nowrap ${
                            canAfford
                              ? 'border-purple-400/65 bg-purple-500/20 text-purple-100'
                              : 'border-slate-700 bg-slate-900/80 text-slate-500'
                          }`}
                        >
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>💎 {cfg.unlockCost} 解鎖</span>
                        </span>
                      )}
                    </div>

                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300/90">
                      {cfg.summary}
                    </p>
                  </button>
                );
              })}
            </section>
          </>
        )}
      </div>
    </aside>
  );
};

export default ForgePanel;
