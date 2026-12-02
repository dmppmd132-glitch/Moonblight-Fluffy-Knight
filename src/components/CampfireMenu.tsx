import React from 'react';
import {
  ArrowLeft,
  Check,
  Compass,
  Lock,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MAP_LIST, type MapId } from '../game/maps';
import { SKIN_PRICES, type SaveData } from '../game/saveData';
import type { CampfireCameraMode } from '../game/campfireScene';
import type { SkinId, WeaponType } from '../game/rabbitModel';
import { WEAPON_CONFIGS, WEAPON_LIST, type WeaponId } from '../game/weapons';

export type CampfireMenuMode = CampfireCameraMode | 'map_select';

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
  /** 點擊解鎖或裝備指定武器 */
  onUnlockOrEquipWeapon: (weaponId: WeaponId) => void;
  /** 點擊解鎖指定關卡 */
  onUnlockMap?: (mapId: MapId) => void;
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
  onUnlockOrEquipWeapon,
  onUnlockMap,
  onToggleMute,
}) => {
  const isShadowUnlocked = saveData.unlockedSkins.includes('shadow_assassin');
  const shadowPrice = SKIN_PRICES.shadow_assassin;
  const canAffordShadow = saveData.shards >= shadowPrice;
  const isMoonlightEquipped = saveData.equippedSkin === 'moonlight_knight';
  const isShadowEquipped = saveData.equippedSkin === 'shadow_assassin';
  const equippedWeaponConfig = WEAPON_CONFIGS[saveData.equippedWeapon] ?? WEAPON_CONFIGS.greatsword;
  const equippedWeaponAccent = toHexColor(equippedWeaponConfig.themeColor);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-4 py-4 sm:px-8 sm:py-6 pt-[max(1rem,env(safe-area-inset-top))] pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] select-none">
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

      {/* 左下角精簡主選單按鈕 */}
      {mode === 'menu' && (
        <nav
          aria-label="篝火主選單"
          className="pointer-events-auto fixed left-6 bottom-6 z-20 flex flex-col gap-2.5 w-[220px]"
        >
          <button
            type="button"
            onClick={() => onChangeMode('map_select')}
            className="group w-full px-4 py-2.5 rounded-xl border border-[#cfa95a]/45 bg-slate-950/65 backdrop-blur-md text-left hover:border-[#e7c87d]/85 hover:bg-slate-900/80 active:scale-[0.98] transition-all duration-200 shadow-[0_12px_30px_rgba(0,0,0,0.55)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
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
            className="group w-full px-4 py-2.5 rounded-xl border border-slate-400/25 bg-slate-950/60 backdrop-blur-md text-left hover:border-sky-400/60 hover:bg-slate-900/75 active:scale-[0.98] transition-all duration-200 shadow-[0_12px_30px_rgba(0,0,0,0.45)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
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
        </nav>
      )}

      {/* 右側滑出衣櫃面板 */}
      {mode === 'wardrobe' && (
        <aside
          aria-label="騎士衣櫃面板"
          className="pointer-events-auto fixed top-12 bottom-3 right-3 sm:right-4 z-20 w-[310px] sm:w-[328px] overflow-y-auto overscroll-contain p-3 rounded-2xl border border-slate-400/25 bg-slate-950/75 backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.7)] flex flex-col gap-3 transition-all duration-300"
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
                      象牙白絨毛 · 女武神銀翼冠 · 深紫短披風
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
                      深炭黑絨毛 · 緋紅雙瞳 · 暗金十字半盔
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

            {/* 武器庫：五把武器解鎖、裝備與即時 3D 預覽 */}
            <section className="pt-3 border-t border-slate-400/15 flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-semibold tracking-wider text-slate-200">
                  武器庫
                </h2>
                <span className="text-xs text-slate-400 tabular-nums">
                  已解鎖 {saveData.unlockedWeapons.length} / {WEAPON_LIST.length}
                </span>
              </div>
              <div className="flex flex-col gap-2">
                {WEAPON_LIST.map((weapon) => {
                  const isEquipped = saveData.equippedWeapon === weapon.id;
                  const isUnlocked = saveData.unlockedWeapons.includes(weapon.id);
                  const canAfford = saveData.shards >= weapon.unlockCost;
                  const accentHex = toHexColor(weapon.themeColor);

                  return (
                    <button
                      key={weapon.id}
                      type="button"
                      onClick={() => onUnlockOrEquipWeapon(weapon.id)}
                      style={
                        isEquipped
                          ? {
                              borderColor: accentHex,
                              boxShadow: `0 0 18px ${accentHex}33`,
                            }
                          : undefined
                      }
                      className={`w-full p-2.5 rounded-xl border text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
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
                          <div className="flex items-center gap-1.5">
                            <span
                              className="inline-block w-2 h-2 rounded-full shrink-0"
                              style={{
                                backgroundColor: accentHex,
                                boxShadow: `0 0 8px ${accentHex}`,
                              }}
                              aria-hidden="true"
                            />
                            <span className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                              {weapon.name}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300 shrink-0">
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
                              canAfford ? 'text-sky-300' : 'text-slate-400'
                            }`}
                          >
                            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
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
                <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#cfa95a]/25">
                  <h3 className="text-xs font-bold tracking-wide text-[#f3d999] truncate">
                    📜 出招秘笈：{equippedWeaponConfig.name}
                  </h3>
                  <span className="shrink-0 text-[10px] font-medium text-amber-200/75">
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

      {/* 右側滑出關卡傳送面板 */}
      <main className="flex-1 flex items-center justify-end my-2 min-h-0">
        {mode === 'map_select' && (
          <aside
            aria-label="出征傳送地圖選擇"
            className="pointer-events-auto w-full max-w-[348px] sm:max-w-[404px] max-h-[calc(100dvh-7.5rem)] overflow-y-auto rounded-2xl border border-slate-400/25 bg-slate-950/76 backdrop-blur-xl p-4 sm:p-5 shadow-[0_20px_50px_rgba(0,0,0,0.75)] flex flex-col gap-3.5 transition-all duration-300"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Compass className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                <h2 className="text-sm sm:text-base font-semibold tracking-wider text-slate-100">
                  選擇出征迷霧領域
                </h2>
              </div>
              <span className="text-xs text-slate-400 tabular-nums">
                已開啟 {saveData.unlockedMaps.length} / {MAP_LIST.length}
              </span>
            </div>

            <div className="flex flex-col gap-3">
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

            <div className="pt-2 border-t border-slate-400/15">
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
