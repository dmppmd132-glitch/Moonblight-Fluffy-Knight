import React from 'react';
import { ArrowLeft, Check, Lock } from 'lucide-react';
import { isCosmeticConditionMet, type SaveData } from '../game/saveData';
import {
  CLOAK_CONFIGS,
  CLOAK_ORDER,
  CLOAK_PRICES,
  SKIN_CONFIGS,
  SKIN_DESCRIPTIONS,
  SKIN_ORDER,
  SKIN_PRICES,
  type CloakId,
  type SkinId,
} from '../game/skinConfigs';
import { soundManager } from '../game/sound';
import { WEAPON_CONFIGS, WEAPON_LIST, type WeaponId } from '../game/weapons';
import {
  COSMETIC_CATALOG_BY_CATEGORY,
  COSMETIC_CATEGORY_LABELS,
  COSMETIC_CATEGORY_ORDER,
  COSMETIC_RARITY_LABELS,
  type AnyCosmeticId,
  type AnyCosmeticItem,
  type CosmeticCategory,
} from '../game/cosmeticCatalog';

import type { ResonanceLockState } from '../systems/fashionResonance';
import { ResonancePanelCard } from './ResonancePanelCard';

export type WardrobeTab = 'all' | 'skins' | 'cloaks' | 'weapons' | CosmeticCategory;

export interface WardrobePanelProps {
  saveData: SaveData;
  onClose: () => void;
  onUnlockOrEquipSkin: (skinId: SkinId) => void;
  onUnlockOrEquipCloak?: (cloakId: CloakId) => void;
  onUnlockOrEquipWeapon: (weaponId: WeaponId) => void;
  onUnlockOrEquipCosmetic?: (cosmeticId: AnyCosmeticId) => void;
  onUnequipCosmetic?: (category: CosmeticCategory) => void;
  onSetResonanceLock?: (lockState: ResonanceLockState) => void;
}

function toHexColor(colorNum: number): string {
  return `#${colorNum.toString(16).padStart(6, '0')}`;
}

const THEME_SET_FILTERS = [
  '全部',
  '鬼武龍骨',
  '聖輝天翼',
  '幽冥死神',
  '賽博月兔',
  '羽翼光翼',
  '血月神官',
  '星界機甲',
  '雷鳴妖狐',
  '深淵幽靈',
] as const;

const WING_BACK_TEMPLATES = new Set([
  'dark_wings',
  'holy_wings',
  'mecha_wings',
  'seraph_six_wings',
  'starlight_wings',
  'dawn_wings',
  'bloodmoon_wings',
  'thunder_wings',
  'nether_wings',
]);

