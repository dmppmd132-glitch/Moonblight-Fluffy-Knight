import React from 'react';
import { ArrowLeft, Check, Lock, Sword, Swords, Volume2, VolumeX } from 'lucide-react';
import { SKIN_PRICES, type SaveData } from '../game/saveData';
import type { CampfireCameraMode } from '../game/campfireScene';
import type { SkinId, WeaponType } from '../game/rabbitModel';

export interface CampfireMenuProps {
  /** 目前場景鏡頭與介面模式：主選單或衣櫃預覽 */
  mode: CampfireCameraMode;
  /** 本地存檔資料（碎片數、已解鎖造型、目前穿戴造型） */
  saveData: SaveData;
  /** 目前預覽的武器類型 */
  currentWeapon: WeaponType;
  /** 音效是否靜音 */
  isMuted: boolean;
  /** 點擊「踏入迷霧」進入戰鬥關卡 */
  onStartGame: () => void;
  /** 切換主選單 ('menu') 與衣櫃特寫 ('wardrobe') */
  onChangeMode: (mode: CampfireCameraMode) => void;
  /** 點擊解鎖或穿戴指定造型 */
  onUnlockOrEquipSkin: (skinId: SkinId) => void;
  /** 切換預覽武器（大劍／雙刀） */
  onSelectWeapon: (weapon: WeaponType) => void;
  /** 切換音效靜音狀態 */
  onToggleMute: () => void;
}

