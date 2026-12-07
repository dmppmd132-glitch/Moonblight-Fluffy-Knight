import React from 'react';
import {
  ArrowLeft,
  Compass,
  Lock,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MAP_LIST, type MapId } from '../game/maps';
import {
  getHpUpgradeCost,
  getMaxHp,
  getWeaponUpgradeCost,
  MAX_UPGRADE_LEVEL,
  type SaveData,
} from '../game/saveData';
import type { CampfireCameraMode } from '../game/campfireScene';
import type { WeaponType } from '../game/rabbitModel';
import type { CloakId, SkinId } from '../game/skinConfigs';
import { WEAPON_LIST, type WeaponId } from '../game/weapons';
import { WardrobePanel } from './WardrobePanel';

export type CampfireMenuMode = CampfireCameraMode | 'map_select' | 'forge';

export interface CampfireMenuProps {
  /** 目前場景鏡頭與介面模式：主選單、衣櫃預覽或關卡選擇 */
  mode: CampfireMenuMode;
  /** 本地存檔資料（碎片數、已解鎖造型、目前穿戴造型、已解鎖地圖） */
  saveData: SaveData;
  /** 目前預覽的武器類型 */
  currentWeapon: WeaponType;
  /** 目前選中的出征關卡 */
  selectedMapId?: MapId;
  /** 音效是否靜音 */
  isMuted: boolean;
  /** 點擊「傳送出征」進入指定戰鬥關卡 */
  onStartGame: (mapId?: MapId) => void;
  /** 切換主選單 ('menu')、衣櫃特寫 ('wardrobe') 與地圖選擇 ('map_select') */
  onChangeMode: (mode: CampfireMenuMode) => void;
  /** 點擊解鎖或穿戴指定造型 */
  onUnlockOrEquipSkin: (skinId: SkinId) => void;
  /** 點擊解鎖或裝備指定短版肩披風 */
  onUnlockOrEquipCloak?: (cloakId: CloakId) => void;
  /** 點擊解鎖或裝備指定武器 */
  onUnlockOrEquipWeapon: (weaponId: WeaponId) => void;
  /** 點擊解鎖指定關卡 */
  onUnlockMap?: (mapId: MapId) => void;
  /** 點擊強化生命上限祝福 */
  onUpgradeMaxHp?: () => void;
  /** 點擊強化指定武器鍛造等級 */
  onUpgradeWeapon?: (weaponId: WeaponId) => void;
  /** 切換預覽武器（向下相容） */
  onSelectWeapon?: (weapon: WeaponType) => void;
  /** 切換音效靜音狀態 */
  onToggleMute: () => void;
}

function toHexColor(colorNum: number): string {
  return `#${colorNum.toString(16).padStart(6, '0')}`;
}