export const WardrobePanel: React.FC<WardrobePanelProps> = ({
  saveData,
  onClose,
  onUnlockOrEquipSkin,
  onUnlockOrEquipCloak,
  onUnlockOrEquipWeapon,
  onUnlockOrEquipCosmetic,
  onUnequipCosmetic,
  onSetResonanceLock,
}) => {
  const [wardrobeTab, setWardrobeTab] = React.useState<WardrobeTab>('headgear');
  const [themeFilter, setThemeFilter] = React.useState<(typeof THEME_SET_FILTERS)[number]>('全部');
  const equippedWeaponConfig =
    WEAPON_CONFIGS[saveData.equippedWeapon] ?? WEAPON_CONFIGS.greatsword;
  const equippedWeaponAccent = toHexColor(equippedWeaponConfig.themeColor);

  const handleTabChange = (nextTab: WardrobeTab): void => {
    soundManager.unlock();
    soundManager.playUiClick(nextTab === wardrobeTab ? 0.96 : 1.08);
    setWardrobeTab(nextTab);
  };

  const handleClose = (): void => {
    soundManager.unlock();
    soundManager.playUiClick(0.92);
    onClose();
  };

  return (
    <aside
      aria-label="騎士衣櫃面板"
      className="pointer-events-auto fixed top-[max(3.6rem,calc(env(safe-area-inset-top)+3.35rem))] bottom-[max(0.65rem,env(safe-area-inset-bottom))] right-[max(0.65rem,env(safe-area-inset-right))] z-20 w-[308px] sm:w-[338px] max-w-[calc(100vw-1.3rem-env(safe-area-inset-left)-env(safe-area-inset-right))] overflow-hidden rounded-2xl border border-slate-400/25 bg-slate-950/90 shadow-[0_20px_50px_rgba(0,0,0,0.72)] flex flex-col transition-all duration-300"
    >
      {/* 頂部固定標題列與分類分頁 */}
      <div className="shrink-0 px-3 py-2 border-b border-[#cfa95a]/25 bg-slate-950/95 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-bold tracking-wider text-[#f3d999] truncate">
              🎭 騎士衣櫃
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              多部位混搭商城 · 即時 3D 試穿預覽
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

        <div className="grid grid-cols-4 gap-1" role="tablist" aria-label="衣櫃分類切換">
          {(
            [
              { id: 'headgear', label: '👑 頭飾' },
              { id: 'back', label: '🪽 背飾' },
              { id: 'furColor', label: '🎨 毛色' },
              { id: 'trailStyle', label: '✨ 刀光' },
              { id: 'skins', label: '🎭 造型' },
              { id: 'cloaks', label: '🧥 披風' },
              { id: 'weapons', label: '⚔️ 武器' },
              { id: 'all', label: '📦 全部' },
            ] as const
          ).map((tab) => {
            const active = wardrobeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabChange(tab.id)}
                className={`min-h-[28px] px-1 py-1 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer touch-manipulation whitespace-nowrap ${
                  active
                    ? 'border-amber-300/75 bg-amber-500/22 text-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.16)]'
                    : 'border-slate-700/70 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-2.5 sm:p-3 flex flex-col gap-3">
        <ResonancePanelCard saveData={saveData} onSetResonanceLock={onSetResonanceLock} />
        {(wardrobeTab === 'all' ||
          wardrobeTab === 'headgear' ||
          wardrobeTab === 'back' ||
          wardrobeTab === 'furColor' ||
          wardrobeTab === 'trailStyle') && (
          <div
            aria-label="主題套裝篩選"
            className="flex flex-wrap items-center gap-1 pb-1 border-b border-slate-400/15"
          >
            {THEME_SET_FILTERS.map((theme) => {
              const active = themeFilter === theme;
              return (
                <button
                  key={theme}
                  type="button"
                  onClick={() => {
                    soundManager.unlock();
                    soundManager.playUiClick(active ? 0.96 : 1.06);
                    setThemeFilter(theme);
                    if (theme === '羽翼光翼' && wardrobeTab !== 'back' && wardrobeTab !== 'all') {
                      setWardrobeTab('back');
                    }
                  }}
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold transition-all cursor-pointer touch-manipulation whitespace-nowrap ${
                    active
                      ? 'border-amber-300/75 bg-amber-500/22 text-amber-100'
                      : 'border-slate-700/70 bg-slate-900/65 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  {theme === '全部' ? '✨ 全品項' : theme === '羽翼光翼' ? '🪽 羽翼光翼' : theme}
                </button>
              );
            })}
          </div>
        )}

        {/* 豪華版多部位外觀搭配商城區（頭飾 / 背飾 / 毛色 / 刀光） */}
        {COSMETIC_CATEGORY_ORDER.filter(
          (cat) => wardrobeTab === 'all' || wardrobeTab === cat
        ).map((category, idx) => {
          const meta = COSMETIC_CATEGORY_LABELS[category];
          const allItems = COSMETIC_CATALOG_BY_CATEGORY[category] as readonly AnyCosmeticItem[];
          const items =
            themeFilter === '全部'
              ? allItems
              : themeFilter === '羽翼光翼'
                ? allItems.filter(
                    (it) => it.category === 'back' && WING_BACK_TEMPLATES.has(it.template)
                  )
                : allItems.filter((it) => it.themeSet === themeFilter);
          const currentEquippedId = saveData.equippedCosmetics[category];
          const unlockedCount = allItems.filter(
            (it) => it.price <= 0 || saveData.unlockedCosmetics.includes(it.id)
          ).length;

          return (
            <section
              key={category}
              className={`${
                wardrobeTab === 'all' && idx > 0 ? 'pt-3 border-t border-slate-400/15 ' : ''
              }flex flex-col gap-2`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-semibold tracking-wider text-slate-100 truncate">
                    {meta.title}
                  </h3>
                  <p className="text-[10px] text-slate-400 truncate">{meta.emptyHint}</p>
                </div>
                <div className="shrink-0 flex items-center gap-1.5">
                  {currentEquippedId !== null && (
                    <button
                      type="button"
                      onClick={() => {
                        soundManager.unlock();
                        soundManager.playUiClick(0.94);
                        onUnequipCosmetic?.(category);
                      }}
                      className="px-2 py-0.5 rounded-md border border-slate-500/50 bg-slate-800/80 text-[10px] font-semibold text-slate-200 hover:border-amber-300/60 hover:text-amber-100 active:scale-95 transition-all cursor-pointer whitespace-nowrap touch-manipulation"
                    >
                      恢復預設
                    </button>
                  )}
                  <span className="text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
                    {unlockedCount}/{allItems.length}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {items.map((item) => {
                  const isUnlocked =
                    item.price <= 0 || saveData.unlockedCosmetics.includes(item.id);
                  const isEquipped = currentEquippedId === item.id;
                  const canAfford = saveData.shards >= item.price;
                  const rarityMeta = COSMETIC_RARITY_LABELS[item.rarity];

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        soundManager.unlock();
                        if (isEquipped) {
                          soundManager.playUiClick(0.95);
                          onUnequipCosmetic?.(category);
                          return;
                        }
                        if (!isUnlocked && !canAfford) {
                          soundManager.playUiLocked();
                          return;
                        }
                        onUnlockOrEquipCosmetic?.(item.id);
                      }}
                      style={
                        isEquipped
                          ? {
                              borderColor: item.accentHex,
                              boxShadow: `0 0 14px ${item.accentHex}30`,
                            }
                          : undefined
                      }
                      className={`p-2 rounded-xl border text-left transition-all duration-150 cursor-pointer touch-manipulation active:scale-[0.98] flex flex-col justify-between gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        isEquipped
                          ? 'bg-slate-900/90'
                          : isUnlocked
                            ? 'border-slate-500/25 bg-slate-900/55 hover:border-slate-400/60 hover:bg-slate-900/80'
                            : canAfford
                              ? 'border-sky-400/50 bg-slate-900/65 hover:border-sky-300/80 hover:bg-slate-900/85'
                              : 'border-slate-700/60 bg-slate-900/40 opacity-80 hover:border-slate-600'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-sm shrink-0 border border-white/25"
                            style={{
                              backgroundColor: item.swatchHex,
                              boxShadow: `0 0 8px ${item.accentHex}`,
                            }}
                            aria-hidden="true"
                          />
                          <div className="flex items-center gap-1 min-w-0">
                            {item.themeSet && (
                              <span className="text-[8.5px] px-1 py-0.2 rounded border border-slate-600/70 bg-slate-800/90 text-slate-300 truncate max-w-[56px]">
                                {item.themeSet}
                              </span>
                            )}
                            <span
                              className={`text-[9px] px-1.5 py-0.2 rounded border font-semibold shrink-0 ${rarityMeta.badgeClass}`}
                            >
                              {rarityMeta.label}
                            </span>
                          </div>
                        </div>
                        <div className="mt-1 text-xs font-semibold text-slate-100 leading-tight truncate">
                          {item.name}
                        </div>
                        <p className="mt-0.5 text-[10px] text-slate-400 leading-snug line-clamp-2">
                          {item.summary}
                        </p>
                      </div>

                      <div className="pt-1 border-t border-slate-700/40 flex items-center justify-between gap-1">
                        {isEquipped ? (
                          <span
                            className="w-full py-0.5 rounded-md border text-[10px] font-semibold flex items-center justify-center gap-1"
                            style={{
                              color: item.accentHex,
                              borderColor: `${item.accentHex}75`,
                              backgroundColor: `${item.accentHex}1f`,
                            }}
                          >
                            <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>穿戴中 · 點擊卸下</span>
                          </span>
                        ) : isUnlocked ? (
                          <span className="w-full py-0.5 rounded-md border border-slate-500/35 bg-slate-800/75 text-[10px] font-medium text-slate-200 text-center">
                            點擊穿戴
                          </span>
                        ) : (
                          <span
                            className={`w-full py-0.5 rounded-md border text-[10px] font-semibold tabular-nums flex items-center justify-center gap-1 ${
                              canAfford
                                ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                                : 'border-slate-700/80 bg-slate-900/60 text-slate-400/85'
                            }`}
                          >
                            <Lock className="w-2.5 h-2.5 shrink-0 opacity-70" aria-hidden="true" />
                            <span>💎 {item.price}</span>
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        {/* 造型切換卡片區 */}
        {(wardrobeTab === 'all' || wardrobeTab === 'skins') && (
          <section
            className={`${wardrobeTab === 'all' ? 'pt-3 border-t border-slate-400/15 ' : ''}flex flex-col gap-2`}
          >
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs sm:text-sm font-semibold tracking-wider text-slate-200">
                騎士造型
              </h3>
              <span className="text-[11px] text-slate-400 tabular-nums">
                已解鎖 {saveData.unlockedSkins.length} / {SKIN_ORDER.length}
              </span>
            </div>

            {SKIN_ORDER.map((skinId) => {
              const skinCfg = SKIN_CONFIGS[skinId];
              const skinMeta = SKIN_DESCRIPTIONS[skinId];
              const price = SKIN_PRICES[skinId];
              const conditionReady = isCosmeticConditionMet(skinCfg.unlockCondition, saveData);
              const isUnlocked = saveData.unlockedSkins.includes(skinId) || conditionReady;
              const isEquipped = saveData.equippedSkin === skinId;
              const canAfford = saveData.shards >= price;
              const trailHex = toHexColor(skinCfg.trailColor);

              return (
                <button
                  key={skinId}
                  type="button"
                  onClick={() => {
                    soundManager.unlock();
                    if (!isUnlocked && !canAfford) {
                      soundManager.playUiLocked();
                      return;
                    }
                    onUnlockOrEquipSkin(skinId);
                  }}
                  style={
                    isEquipped
                      ? {
                          borderColor: skinMeta.accent,
                          boxShadow: `0 0 18px ${skinMeta.accent}2b`,
                        }
                      : undefined
                  }
                  className={`w-full p-2.5 rounded-xl border text-left transition-all duration-150 cursor-pointer touch-manipulation active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    isEquipped
                      ? 'bg-slate-900/85'
                      : isUnlocked
                        ? 'border-slate-500/25 bg-slate-900/55 hover:border-slate-400/60 hover:bg-slate-900/80'
                        : canAfford
                          ? 'border-sky-400/50 bg-slate-900/65 hover:border-sky-300/80 hover:bg-slate-900/85'
                          : 'border-slate-700/60 bg-slate-900/45 opacity-80 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="inline-block w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: skinMeta.accent,
                            boxShadow: `0 0 8px ${skinMeta.accent}`,
                          }}
                          aria-hidden="true"
                        />
                        <span className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                          {skinCfg.name}（{skinMeta.subtitle}）
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400 truncate">
                        {skinMeta.summary}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-300/85 truncate">
                        <span
                          className="inline-block w-2 h-2 rounded-sm shrink-0"
                          style={{ backgroundColor: trailHex, boxShadow: `0 0 6px ${trailHex}` }}
                          aria-hidden="true"
                        />
                        <span className="truncate">滑翔尾跡：{skinMeta.trailLabel}</span>
                      </div>
                    </div>

                    {isEquipped ? (
                      <span
                        className="shrink-0 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap flex items-center gap-1"
                        style={{
                          color: skinMeta.accent,
                          borderColor: `${skinMeta.accent}80`,
                          backgroundColor: `${skinMeta.accent}1f`,
                        }}
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>穿戴中</span>
                      </span>
                    ) : isUnlocked ? (
                      <span className="shrink-0 px-2.5 py-1 rounded-lg border border-slate-400/35 bg-slate-800/75 text-[11px] font-medium text-slate-100 whitespace-nowrap">
                        點擊穿戴
                      </span>
                    ) : (
                      <span
                        className={`shrink-0 px-2.5 py-1 rounded-lg border text-[11px] font-semibold tabular-nums whitespace-nowrap flex items-center gap-1 ${
                          canAfford
                            ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                            : 'border-slate-700/80 bg-slate-900/60 text-slate-400/85'
                        }`}
                      >
                        <Lock className="w-3 h-3 shrink-0 opacity-65" aria-hidden="true" />
                        <span>💎 {price} 解鎖</span>
                      </span>
                    )}
                  </div>
                  {!isUnlocked && (
                    <p className="mt-1.5 text-[10px] text-amber-200/80 leading-snug">
                      解鎖條件：{skinCfg.unlockCondition.label}
                      {!canAfford ? `（尚缺 ${price - saveData.shards} 顆碎片）` : ''}
                    </p>
                  )}
                </button>
              );
            })}
          </section>
        )}

        {/* 短版肩披風收集區 */}
        {(wardrobeTab === 'all' || wardrobeTab === 'cloaks') && (
          <section
            className={`${wardrobeTab === 'all' ? 'pt-3 border-t border-slate-400/15 ' : ''}flex flex-col gap-2`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-xs sm:text-sm font-semibold tracking-wider text-slate-200">
                短肩披風收藏
              </h3>
              <span className="text-[11px] text-slate-400 tabular-nums">
                已收集 {saveData.unlockedCloaks.length} / {CLOAK_ORDER.length}
              </span>
            </div>

            {CLOAK_ORDER.map((cloakId) => {
              const cloakCfg = CLOAK_CONFIGS[cloakId];
              const price = CLOAK_PRICES[cloakId];
              const conditionReady = isCosmeticConditionMet(cloakCfg.unlockCondition, saveData);
              const isUnlocked = saveData.unlockedCloaks.includes(cloakId) || conditionReady;
              const isEquipped = saveData.equippedCloak === cloakId;
              const canAfford = saveData.shards >= price;
              const trailHex = toHexColor(cloakCfg.trailColor);

              return (
                <button
                  key={cloakId}
                  type="button"
                  onClick={() => {
                    soundManager.unlock();
                    if (!isUnlocked && !canAfford) {
                      soundManager.playUiLocked();
                      return;
                    }
                    onUnlockOrEquipCloak?.(cloakId);
                  }}
                  style={
                    isEquipped
                      ? {
                          borderColor: cloakCfg.accentHex,
                          boxShadow: `0 0 18px ${cloakCfg.accentHex}2b`,
                        }
                      : undefined
                  }
                  className={`w-full p-2.5 rounded-xl border text-left transition-all duration-150 cursor-pointer touch-manipulation active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    isEquipped
                      ? 'bg-slate-900/85'
                      : isUnlocked
                        ? 'border-slate-500/25 bg-slate-900/55 hover:border-slate-400/60 hover:bg-slate-900/80'
                        : canAfford
                          ? 'border-sky-400/50 bg-slate-900/65 hover:border-sky-300/80 hover:bg-slate-900/85'
                          : 'border-slate-700/60 bg-slate-900/45 opacity-80 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="inline-block w-2 h-2 rounded-full shrink-0"
                          style={{
                            backgroundColor: cloakCfg.accentHex,
                            boxShadow: `0 0 8px ${cloakCfg.accentHex}`,
                          }}
                          aria-hidden="true"
                        />
                        <span className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                          {cloakCfg.name}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400 truncate">
                        {cloakCfg.summary}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-[10px] text-slate-300/85 truncate">
                        <span
                          className="inline-block w-2 h-2 rounded-sm shrink-0"
                          style={{ backgroundColor: trailHex, boxShadow: `0 0 6px ${trailHex}` }}
                          aria-hidden="true"
                        />
                        <span className="truncate">滑翔尾跡：{cloakCfg.trailLabel}</span>
                      </div>
                    </div>

                    {isEquipped ? (
                      <span
                        className="shrink-0 px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap flex items-center gap-1"
                        style={{
                          color: cloakCfg.accentHex,
                          borderColor: `${cloakCfg.accentHex}80`,
                          backgroundColor: `${cloakCfg.accentHex}1f`,
                        }}
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>披戴中</span>
                      </span>
                    ) : isUnlocked ? (
                      <span className="shrink-0 px-2.5 py-1 rounded-lg border border-slate-400/35 bg-slate-800/75 text-[11px] font-medium text-slate-100 whitespace-nowrap">
                        點擊披戴
                      </span>
                    ) : (
                      <span
                        className={`shrink-0 px-2.5 py-1 rounded-lg border text-[11px] font-semibold tabular-nums whitespace-nowrap flex items-center gap-1 ${
                          canAfford
                            ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                            : 'border-slate-700/80 bg-slate-900/60 text-slate-400/85'
                        }`}
                      >
                        <Lock className="w-3 h-3 shrink-0 opacity-65" aria-hidden="true" />
                        <span>💎 {price} 解鎖</span>
                      </span>
                    )}
                  </div>
                  {!isUnlocked && (
                    <p className="mt-1.5 text-[10px] text-amber-200/80 leading-snug">
                      解鎖條件：{cloakCfg.unlockCondition.label}
                      {!canAfford ? `（尚缺 ${price - saveData.shards} 顆碎片）` : ''}
                    </p>
                  )}
                </button>
              );
            })}
          </section>
        )}

        {/* 武器庫：六把武器解鎖、裝備與即時 3D 預覽 */}
        {(wardrobeTab === 'all' || wardrobeTab === 'weapons') && (
          <section
            className={`${wardrobeTab === 'all' ? 'pt-3 border-t border-slate-400/15 ' : ''}flex flex-col gap-2`}
          >
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs sm:text-sm font-semibold tracking-wider text-slate-200">
                武器庫
              </h3>
              <span className="text-[11px] text-slate-400 tabular-nums">
                已解鎖 {saveData.unlockedWeapons.length} / {WEAPON_LIST.length}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {WEAPON_LIST.map((weapon) => {
                const isEquipped = saveData.equippedWeapon === weapon.id;
                const isUnlocked = saveData.unlockedWeapons.includes(weapon.id);
                const canAfford = saveData.shards >= weapon.unlockCost;
                const accentHex = toHexColor(weapon.themeColor);
                const isKatana = weapon.id === 'katana';

                return (
                  <button
                    key={weapon.id}
                    type="button"
                    onClick={() => {
                      soundManager.unlock();
                      if (!isUnlocked && !canAfford) {
                        soundManager.playUiLocked();
                        return;
                      }
                      onUnlockOrEquipWeapon(weapon.id);
                    }}
                    style={
                      isEquipped
                        ? {
                            borderColor: accentHex,
                            boxShadow: `0 0 18px ${accentHex}33`,
                          }
                        : undefined
                    }
                    className={`w-full p-2.5 rounded-xl border text-left transition-all duration-150 cursor-pointer touch-manipulation active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                      isEquipped
                        ? 'bg-slate-900/85'
                        : isUnlocked
                          ? 'border-slate-500/25 bg-slate-900/55 hover:border-slate-400/60 hover:bg-slate-900/80'
                          : canAfford
                            ? 'border-sky-400/50 bg-slate-900/65 hover:border-sky-300/80 hover:bg-slate-900/85'
                            : 'border-slate-700/60 bg-slate-900/40 opacity-80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                          {isKatana ? (
                            <span
                              className="inline-flex items-center justify-center w-4 h-4 rounded border shrink-0"
                              style={{
                                borderColor: `${accentHex}88`,
                                backgroundColor: `${accentHex}24`,
                                boxShadow: `0 0 8px ${accentHex}44`,
                              }}
                              aria-hidden="true"
                            >
                              <svg viewBox="0 0 16 16" className="w-3 h-3" fill="none">
                                <path
                                  d="M13 2C10.5 4.2 7.2 7.6 5.2 10.6L4.2 9.6M5.2 10.6L2.8 13.2"
                                  stroke={accentHex}
                                  strokeWidth="1.6"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </span>
                          ) : (
                            <span
                              className="inline-block w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor: accentHex,
                                boxShadow: `0 0 8px ${accentHex}`,
                              }}
                              aria-hidden="true"
                            />
                          )}
                          <span className="text-xs sm:text-sm font-semibold text-slate-100 whitespace-nowrap">
                            {weapon.name}
                          </span>
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                              isKatana ? '' : 'bg-slate-800/90 text-slate-300'
                            }`}
                            style={
                              isKatana
                                ? {
                                    backgroundColor: `${accentHex}26`,
                                    color: '#fecdd3',
                                    border: `1px solid ${accentHex}55`,
                                  }
                                : undefined
                            }
                          >
                            {weapon.styleTag}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400 truncate">
                          戰技：{weapon.skillName}
                        </div>
                      </div>

                      {isEquipped ? (
                        <span
                          className="shrink-0 text-[11px] font-semibold whitespace-nowrap flex items-center gap-1"
                          style={{ color: accentHex }}
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>已裝備</span>
                        </span>
                      ) : isUnlocked ? (
                        <span className="shrink-0 text-[11px] font-medium text-slate-300 whitespace-nowrap">
                          點擊裝備
                        </span>
                      ) : (
                        <span
                          className={`shrink-0 text-[11px] font-semibold tabular-nums whitespace-nowrap flex items-center gap-1 ${
                            canAfford ? 'text-sky-300' : 'text-slate-400/85'
                          }`}
                        >
                          <Lock className="w-3 h-3 shrink-0 opacity-65" aria-hidden="true" />
                          <span>💎 {weapon.unlockCost} 解鎖</span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 當前武器專屬出招表卡片 */}
            <div
              aria-label="當前武器專屬出招表"
              className="mt-1 rounded-xl border border-[#cfa95a]/55 bg-slate-900/80 p-2.5 shadow-[0_0_20px_rgba(207,169,90,0.12)] flex flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 pb-1.5 border-b border-[#cfa95a]/25">
                <h4 className="text-xs font-bold tracking-wide text-[#f3d999] whitespace-nowrap">
                  📜 出招秘笈：{equippedWeaponConfig.name}
                </h4>
                <span className="shrink-0 text-[10px] font-medium text-amber-200/75 whitespace-nowrap">
                  {equippedWeaponConfig.styleTag}
                </span>
              </div>

              <p className="rounded-lg border border-amber-400/25 bg-amber-950/35 px-2 py-1.5 text-[11px] leading-snug font-medium text-amber-200">
                {equippedWeaponConfig.mechanicTip}
              </p>

              <ul className="flex flex-col gap-1.5">
                {equippedWeaponConfig.combos.map((combo) => (
                  <li
                    key={`${equippedWeaponConfig.id}-${combo.input}`}
                    className="flex items-start gap-2 rounded-lg bg-slate-950/55 px-2 py-1.5 border border-slate-700/45"
                  >
                    <span
                      className="mt-0.5 shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-tight whitespace-nowrap"
                      style={{
                        borderColor: `${equippedWeaponAccent}88`,
                        backgroundColor: `${equippedWeaponAccent}1f`,
                        color: equippedWeaponAccent,
                        boxShadow: `0 0 8px ${equippedWeaponAccent}2e`,
                      }}
                    >
                      {combo.input}
                    </span>
                    <div className="min-w-0 text-[11px] leading-snug text-slate-300">
                      <strong className="font-semibold text-slate-100">{combo.name}</strong>
                      <span className="text-slate-400"> — {combo.desc}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </div>
    </aside>
  );
};
export default WardrobePanel;