export const CampfireMenu: React.FC<CampfireMenuProps> = ({
  mode,
  saveData,
  currentWeapon,
  isMuted,
  onStartGame,
  onChangeMode,
  onUnlockOrEquipSkin,
  onSelectWeapon,
  onToggleMute,
}) => {
  const isShadowUnlocked = saveData.unlockedSkins.includes('shadow_assassin');
  const shadowPrice = SKIN_PRICES.shadow_assassin;
  const canAffordShadow = saveData.shards >= shadowPrice;
  const isMoonlightEquipped = saveData.equippedSkin === 'moonlight_knight';
  const isShadowEquipped = saveData.equippedSkin === 'shadow_assassin';

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-4 py-4 sm:px-8 sm:py-6 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] select-none">
      {/* 頂部資訊列：左上標題 + 右上碎片與音效開關 */}
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl sm:text-3xl font-bold tracking-wider bg-gradient-to-r from-[#e5c478] via-[#f1e6ca] to-[#cbd5e1] bg-clip-text text-transparent drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
            月蝕之刃：絨毛騎士
          </h1>
          <p className="text-[11px] sm:text-xs font-medium tracking-[0.22em] text-slate-300/80 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
            MOONBLIGHT: FLUFFY KNIGHT
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-2.5 shrink-0">
          <div
            className="h-10 px-3.5 rounded-lg border border-sky-400/30 bg-slate-950/60 backdrop-blur-md flex items-center gap-2 text-xs sm:text-sm font-semibold text-sky-100 tabular-nums shadow-lg"
            aria-label={`目前擁有微光碎片 ${saveData.shards} 顆`}
          >
            <span aria-hidden="true">💎</span>
            <span className="whitespace-nowrap">微光碎片：{saveData.shards}</span>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? '開啟音效' : '靜音音效'}
            className="h-10 px-3 rounded-lg border border-slate-400/25 bg-slate-950/60 backdrop-blur-md text-slate-100 hover:border-sky-400/50 hover:bg-slate-900/75 active:scale-95 transition-all duration-150 flex items-center gap-1.5 text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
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

      {/* 主體互動區：主選單按鈕 / 右側滑出衣櫃面板 */}
      <main className="flex-1 flex items-center justify-end my-2 min-h-0">
        {mode === 'menu' ? (
          <nav
            aria-label="篝火主選單"
            className="pointer-events-auto w-full max-w-[290px] sm:max-w-[330px] flex flex-col gap-3.5"
          >
            <button
              type="button"
              onClick={onStartGame}
              className="group w-full min-h-[54px] px-5 py-3.5 rounded-xl border border-[#cfa95a]/45 bg-slate-950/65 backdrop-blur-md text-left hover:border-[#e7c87d]/85 hover:bg-slate-900/80 active:scale-[0.98] transition-all duration-200 shadow-[0_12px_30px_rgba(0,0,0,0.55)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm sm:text-base font-semibold tracking-wide text-amber-100 group-hover:text-white whitespace-nowrap">
                  ⚔️ 踏入迷霧（開始出征）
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
              className="group w-full min-h-[54px] px-5 py-3.5 rounded-xl border border-slate-400/25 bg-slate-950/60 backdrop-blur-md text-left hover:border-sky-400/60 hover:bg-slate-900/75 active:scale-[0.98] transition-all duration-200 shadow-[0_12px_30px_rgba(0,0,0,0.45)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm sm:text-base font-semibold tracking-wide text-slate-100 group-hover:text-sky-100 whitespace-nowrap">
                  🎭 騎士衣櫃（造型與武器）
                </span>
                <span
                  aria-hidden="true"
                  className="text-slate-400 group-hover:text-sky-300 group-hover:translate-x-0.5 transition-all duration-200 text-sm"
                >
                  →
                </span>
              </div>
            </button>
          </nav>
        ) : (
          <aside
            aria-label="騎士衣櫃面板"
            className="pointer-events-auto w-full max-w-[330px] sm:max-w-[376px] max-h-[calc(100dvh-7.5rem)] overflow-y-auto rounded-2xl border border-slate-400/25 bg-slate-950/72 backdrop-blur-xl p-4 sm:p-5 shadow-[0_20px_50px_rgba(0,0,0,0.7)] flex flex-col gap-4 transition-all duration-300"
          >
            {/* 造型切換卡片區 */}
            <section className="flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-semibold tracking-wider text-slate-200">
                  騎士造型
                </h2>
                <span className="text-xs text-slate-400 tabular-nums">
                  已解鎖 {saveData.unlockedSkins.length} / 2
                </span>
              </div>

              <button
                type="button"
                onClick={() => onUnlockOrEquipSkin('moonlight_knight')}
                className={`w-full p-3.5 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  isMoonlightEquipped
                    ? 'border-sky-400/75 bg-sky-950/45 shadow-[0_0_20px_rgba(56,189,248,0.16)]'
                    : 'border-slate-500/25 bg-slate-900/55 hover:border-slate-400/50 hover:bg-slate-900/75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-100 truncate">
                      月光騎士（Moonlight Knight）
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      象牙白絨毛 · 鍛鐵半盔 · 深紫短披風
                    </div>
                  </div>
                  <span
                    className={`shrink-0 text-xs font-medium whitespace-nowrap flex items-center gap-1 ${
                      isMoonlightEquipped ? 'text-sky-300' : 'text-slate-300'
                    }`}
                  >
                    {isMoonlightEquipped && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                    {isMoonlightEquipped ? '已擁有 / 穿戴中' : '已擁有 · 點擊穿戴'}
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onUnlockOrEquipSkin('shadow_assassin')}
                className={`w-full p-3.5 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                  isShadowEquipped
                    ? 'border-amber-400/80 bg-amber-950/35 shadow-[0_0_20px_rgba(250,204,21,0.16)]'
                    : isShadowUnlocked
                      ? 'border-slate-500/25 bg-slate-900/55 hover:border-amber-400/50 hover:bg-slate-900/75'
                      : canAffordShadow
                        ? 'border-sky-400/55 bg-slate-900/65 hover:border-amber-300/75 hover:bg-slate-900/85'
                        : 'border-slate-700/60 bg-slate-900/45 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-100 truncate">
                      暗影黑兔（Shadow Assassin）
                    </div>
                    <div className="mt-1 text-xs text-slate-400">
                      深炭黑絨毛 · 緋紅雙瞳 · 金邊暗影兜帽
                    </div>
                  </div>
                  {isShadowUnlocked ? (
                    <span
                      className={`shrink-0 text-xs font-medium whitespace-nowrap flex items-center gap-1 ${
                        isShadowEquipped ? 'text-amber-300' : 'text-slate-200'
                      }`}
                    >
                      {isShadowEquipped && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      {isShadowEquipped ? '已擁有 / 穿戴中' : '點擊穿戴'}
                    </span>
                  ) : (
                    <span
                      className={`shrink-0 text-xs font-semibold tabular-nums whitespace-nowrap flex items-center gap-1 ${
                        canAffordShadow ? 'text-sky-300' : 'text-slate-400'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      💎 {shadowPrice} 碎片解鎖
                    </span>
                  )}
                </div>
                {!isShadowUnlocked && !canAffordShadow && (
                  <p className="mt-2 text-[11px] text-rose-300/85 tabular-nums">
                    微光碎片不足，擊敗迷霧怪物可再收集 {shadowPrice - saveData.shards} 顆
                  </p>
                )}
              </button>
            </section>

            {/* 武器預覽切換區 */}
            <section className="pt-3 border-t border-slate-400/15 flex flex-col gap-2.5">
              <h2 className="text-sm font-semibold tracking-wider text-slate-200">
                武器預覽
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onSelectWeapon('greatsword')}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    currentWeapon === 'greatsword'
                      ? 'border-sky-400/75 bg-sky-950/50 text-sky-100'
                      : 'border-slate-500/25 bg-slate-900/55 text-slate-300 hover:border-slate-400/50 hover:text-white'
                  }`}
                >
                  <Sword className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>黑暗符文大劍</span>
                </button>

                <button
                  type="button"
                  onClick={() => onSelectWeapon('twinblades')}
                  className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                    currentWeapon === 'twinblades'
                      ? 'border-sky-400/75 bg-sky-950/50 text-sky-100'
                      : 'border-slate-500/25 bg-slate-900/55 text-slate-300 hover:border-slate-400/50 hover:text-white'
                  }`}
                >
                  <Swords className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>月光雙刀</span>
                </button>
              </div>
            </section>

            {/* 底部返回篝火按鈕 */}
            <div className="pt-3 border-t border-slate-400/15">
              <button
                type="button"
                onClick={() => onChangeMode('menu')}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-400/25 bg-slate-900/70 text-slate-200 hover:border-slate-300/50 hover:bg-slate-800/80 active:scale-[0.98] transition-all duration-150 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>返回篝火</span>
              </button>
            </div>
          </aside>
        )}
      </main>
    </div>
  );
};

export default CampfireMenu;
