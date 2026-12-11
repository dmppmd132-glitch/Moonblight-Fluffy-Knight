import React from 'react';
import { Check, Flame, Hammer, Lock, Sparkles } from 'lucide-react';
import { COSMETIC_ITEM_MAP, type AnyCosmeticId } from '../game/cosmeticCatalog';
import type { SaveData } from '../game/saveData';
import { soundManager } from '../game/sound';
import { WEAPON_LIST, type WeaponId } from '../game/weapons';
import {
  HUNTING_MATERIAL_ORDER,
  HUNTING_MATERIALS,
  type HuntingMaterialId,
} from '../systems/bossHunt';
import {
  canAffordCraftRecipe,
  canAffordWeaponRefinement,
  LUNAR_CRAFT_RECIPES,
  THEME_SET_DEFINITIONS,
  WEAPON_REFINEMENT_ATK_PER_TIER,
  WEAPON_REFINEMENT_COST_PER_TIER,
  WEAPON_REFINEMENT_MAX_TIER,
} from '../systems/fashionResonance';

export interface EclipseCraftTabProps {
  saveData: SaveData;
  onCraftCosmeticWithMaterials?: (cosmeticId: AnyCosmeticId) => void;
  onRefineWeapon?: (weaponId: WeaponId) => void;
}