export const CampfireMenu: React.FC<CampfireMenuProps> = ({
  mode,
  saveData,
  selectedMapId = 'moonlight_ruins',
  isMuted,
  onStartGame,
  onChangeMode,
  onUnlockOrEquipSkin,
  onUnlockOrEquipCloak,
  onUnlockOrEquipWeapon,
  onUnlockMap,
  onUpgradeMaxHp,
  onUpgradeWeapon,
  onToggleMute,
}) => {
  const currentMaxHp = getMaxHp(saveData);
  const hpLevel = saveData.hpLevel;
  const isHpMaxed = hpLevel >= MAX_UPGRADE_LEVEL;
  const nextMaxHp = isHpMaxed ? currentMaxHp : currentMaxHp + 20;
  const hpUpgradeCost = getHpUpgradeCost(hpLevel);
  const canAffordHp = !isHpMaxed && saveData.shards >= hpUpgradeCost;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] sm:pb-[max(1rem,env(safe-area-inset-bottom))] sm:pl-[max(1.25rem,env(safe-area-inset-left))] select-none">
      {/* 頂部資訊列：左上標題 + 右上碎片與音效開關 */}
      <header className="flex items-start justify-between gap-4">
        {mode !== 'wardrobe' ? (
          <div className="flex flex-col gap-1">
            <h1 className="text-xl sm:text-3xl font-bold tracking-wider bg-gradient-to-r from-[#e5c478] via-[#f1e6ca] to-[#cbd5e1] bg-clip-text text-transparent drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              月蝕之刃：絨毛騎士
            </h1>
            <p className="text-[11px] sm:text-xs font-medium tracking-[0.22em] text-slate-300/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              MOONBLIGHT: FLUFFY KNIGHT
            </p>
          </div>
        ) : (
          <div aria-hidden="true" />
        )}

        <div className="pointer-events-auto flex items-center gap-2.5 shrink-0">
          <div
            className="h-10 px-3.5 rounded-lg border border-sky-400/30 bg-slate-950/82 flex items-center gap-2 text-xs sm:text-sm font-semibold text-sky-100 tabular-nums shadow-lg"
            aria-label={`目前擁有微光碎片 ${saveData.shards} 顆`}
          >
            <span aria-hidden="true">💎</span>
            <span className="whitespace-nowrap">微光碎片：{saveData.shards}</span>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? '開啟音效' : '靜音音效'}
            className="h-10 px-3 rounded-lg border border-slate-400/25 bg-slate-950/82 text-slate-100 hover:border-sky-400/50 hover:bg-slate-900/90 active:scale-95 transition-all duration-150 flex items-center gap-1.5 text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            {isMuted ? (
              <VolumeX className="w-4 h-4 text-rose-400" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-sky-300" aria-hidden="true" />
            )}
            <span>{isMuted ? '已靜音' : '音效'}</span>
          </button>
        </div>
      </header>

      {/* 左下角精簡主選單按鈕 */}
      {mode === 'menu' && (
        <nav
          aria-label="篝火主選單"
          className="pointer-events-auto fixed left-[max(1.25rem,calc(env(safe-area-inset-left)+0.5rem))] bottom-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.25rem))] z-20 flex flex-col gap-2.5 w-[224px]"
        >
          <button
            type="button"
            onClick={() => onChangeMode('map_select')}
            className="group w-full px-4 py-3 rounded-xl border border-[#cfa95a]/45 bg-slate-950/84 text-left hover:border-[#e7c87d]/85 hover:bg-slate-900/90 active:scale-[0.98] transition-all duration-200 shadow-[0_12px_30px_rgba(0,0,0,0.55)] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold tracking-wide text-amber-100 group-hover:text-white whitespace-nowrap">
                ⚔️ 踏入迷霧
              </span>
              <span
                aria-hidden="true"
                className="text-amber-300/70 group-hover:translate-x-0.5 transition-transform duration-200 text-sm"
              >
                →
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode('wardrobe')}
            className="group w-full px-4 py-3 rounded-xl border border-slate-400/25 bg-slate-950/82 text-left hover:border-sky-400/60 hover:bg-slate-900/90 active:scale-[0.98] transition-all duration-200 shadow-[0_12px_30px_rgba(0,0,0,0.45)] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold tracking-wide text-slate-100 group-hover:text-sky-100 whitespace-nowrap">
                🎭 騎士衣櫃
              </span>
              <span
                aria-hidden="true"
                className="text-slate-400 group-hover:text-sky-300 group-hover:translate-x-0.5 transition-all duration-200 text-sm"
              >
                →
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeMode('forge')}
            className="group w-full px-4 py-3 rounded-xl border border-amber-400/35 bg-slate-950/82 text-left hover:border-amber-300/75 hover:bg-slate-900/90 active:scale-[0.98] transition-all duration-200 shadow-[0_12px_30px_rgba(0,0,0,0.45)] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold tracking-wide text-amber-100 group-hover:text-amber-50 whitespace-nowrap">
                ⚒️ 月光鍛造
              </span>
              <span
                aria-hidden="true"
                className="text-amber-300/70 group-hover:text-amber-200 group-hover:translate-x-0.5 transition-all duration-200 text-sm"
              >
                →
              </span>
            </div>
          </button>
        </nav>
      )}

      {/* 右側滑出獨立騎士衣櫃面板 */}
      {mode === 'wardrobe' && (
        <WardrobePanel
          saveData={saveData}
          onClose={() => onChangeMode('menu')}
          onUnlockOrEquipSkin={onUnlockOrEquipSkin}
          onUnlockOrEquipCloak={onUnlockOrEquipCloak}
          onUnlockOrEquipWeapon={onUnlockOrEquipWeapon}
        />
      )}

      {/* 右側可捲動「月光鍛造台」面板 */}
      {mode === 'forge' && (
        <aside
          aria-label="月光鍛造台面板"
          className="pointer-events-auto fixed right-[max(0.75rem,env(safe-area-inset-right))] top-[max(4rem,calc(env(safe-area-inset-top)+3.75rem))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 w-[308px] sm:w-[320px] max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-2xl border border-[#cfa95a]/45 bg-slate-950/88 shadow-[0_20px_50px_rgba(0,0,0,0.72)] flex flex-col transition-all duration-300"
        >
          {/* 頂部固定標題列 */}
          <div className="shrink-0 px-3.5 py-2.5 border-b border-[#cfa95a]/25 bg-slate-950/95 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-bold tracking-wider text-[#f3d999] truncate">
                ⚒️ 月光鍛造台
              </h2>
              <p className="text-[11px] font-medium text-amber-200/75 truncate">
                永久屬性強化
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeMode('menu')}
              aria-label="返回篝火"
              className="shrink-0 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#cfa95a]/45 bg-slate-900/90 text-amber-100 hover:border-[#e7c87d]/80 hover:bg-slate-800/95 active:scale-95 transition-all duration-150 shadow-[0_2px_10px_rgba(0,0,0,0.45)] flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>返回</span>
            </button>
          </div>

          {/* 中間獨立垂直捲動內容區 */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-3.5 flex flex-col gap-3">
            {/* 區塊一：生命上限強化卡 */}
          <section className="rounded-xl border border-rose-400/35 bg-slate-900/75 p-3 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-rose-100 truncate">
                ❤️ 月光生命祝福（Lv.{hpLevel}/{MAX_UPGRADE_LEVEL}）
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-300 tabular-nums">
                {isHpMaxed ? (
                  <span className="text-emerald-300">最大生命值 {currentMaxHp} HP（已達上限）</span>
                ) : (
                  <span>
                    血量上限 <strong className="text-slate-100">{currentMaxHp}</strong> →{' '}
                    <strong className="text-emerald-300">{nextMaxHp}</strong>
                  </span>
                )}
              </div>
            </div>

            {isHpMaxed ? (
              <span className="shrink-0 px-2.5 py-1.5 rounded-lg border border-amber-400/55 bg-amber-500/15 text-[11px] font-bold text-amber-300 whitespace-nowrap">
                MAX
              </span>
            ) : (
              <button
                type="button"
                disabled={!canAffordHp}
                onClick={() => onUpgradeMaxHp?.()}
                className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold tabular-nums whitespace-nowrap touch-manipulation transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                  canAffordHp
                    ? 'border-amber-300/75 bg-amber-500/20 text-amber-100 hover:bg-amber-500/35 active:scale-95 cursor-pointer'
                    : 'border-slate-700 bg-slate-900/75 text-slate-500 cursor-not-allowed'
                }`}
              >
                💎 {hpUpgradeCost} 強化
              </button>
            )}
          </section>

          {/* 區塊二：六把武器鍛造列表 */}
          <section className="flex flex-col gap-2">
            <div className="flex items-baseline justify-between">
              <h3 className="text-xs font-semibold tracking-wider text-slate-200">
                武器鍛造強化
              </h3>
              <span className="text-[11px] text-slate-400">每級 +15% 傷害</span>
            </div>

            {WEAPON_LIST.map((weapon) => {
              const isUnlocked = saveData.unlockedWeapons.includes(weapon.id);
              const lv = saveData.weaponLevels[weapon.id] || 0;
              const isMaxed = lv >= MAX_UPGRADE_LEVEL;
              const cost = getWeaponUpgradeCost(lv);
              const canAfford = isUnlocked && !isMaxed && saveData.shards >= cost;
              const accentHex = toHexColor(weapon.themeColor);

              return (
                <div
                  key={`forge-${weapon.id}`}
                  className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 transition-all duration-150 ${
                    isUnlocked
                      ? 'border-slate-500/30 bg-slate-900/65'
                      : 'border-slate-700/60 bg-slate-900/40 opacity-80'
                  }`}
                >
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
                    </div>
                    <div className="mt-1 text-[11px] text-slate-300 tabular-nums">
                      攻擊加成 <span className="text-amber-200 font-semibold">+{lv * 15}%</span>
                    </div>
                  </div>

                  {!isUnlocked ? (
                    <span className="shrink-0 text-[11px] font-medium text-slate-400 whitespace-nowrap">
                      需先於衣櫃解鎖
                    </span>
                  ) : isMaxed ? (
                    <span className="shrink-0 px-2.5 py-1.5 rounded-lg border border-amber-400/55 bg-amber-500/15 text-[11px] font-bold text-amber-300 whitespace-nowrap">
                      MAX
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onUpgradeWeapon?.(weapon.id)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold tabular-nums whitespace-nowrap touch-manipulation transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        canAfford
                          ? 'border-sky-400/70 bg-sky-500/20 text-sky-100 hover:bg-sky-500/35 active:scale-95 cursor-pointer'
                          : 'border-slate-700 bg-slate-900/75 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      💎 {cost} 鍛造
                    </button>
                  )}
                </div>
              );
            })}
          </section>

          </div>
        </aside>
      )}

      {/* 右側滑出關卡傳送面板 */}
      <main className="flex-1 flex items-center justify-end my-2 min-h-0">
        {mode === 'map_select' && (
          <aside
            aria-label="出征傳送地圖選擇"
            className="pointer-events-auto w-full max-w-[348px] sm:max-w-[404px] max-h-[calc(100dvh-6.5rem)] overflow-hidden rounded-2xl border border-slate-400/25 bg-slate-950/88 shadow-[0_20px_50px_rgba(0,0,0,0.75)] flex flex-col transition-all duration-300"
          >
            {/* 頂部固定標題列 */}
            <div className="shrink-0 px-4 sm:px-5 py-3 border-b border-[#cfa95a]/20 bg-slate-950/95 flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Compass className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  <h2 className="text-sm sm:text-base font-semibold tracking-wider text-slate-100 truncate">
                    選擇出征迷霧領域
                  </h2>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                  已開啟 {saveData.unlockedMaps.length} / {MAP_LIST.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeMode('menu')}
                aria-label="返回篝火"
                className="shrink-0 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#cfa95a]/45 bg-slate-900/90 text-amber-100 hover:border-[#e7c87d]/80 hover:bg-slate-800/95 active:scale-95 transition-all duration-150 shadow-[0_2px_10px_rgba(0,0,0,0.45)] flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>返回</span>
              </button>
            </div>

            {/* 中間獨立垂直捲動內容區 */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-5 flex flex-col gap-3">
              {MAP_LIST.map((map) => {
                const isUnlocked = saveData.unlockedMaps.includes(map.id);
                const canAfford = saveData.shards >= map.unlockCost;
                const isLastSelected = selectedMapId === map.id;
                const accentHex = toHexColor(map.crystalColor);

                return (
                  <article
                    key={map.id}
                    className={`rounded-xl border p-3.5 transition-all duration-150 ${
                      isUnlocked
                        ? isLastSelected
                          ? 'border-amber-300/65 bg-slate-900/75 shadow-[0_0_22px_rgba(251,191,36,0.12)]'
                          : 'border-slate-500/30 bg-slate-900/60 hover:border-slate-400/50'
                        : 'border-slate-700/60 bg-slate-900/45'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{
                              backgroundColor: accentHex,
                              boxShadow: `0 0 10px ${accentHex}`,
                            }}
                            aria-hidden="true"
                          />
                          <h3 className="text-sm font-semibold text-slate-100 truncate">
                            {map.name}
                          </h3>
                        </div>
                        <p className="mt-0.5 text-[11px] tracking-[0.16em] uppercase text-slate-400">
                          {map.subtitle}
                        </p>
                      </div>

                      {isUnlocked ? (
                        <button
                          type="button"
                          onClick={() => onStartGame(map.id)}
                          className="shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-lg border border-amber-300/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/35 hover:border-amber-200 active:scale-95 transition-all duration-150 text-xs font-semibold whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                        >
                          傳送出征
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => {
                            if (canAfford) {
                              onUnlockMap?.(map.id);
                            }
                          }}
                          className={`shrink-0 min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold tabular-nums whitespace-nowrap flex items-center gap-1.5 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                            canAfford
                              ? 'border-sky-400/70 bg-sky-500/20 text-sky-100 hover:bg-sky-500/35 hover:border-sky-300 active:scale-95 cursor-pointer'
                              : 'border-slate-700 bg-slate-900/70 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>💎 {map.unlockCost} 解鎖</span>
                        </button>
                      )}
                    </div>

                    <p className="mt-2 text-xs leading-relaxed text-slate-300/85">
                      {map.description}
                    </p>

                    <div className="mt-2.5 pt-2 border-t border-slate-400/15 flex items-center justify-between gap-2 text-[11px] font-medium tabular-nums">
                      <span className="flex items-center gap-1 text-rose-300/90">
                        <Skull className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {map.enemyCount} 隻黑蝕怪 · 血量 {map.enemyHpMultiplier}x
                        </span>
                      </span>
                      <span className="flex items-center gap-1 text-sky-300">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>碎片掉落 {map.shardDropMultiplier}x</span>
                      </span>
                    </div>

                    {!isUnlocked && !canAfford && (
                      <p className="mt-1.5 text-[11px] text-rose-300/80 tabular-nums">
                        尚缺 {map.unlockCost - saveData.shards} 顆微光碎片
                      </p>
                    )}
                  </article>
                );
              })}
              </div>
          </aside>
        )}
      </main>
    </div>
  );
};

export default CampfireMenu;
