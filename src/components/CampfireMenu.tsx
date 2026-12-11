import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Flame,
  Lock,
  RotateCw,
  Skull,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BOSS_RUSH_BASE_WAVES,
  BOSS_RUSH_ROSTER,
  formatBossRushTime,
} from '../game/bossRush';
import { MAP_LIST, type MapId } from '../game/maps';
import type { SpiritCosmeticId, SpiritSkillId } from '../game/forgeAndSpirits';
import type { AnyCosmeticId, CosmeticCategory, SaveData } from '../game/saveData';
import type { CampfireCameraMode } from '../game/campfireScene';
import type { WeaponType } from '../game/rabbitModel';
import type { CloakId, SkinId } from '../game/skinConfigs';
import { soundManager } from '../game/sound';
import type { WeaponId } from '../game/weapons';
import type { EclipseFamiliarId } from '../systems/eclipseFamiliar';
import type { ResonanceLockState } from '../systems/fashionResonance';
import { getClaimableBestiaryMilestoneCount } from '../systems/huntingBestiary';
import { TEMPERED_BLOODMOON_CONFIG } from '../systems/temperedBloodmoon';
import { BestiaryPanel } from './BestiaryPanel';
import { ForgePanel } from './ForgePanel';
import { WardrobePanel } from './WardrobePanel';

export type CampfireMenuMode = CampfireCameraMode | 'map_select' | 'forge' | 'bestiary';