export const EclipseCraftTab: React.FC<EclipseCraftTabProps> = ({
  saveData,
  onCraftCosmeticWithMaterials,
  onRefineWeapon,
}) => {
  const materials = saveData.huntingMaterials;
  const refinements = saveData.weaponRefinements;

  return (
    <div className="flex flex-col gap-3">
      {/* 巨獸部位破壞素材庫存條 */}
      <section className="rounded-xl border border-rose-400/35 bg-slate-900/80 p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-rose-100 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
            <span>狩獵巨獸素材庫存</span>
          </span>
          <span className="text-[10px] text-slate-400">斬斷／粉碎首領部位掉落</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {HUNTING_MATERIAL_ORDER.map((matId) => {
            const meta = HUNTING_MATERIALS[matId];
            const qty = materials[matId] || 0;
            return (
              <div
                key={matId}
                className="rounded-lg border border-slate-700/65 bg-slate-950/75 px-2 py-1.5 flex items-center justify-between gap-1.5"
              >
                <div className="min-w-0">
                  <div
                    className="text-[11px] font-semibold truncate"
                    style={{ color: meta.accentCss }}
                  >
                    {meta.icon} {meta.name}
                  </div>
                  <div className="text-[9px] text-slate-400 truncate">{meta.sourceLabel}</div>
                </div>
                <span className="shrink-0 text-xs font-bold text-slate-100 tabular-nums">
                  ×{qty}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 區塊 A：全武器月蝕熔煉（0 -> 3 階） */}
      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wider text-amber-100 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>武器月蝕熔煉（0～3 階）</span>
          </h3>
          <span className="text-[10px] text-slate-400">
            每階永久 +{Math.round(WEAPON_REFINEMENT_ATK_PER_TIER * 100)}% 攻＋靈光強化
          </span>
        </div>

        {WEAPON_LIST.map((weapon) => {
          const isUnlocked = saveData.unlockedWeapons.includes(weapon.id);
          const tier = refinements[weapon.id] || 0;
          const isMaxed = tier >= WEAPON_REFINEMENT_MAX_TIER;
          const canRefine = isUnlocked && canAffordWeaponRefinement(tier, materials);
          const hornQty = materials.obsidian_broken_horn || 0;
          const coreQty = materials.shattered_crystal_core || 0;
          const reqHorn = WEAPON_REFINEMENT_COST_PER_TIER.obsidian_broken_horn;
          const reqCore = WEAPON_REFINEMENT_COST_PER_TIER.shattered_crystal_core;

          return (
            <div
              key={`refine-${weapon.id}`}
              className="rounded-xl border border-slate-600/40 bg-slate-900/70 p-2.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-semibold text-slate-100 truncate">
                    {weapon.name}
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-400/45 text-amber-200 tabular-nums shrink-0">
                    熔煉 {tier}/{WEAPON_REFINEMENT_MAX_TIER} 階
                  </span>
                </div>
                <div className="mt-1 text-[10px] text-slate-300 tabular-nums">
                  {isMaxed ? (
                    <span className="text-emerald-300">
                      已達巔峰 +{tier * 12}% 永久攻擊力與極致靈光
                    </span>
                  ) : (
                    <span>
                      消耗：
                      <span className={hornQty >= reqHorn ? 'text-orange-200' : 'text-rose-300'}>
                        🦴斷角 {hornQty}/{reqHorn}
                      </span>
                      {' · '}
                      <span className={coreQty >= reqCore ? 'text-purple-200' : 'text-rose-300'}>
                        🔮結晶核 {coreQty}/{reqCore}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {!isUnlocked ? (
                <span className="shrink-0 text-[10px] text-slate-500 whitespace-nowrap">
                  需先解鎖
                </span>
              ) : isMaxed ? (
                <span className="shrink-0 px-2.5 py-1 rounded-lg border border-amber-400/55 bg-amber-500/15 text-[10px] font-bold text-amber-300 whitespace-nowrap">
                  極致
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.unlock();
                    if (!canRefine) {
                      soundManager.playUiLocked();
                      return;
                    }
                    onRefineWeapon?.(weapon.id);
                  }}
                  aria-disabled={!canRefine}
                  className={`shrink-0 min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap touch-manipulation transition-all ${
                    canRefine
                      ? 'border-amber-300/75 bg-amber-500/22 text-amber-100 hover:bg-amber-500/35 active:scale-95 cursor-pointer'
                      : 'border-slate-700 bg-slate-900/75 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  月蝕熔煉
                </button>
              )}
            </div>
          );
        })}
      </section>

      {/* 區塊 B：素材鍛造四大主題傳說套裝 */}
      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wider text-rose-100 flex items-center gap-1">
            <Hammer className="w-3.5 h-3.5 text-rose-300 shrink-0" aria-hidden="true" />
            <span>主題傳說與工坊專屬外觀鑄造（{LUNAR_CRAFT_RECIPES.length} 款）</span>
          </h3>
          <span className="text-[10px] text-slate-400">鍛造完成立即自動解鎖</span>
        </div>

        {LUNAR_CRAFT_RECIPES.map((recipe) => {
          const item = COSMETIC_ITEM_MAP[recipe.cosmeticId];
          if (!item) return null;
          const setDef = recipe.setId ? THEME_SET_DEFINITIONS[recipe.setId] : null;
          const isOwned = saveData.unlockedCosmetics.includes(recipe.cosmeticId);
          const canCraft = !isOwned && canAffordCraftRecipe(recipe, saveData.shards, materials);
          const matEntries = Object.entries(recipe.materials) as [HuntingMaterialId, number][];

          return (
            <div
              key={recipe.cosmeticId}
              className={`rounded-xl border p-2.5 flex flex-col gap-1.5 ${
                isOwned
                  ? 'border-emerald-400/35 bg-emerald-950/20'
                  : canCraft
                    ? 'border-amber-300/60 bg-slate-900/85'
                    : 'border-slate-700/65 bg-slate-900/55'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0 border border-white/25"
                      style={{
                        backgroundColor: item.swatchHex,
                        boxShadow: `0 0 8px ${item.accentHex}`,
                      }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {item.name}
                    </span>
                    <span
                      className="text-[9px] px-1.5 py-0.2 rounded border shrink-0"
                      style={
                        setDef
                          ? {
                              color: setDef.accentHex,
                              borderColor: `${setDef.accentHex}66`,
                              backgroundColor: `${setDef.accentHex}18`,
                            }
                          : {
                              color: item.accentHex,
                              borderColor: `${item.accentHex}66`,
                              backgroundColor: `${item.accentHex}18`,
                            }
                      }
                    >
                      {setDef ? setDef.shortName : '工坊限定'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-slate-400 truncate">{item.summary}</p>
                </div>

                {isOwned ? (
                  <span className="shrink-0 px-2 py-1 rounded-md border border-emerald-400/50 bg-emerald-500/18 text-[10px] font-bold text-emerald-200 flex items-center gap-1 whitespace-nowrap">
                    <Check className="w-3 h-3" aria-hidden="true" />
                    <span>已鑄成</span>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      soundManager.unlock();
                      if (!canCraft) {
                        soundManager.playUiLocked();
                        return;
                      }
                      onCraftCosmeticWithMaterials?.(recipe.cosmeticId);
                    }}
                    aria-disabled={!canCraft}
                    className={`shrink-0 min-h-[34px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap touch-manipulation transition-all flex items-center gap-1 ${
                      canCraft
                        ? 'border-rose-300/75 bg-rose-500/25 text-rose-100 hover:bg-rose-500/38 active:scale-95 cursor-pointer'
                        : 'border-slate-700 bg-slate-900/75 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {!canCraft && <Lock className="w-2.5 h-2.5" aria-hidden="true" />}
                    <span>鍛造</span>
                  </button>
                )}
              </div>

              {!isOwned && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-700/45 text-[10px] tabular-nums">
                  {matEntries.map(([matId, needed]) => {
                    const meta = HUNTING_MATERIALS[matId];
                    const owned = materials[matId] || 0;
                    const enough = owned >= needed;
                    return (
                      <span
                        key={matId}
                        className={`px-1.5 py-0.5 rounded border ${
                          enough
                            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                            : 'border-slate-700 bg-slate-950/75 text-rose-300/90'
                        }`}
                      >
                        {meta.icon} {meta.name} {owned}/{needed}
                      </span>
                    );
                  })}
                  <span
                    className={`px-1.5 py-0.5 rounded border ${
                      saveData.shards >= recipe.shards
                        ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                        : 'border-slate-700 bg-slate-950/75 text-rose-300/90'
                    }`}
                  >
                    💎 {saveData.shards}/{recipe.shards}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
};

export default EclipseCraftTab;