export interface CampfireMenuProps {
  /** 目前場景鏡頭與介面模式：主選單、衣櫃預覽、鍛造台或關卡選擇 */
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
  /** 點擊進入《月蝕無盡試煉》Boss 連戰模式 */
  onStartBossRush?: () => void;
  /** 切換主選單 ('menu')、衣櫃特寫 ('wardrobe')、鍛造台 ('forge') 與地圖選擇 ('map_select') */
  onChangeMode: (mode: CampfireMenuMode) => void;
  /** 點擊解鎖或穿戴指定造型 */
  onUnlockOrEquipSkin: (skinId: SkinId) => void;
  /** 點擊解鎖或裝備指定短版肩披風 */
  onUnlockOrEquipCloak?: (cloakId: CloakId) => void;
  /** 點擊解鎖或裝備指定武器 */
  onUnlockOrEquipWeapon: (weaponId: WeaponId) => void;
  /** 點擊解鎖或穿戴豪華版多部位外觀（頭飾 / 背飾 / 毛色 / 刀光） */
  onUnlockOrEquipCosmetic?: (cosmeticId: AnyCosmeticId) => void;
  /** 卸下指定部位的自訂外觀（恢復造型／武器預設） */
  onUnequipCosmetic?: (category: CosmeticCategory) => void;
  /** 點擊解鎖指定關卡 */
  onUnlockMap?: (mapId: MapId) => void;
  /** 點擊強化生命上限祝福 */
  onUpgradeMaxHp?: () => void;
  /** 點擊強化指定武器鍛造等級 */
  onUpgradeWeapon?: (weaponId: WeaponId) => void;
  /** 使用巨獸素材鑄造主題傳說外觀 */
  onCraftCosmeticWithMaterials?: (cosmeticId: AnyCosmeticId) => void;
  /** 使用巨獸素材執行武器月蝕熔煉 */
  onRefineWeapon?: (weaponId: WeaponId) => void;
  /** 切換自由幻化鎖定共鳴套裝狀態 */
  onSetResonanceLock?: (lockState: ResonanceLockState) => void;
  /** 點擊解鎖或切換隨行星靈外觀頭飾／光暈 */
  onUnlockOrEquipSpiritCosmetic?: (cosmeticId: SpiritCosmeticId) => void;
  /** 點擊切換隨行星靈輔助技能（二選一） */
  onEquipSpiritSkill?: (skillId: SpiritSkillId) => void;
  /** 點擊解鎖或切換隨行月蝕使魔 */
  onUnlockOrEquipFamiliar?: (familiarId: EclipseFamiliarId) => void;
  /** 領取狩獵圖鑑里程碑獎勵 */
  onClaimBestiaryMilestone?: (milestoneId: string) => void;
  /** 切換歷戰・血月挑戰模式 */
  onSetTemperedEnabled?: (enabled: boolean) => void;
  /** 切換預覽武器（向下相容） */
  onSelectWeapon?: (weapon: WeaponType) => void;
  /** 衣櫃預覽一鍵轉向背面／正面 */
  onFlipWardrobePreview?: () => void;
  /** 衣櫃預覽重置為正面 */
  onResetWardrobePreview?: () => void;
  /** 切換畫質檔位（高畫質 / 60FPS 穩跑） */
  onToggleGraphicsQuality?: () => void;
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
  onStartBossRush,
  onChangeMode,
  onUnlockOrEquipSkin,
  onUnlockOrEquipCloak,
  onUnlockOrEquipWeapon,
  onUnlockOrEquipCosmetic,
  onUnequipCosmetic,
  onUnlockMap,
  onUpgradeMaxHp,
  onUpgradeWeapon,
  onCraftCosmeticWithMaterials,
  onRefineWeapon,
  onSetResonanceLock,
  onUnlockOrEquipSpiritCosmetic,
  onEquipSpiritSkill,
  onUnlockOrEquipFamiliar,
  onClaimBestiaryMilestone,
  onSetTemperedEnabled,
  onFlipWardrobePreview,
  onResetWardrobePreview,
  onToggleGraphicsQuality,
  onToggleMute,
}) => {
  const [mapTab, setMapTab] = useState<'stages' | 'boss_rush'>('stages');
  const claimableMilestones = getClaimableBestiaryMilestoneCount(saveData.bestiary);
  const temperedEnabled = Boolean(saveData.temperedBloodmoonEnabled);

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

          {onToggleGraphicsQuality && (
            <button
              type="button"
              onClick={onToggleGraphicsQuality}
              aria-label={`切換畫質模式（目前：${saveData.graphicsQuality === 'balanced' ? '60FPS 穩跑' : '高畫質'}）`}
              className="h-10 px-3 rounded-lg border border-slate-400/25 bg-slate-950/82 text-slate-100 hover:border-amber-300/50 hover:bg-slate-900/90 active:scale-95 transition-all duration-150 flex items-center gap-1.5 text-xs sm:text-sm font-medium cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
            >
              <span>{saveData.graphicsQuality === 'balanced' ? '⚡ 60FPS' : '✨ 高畫質'}</span>
            </button>
          )}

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

          <button
            type="button"
            onClick={() => onChangeMode('bestiary')}
            className="group w-full px-4 py-3 rounded-xl border border-rose-400/30 bg-slate-950/82 text-left hover:border-rose-300/75 hover:bg-slate-900/90 active:scale-[0.98] transition-all duration-200 shadow-[0_12px_30px_rgba(0,0,0,0.45)] cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold tracking-wide text-rose-100 group-hover:text-white flex items-center gap-1.5 whitespace-nowrap">
                <BookOpen className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                <span>狩獵圖鑑</span>
                {claimableMilestones > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/25 border border-amber-300/60 text-[10px] font-bold text-amber-200 tabular-nums">
                    +{claimableMilestones}
                  </span>
                )}
              </span>
              <span
                aria-hidden="true"
                className="text-rose-300/70 group-hover:text-rose-200 group-hover:translate-x-0.5 transition-all duration-200 text-sm"
              >
                →
              </span>
            </div>
          </button>
        </nav>
      )}

      {/* 衣櫃 360° 旋轉操作提示與一鍵翻面按鈕（左側預覽區底部，不阻擋畫布拖曳） */}
      {mode === 'wardrobe' && (
        <div className="pointer-events-none fixed left-[max(0.85rem,env(safe-area-inset-left))] bottom-[max(0.8rem,env(safe-area-inset-bottom))] z-20 flex items-center gap-1.5">
          <div className="px-2.5 py-1.5 rounded-lg border border-slate-400/25 bg-slate-950/75 text-[11px] font-medium text-slate-200/90 flex items-center gap-1.5 shadow-lg">
            <RotateCw className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">左右拖曳 360° 旋轉預覽</span>
          </div>
          {onFlipWardrobePreview && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                soundManager.unlock();
                soundManager.playUiClick(1.04);
                onFlipWardrobePreview();
              }}
              className="pointer-events-auto h-8 px-2.5 rounded-lg border border-[#cfa95a]/45 bg-slate-950/85 text-[11px] font-semibold text-amber-100 hover:border-[#e7c87d]/80 hover:bg-slate-900 active:scale-95 transition-all cursor-pointer whitespace-nowrap touch-manipulation"
            >
              轉向正／背面
            </button>
          )}
          {onResetWardrobePreview && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                soundManager.unlock();
                soundManager.playUiClick(0.96);
                onResetWardrobePreview();
              }}
              className="pointer-events-auto h-8 px-2 rounded-lg border border-slate-500/40 bg-slate-950/80 text-[11px] font-medium text-slate-300 hover:border-sky-400/60 hover:text-sky-100 active:scale-95 transition-all cursor-pointer whitespace-nowrap touch-manipulation"
            >
              回正面
            </button>
          )}
        </div>
      )}

      {/* 右側滑出獨立騎士衣櫃面板 */}
      {mode === 'wardrobe' && (
        <WardrobePanel
          saveData={saveData}
          onClose={() => onChangeMode('menu')}
          onUnlockOrEquipSkin={onUnlockOrEquipSkin}
          onUnlockOrEquipCloak={onUnlockOrEquipCloak}
          onUnlockOrEquipWeapon={onUnlockOrEquipWeapon}
          onUnlockOrEquipCosmetic={onUnlockOrEquipCosmetic}
          onUnequipCosmetic={onUnequipCosmetic}
          onSetResonanceLock={onSetResonanceLock}
        />
      )}

      {/* 右側滑出獨立月光鍛造與星靈養成面板 */}
      {mode === 'forge' && (
        <ForgePanel
          saveData={saveData}
          onClose={() => onChangeMode('menu')}
          onUpgradeMaxHp={onUpgradeMaxHp}
          onUpgradeWeapon={onUpgradeWeapon}
          onCraftCosmeticWithMaterials={onCraftCosmeticWithMaterials}
          onRefineWeapon={onRefineWeapon}
          onUnlockOrEquipSpiritCosmetic={onUnlockOrEquipSpiritCosmetic}
          onEquipSpiritSkill={onEquipSpiritSkill}
          onUnlockOrEquipFamiliar={onUnlockOrEquipFamiliar}
        />
      )}

      {/* 右側滑出狩獵圖鑑面板 */}
      {mode === 'bestiary' && (
        <BestiaryPanel
          saveData={saveData}
          onClose={() => onChangeMode('menu')}
          onClaimMilestone={onClaimBestiaryMilestone}
        />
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
                  {mapTab === 'stages'
                    ? `已開啟 ${saveData.unlockedMaps.length} / ${MAP_LIST.length}`
                    : '三波連續首領試煉 · 無盡輪迴'}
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

            {/* 分頁切換：迷霧領域 vs 月蝕試煉（Boss 連戰） */}
            <div
              role="tablist"
              aria-label="出征模式分頁"
              className="shrink-0 px-4 sm:px-5 pt-2.5 pb-2 border-b border-slate-400/15 bg-slate-950/75 grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mapTab === 'stages'}
                onClick={() => setMapTab('stages')}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all duration-150 flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation ${
                  mapTab === 'stages'
                    ? 'border-sky-400/65 bg-sky-500/20 text-sky-100 shadow-[0_0_14px_rgba(56,189,248,0.18)]'
                    : 'border-slate-700/80 bg-slate-900/65 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>迷霧領域</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mapTab === 'boss_rush'}
                onClick={() => setMapTab('boss_rush')}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-all duration-150 flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation ${
                  mapTab === 'boss_rush'
                    ? 'border-amber-300/75 bg-amber-500/22 text-amber-100 shadow-[0_0_14px_rgba(251,191,36,0.2)]'
                    : 'border-slate-700/80 bg-slate-900/65 text-slate-300/80 hover:border-amber-400/40 hover:text-amber-100'
                }`}
              >
                <Swords className="w-3.5 h-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                <span>⚔️ 月蝕試煉</span>
              </button>
            </div>

            {/* 中間獨立垂直捲動內容區 */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-5 flex flex-col gap-3">
              {/* 歷戰・血月挑戰模式切換卡（適用迷霧關卡與月蝕試煉） */}
              <button
                type="button"
                role="switch"
                aria-checked={temperedEnabled}
                onClick={() => {
                  soundManager.unlock();
                  soundManager.playUiClick(temperedEnabled ? 0.94 : 1.12);
                  onSetTemperedEnabled?.(!temperedEnabled);
                }}
                className={`w-full rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
                  temperedEnabled
                    ? 'border-rose-400/75 bg-gradient-to-r from-rose-950/65 via-slate-900/90 to-red-950/45 shadow-[0_0_20px_rgba(244,63,94,0.2)]'
                    : 'border-slate-600/40 bg-slate-900/65 hover:border-rose-400/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-bold text-rose-100">
                        {TEMPERED_BLOODMOON_CONFIG.badgeText}
                      </span>
                      <span className="text-[10px] tracking-wider uppercase text-rose-300/80">
                        {TEMPERED_BLOODMOON_CONFIG.subtitle}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-md border text-[10.5px] font-bold whitespace-nowrap ${
                      temperedEnabled
                        ? 'border-rose-300/80 bg-rose-500/30 text-rose-100'
                        : 'border-slate-600 bg-slate-800/80 text-slate-400'
                    }`}
                  >
                    {temperedEnabled ? '已開啟 · +40% 碎片' : '標準難度'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-slate-300/85">
                  Boss 血量 +28% · 傷害 +32% · 攻勢加速 ｜ 稀有素材爆率↑ · 結算碎片 +40%
                </p>
              </button>

              {mapTab === 'boss_rush' ? (
                <article className="rounded-xl border border-amber-300/50 bg-gradient-to-b from-slate-900/85 via-slate-950/90 to-amber-950/25 p-4 flex flex-col gap-3 shadow-[0_0_24px_rgba(251,191,36,0.12)]">
                  <div className="flex items-start justify-between gap-2.5">
                    <div>
                      <span className="text-[10px] font-bold tracking-[0.2em] uppercase text-amber-300/85">
                        BOSS RUSH · ECLIPSE TRIAL
                      </span>
                      <h3 className="mt-0.5 text-base font-bold text-amber-100">
                        ⚔️ 月蝕無盡試煉（Boss 連戰）
                      </h3>
                    </div>
                    <span className="shrink-0 px-2 py-0.5 rounded border border-amber-300/45 bg-amber-500/18 text-[10px] font-bold text-amber-200 tabular-nums">
                      獎勵 1.65x+ · 結算 +25%
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-300/90">
                    直接於神殿競技場連續迎戰三大首領。每擊敗一位首領立即觸發「星靈祝福整補」（回復 40% 最大生命＋縮減 50% 無雙冷卻）；通關 3 波後可選擇見好就收領獎，或深入首領強化與獎勵同步倍增的無盡輪迴！
                  </p>

                  {/* 連戰首領波次預覽 */}
                  <div className="rounded-lg border border-slate-500/25 bg-slate-900/75 p-2.5 flex flex-col gap-1.5">
                    <div className="text-[10px] font-semibold tracking-wider text-slate-400">
                      單輪連戰順序
                    </div>
                    <div className="flex flex-col gap-1">
                      {BOSS_RUSH_BASE_WAVES.map((bossType, idx) => {
                        const info = BOSS_RUSH_ROSTER[bossType];
                        return (
                          <div
                            key={bossType}
                            className="flex items-center justify-between text-[11px] text-slate-200 tabular-nums"
                          >
                            <span className="truncate">
                              <strong className="text-amber-300 mr-1.5">W{idx + 1}</strong>
                              {info.title}
                            </span>
                            <span className="shrink-0 text-sky-300 font-semibold">
                              +{info.baseShardReward} 💎
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* 本機最高紀錄 */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-slate-500/25 bg-slate-900/70 px-3 py-2 flex flex-col gap-0.5">
                      <span className="flex items-center gap-1 text-[10px] text-slate-400">
                        <Trophy className="w-3 h-3 text-amber-300" aria-hidden="true" />
                        <span>最高連勝波次</span>
                      </span>
                      <span className="text-sm font-bold text-amber-200 tabular-nums">
                        {saveData.bossRushBestWave > 0
                          ? `第 ${saveData.bossRushBestWave} 波`
                          : '尚未通關'}
                      </span>
                    </div>

                    <div className="rounded-lg border border-slate-500/25 bg-slate-900/70 px-3 py-2 flex flex-col gap-0.5">
                      <span className="flex items-center gap-1 text-[10px] text-slate-400">
                        <Timer className="w-3 h-3 text-sky-300" aria-hidden="true" />
                        <span>三連戰最快</span>
                      </span>
                      <span className="text-sm font-bold text-sky-200 tabular-nums">
                        {formatBossRushTime(saveData.bossRushBestTimeSec)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStartBossRush?.()}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-amber-300/75 bg-amber-500/25 text-amber-50 hover:bg-amber-500/38 hover:border-amber-200 active:scale-[0.98] transition-all duration-150 text-sm font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                  >
                    <Flame className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                    <span>進入月蝕試煉</span>
                  </button>
                </article>
              ) : (
                <>
                  {/* 迷霧分頁頂部精簡捷徑卡：提示可直接切入月蝕試煉 */}
                  <button
                    type="button"
                    onClick={() => setMapTab('boss_rush')}
                    className="w-full rounded-xl border border-amber-300/45 bg-gradient-to-r from-amber-950/40 via-slate-900/80 to-slate-900/75 p-3 text-left hover:border-amber-300/80 active:scale-[0.99] transition-all duration-150 cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                        <Swords className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                        <span>⚔️ 月蝕試煉（Boss 連戰）</span>
                      </span>
                      <span className="text-[10px] font-semibold text-amber-300/90 tabular-nums">
                        {saveData.bossRushBestWave > 0
                          ? `紀錄 W${saveData.bossRushBestWave}`
                          : '挑戰輪迴 →'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300/80 tabular-nums">
                      三連戰直接開打 · 最快{' '}
                      {formatBossRushTime(saveData.bossRushBestTimeSec)} · 結算碎片 +25%
                    </p>
                  </button>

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
                </>
              )}
              </div>
          </aside>
        )}
      </main>
    </div>
  );
};

export default CampfireMenu;
