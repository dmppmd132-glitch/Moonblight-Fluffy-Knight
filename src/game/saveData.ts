import type { BossType } from './boss';
import { MAP_CONFIGS, type MapId } from './maps';
import {
  CLOAK_CONFIGS,
  CLOAK_ORDER,
  CLOAK_PRICES,
  SKIN_CONFIGS,
  SKIN_ORDER,
  SKIN_PRICES,
  type CloakId,
  type CosmeticUnlockCondition,
  type SkinId,
} from './skinConfigs';
import {
  SPIRIT_COSMETICS,
  SPIRIT_COSMETIC_ORDER,
  SPIRIT_SKILL_CONFIGS,
  SPIRIT_SKILL_ORDER,
  type SpiritCosmeticId,
  type SpiritSkillId,
} from './forgeAndSpirits';
import { WEAPON_CONFIGS, type WeaponId } from './weapons';
import {
  COSMETIC_ITEM_MAP,
  DEFAULT_EQUIPPED_COSMETICS,
  DEFAULT_UNLOCKED_COSMETICS,
  isValidAnyCosmeticId,
  isValidBackCosmeticId,
  isValidFurColorCosmeticId,
  isValidHeadgearCosmeticId,
  isValidTrailStyleCosmeticId,
  type AnyCosmeticId,
  type CosmeticCategory,
  type EquippedCosmetics,
} from './cosmeticCatalog';
import {
  createEmptyHuntingMaterials,
  mergeHuntingMaterialDrops,
  normalizeHuntingMaterials,
  type HuntingMaterialId,
  type HuntingMaterialInventory,
} from '../systems/bossHunt';
import {
  canAffordCraftRecipe,
  canAffordWeaponRefinement,
  isValidThemeSetId,
  LUNAR_CRAFT_RECIPE_MAP,
  normalizeWeaponRefinements,
  WEAPON_REFINEMENT_ATK_PER_TIER,
  WEAPON_REFINEMENT_COST_PER_TIER,
  WEAPON_REFINEMENT_MAX_TIER,
  type ResonanceLockState,
  type ThemeSetId,
} from '../systems/fashionResonance';
import {
  ECLIPSE_FAMILIARS,
  isValidEclipseFamiliarId,
  type EclipseFamiliarId,
} from '../systems/eclipseFamiliar';
import {
  applyBestiaryRunUpdate,
  BESTIARY_MILESTONES,
  createEmptyBestiaryState,
  normalizeBestiaryState,
  type BestiaryEncounterInput,
  type BestiaryState,
} from '../systems/huntingBestiary';
import {
  isValidGraphicsQualityMode,
  type GraphicsQualityMode,
} from '../systems/visualAtmosphere';

export {
  CLOAK_CONFIGS,
  CLOAK_ORDER,
  CLOAK_PRICES,
  SKIN_ORDER,
  SKIN_PRICES,
  SPIRIT_COSMETICS,
  SPIRIT_COSMETIC_ORDER,
  SPIRIT_SKILL_CONFIGS,
  SPIRIT_SKILL_ORDER,
  type AnyCosmeticId,
  type BestiaryState,
  type CosmeticCategory,
  type EclipseFamiliarId,
  type EquippedCosmetics,
  type GraphicsQualityMode,
  type SpiritCosmeticId,
  type SpiritSkillId,
};

export interface SaveData {
  /** 微光碎片數量 */
  shards: number;
  /** 已解鎖造型列表 */
  unlockedSkins: SkinId[];
  /** 目前穿戴造型 */
  equippedSkin: SkinId;
  /** 已解鎖短版肩披風列表 */
  unlockedCloaks: CloakId[];
  /** 目前裝備的披風款式 */
  equippedCloak: CloakId;
  /** 已解鎖地圖列表 */
  unlockedMaps: MapId[];
  /** 已通關關卡列表（供外觀與成就解鎖檢查） */
  clearedMaps: MapId[];
  /** 已擊敗首領類型列表（供蒼白聖女等首領解鎖條件檢查） */
  defeatedBosses: BossType[];
  /** 歷史最高連擊數 */
  bestCombo: number;
  /** 累計獲得微光碎片總數 */
  totalShardsCollected: number;
  /** 已解鎖武器列表 */
  unlockedWeapons: WeaponId[];
  /** 目前裝備武器 */
  equippedWeapon: WeaponId;
  /** 生命祝福等級（0~10 級，每級 +20 最大生命值） */
  hpLevel: number;
  /** 六把武器各自的鍛造強化等級（0~10 級，每級 +15% 傷害倍率） */
  weaponLevels: Record<WeaponId, number>;
  /** 已解鎖《凱娜》隨行星靈外觀列表 */
  unlockedSpiritCosmetics: SpiritCosmeticId[];
  /** 目前裝備的隨行星靈外觀 ID */
  equippedSpiritCosmetic: SpiritCosmeticId;
  /** 目前啟用的星靈輔助技 ID（'heal_aura' | 'resonance_boost'） */
  equippedSpiritSkill: SpiritSkillId;
  /** 《月蝕無盡試煉》本機歷史最高連勝波次（0 表示尚未通關任何波次） */
  bossRushBestWave: number;
  /** 《月蝕無盡試煉》完成前 3 波的最快通關秒數（尚未通關 3 波時為 null） */
  bossRushBestTimeSec: number | null;
  /** 豪華版多部位外觀商城：已解鎖配件／塗裝／刀光 ID 列表 */
  unlockedCosmetics: AnyCosmeticId[];
  /** 豪華版多部位外觀商城：各部位目前穿戴設定（null 代表跟隨造型／武器預設） */
  equippedCosmetics: EquippedCosmetics;
  /** 巨獸部位破壞與討伐掉落素材庫存 */
  huntingMaterials: HuntingMaterialInventory;
  /** 六把武器的月蝕精煉階級（0~3 階，每階 +12% 基礎攻擊力並強化光暈） */
  weaponRefinements: Record<WeaponId, number>;
  /** 自由幻化共鳴鎖定設定（鎖定已啟用的 2/4 件套裝效果，同時自由混搭外表） */
  resonanceLock: ResonanceLockState;
  /** 已解鎖隨行月蝕使魔列表 */
  unlockedFamiliars: EclipseFamiliarId[];
  /** 目前出戰隨行月蝕使魔 */
  equippedFamiliar: EclipseFamiliarId;
  /** 巨獸狩獵圖鑑與兵器統計紀錄 */
  bestiary: BestiaryState;
  /** 是否啟用「歷戰・血月」高難度挑戰模式 */
  temperedBloodmoonEnabled: boolean;
  /** 畫面質感檔位（'high' 高畫質 / 'balanced' 60FPS 穩跑） */
  graphicsQuality: GraphicsQualityMode;
}

export interface BattleProgressInput {
  mapId: MapId;
  victory: boolean;
  /** 是否實際擊破本關守關首領（避免半途撤退誤觸發通關解鎖） */
  stageCleared?: boolean;
  bossDefeated?: BossType | null;
  maxCombo?: number;
  shardsEarned?: number;
  weaponUsed?: WeaponId;
  temperedVictory?: boolean;
  bestiaryEncounters?: readonly BestiaryEncounterInput[];
}

export interface BossRushRecordInput {
  /** 本場成功擊破的總波次數 */
  clearedWaves: number;
  /** 若本場至少通過前 3 波，傳入前 3 波通關秒數（僅正數有限值會參與最快紀錄比較） */
  threeWaveClearTimeSec?: number | null;
  /** 本場試煉結算獲得的月光碎片 */
  shardsEarned?: number;
  /** 本場擊破過的 Boss 類型（納入圖鑑／外觀解鎖條件） */
  defeatedBosses?: readonly BossType[];
  /** 本場試煉期間最高連擊數 */
  maxCombo?: number;
  weaponUsed?: WeaponId;
  temperedVictory?: boolean;
  bestiaryEncounters?: readonly BestiaryEncounterInput[];
}

export interface BossRushRecordResult extends CosmeticUnlockResult {
  isNewBestWave: boolean;
  isNewBestTime: boolean;
}

export interface CosmeticUnlockResult {
  data: SaveData;
  newlyUnlockedSkins: SkinId[];
  newlyUnlockedCloaks: CloakId[];
}

export const MAX_UPGRADE_LEVEL = 10;

const STORAGE_KEY = 'eclipse_blade_fluffy_knight_save_v1';

const DEFAULT_WEAPON_LEVELS: Record<WeaponId, number> = {
  greatsword: 0,
  twinblades: 0,
  moon_staff: 0,
  blood_scythe: 0,
  starlight_bow: 0,
  katana: 0,
};

const DEFAULT_SAVE_DATA: SaveData = {
  shards: 0,
  unlockedSkins: ['moonlight_knight'],
  equippedSkin: 'moonlight_knight',
  unlockedCloaks: ['moonlight_short_cape'],
  equippedCloak: 'moonlight_short_cape',
  unlockedMaps: ['moonlight_ruins'],
  clearedMaps: [],
  defeatedBosses: [],
  bestCombo: 0,
  totalShardsCollected: 0,
  unlockedWeapons: ['greatsword', 'twinblades', 'katana'],
  equippedWeapon: 'greatsword',
  hpLevel: 0,
  weaponLevels: { ...DEFAULT_WEAPON_LEVELS },
  unlockedSpiritCosmetics: ['crescent_sprout'],
  equippedSpiritCosmetic: 'crescent_sprout',
  equippedSpiritSkill: 'heal_aura',
  bossRushBestWave: 0,
  bossRushBestTimeSec: null,
  unlockedCosmetics: [...DEFAULT_UNLOCKED_COSMETICS],
  equippedCosmetics: { ...DEFAULT_EQUIPPED_COSMETICS },
  huntingMaterials: createEmptyHuntingMaterials(),
  weaponRefinements: { ...DEFAULT_WEAPON_LEVELS },
  resonanceLock: { enabled: false, setId: null },
  unlockedFamiliars: ['shadow_fluff'],
  equippedFamiliar: 'shadow_fluff',
  bestiary: createEmptyBestiaryState(),
  temperedBloodmoonEnabled: false,
  graphicsQuality: 'high',
};

const VALID_BOSS_TYPES: ReadonlySet<string> = new Set<BossType>([
  'direwolf',
  'executioner',
  'warden',
]);

function isValidSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && value in SKIN_CONFIGS;
}

function isValidCloakId(value: unknown): value is CloakId {
  return typeof value === 'string' && value in CLOAK_CONFIGS;
}

function isValidMapId(value: unknown): value is MapId {
  return typeof value === 'string' && value in MAP_CONFIGS;
}

function isValidBossType(value: unknown): value is BossType {
  return typeof value === 'string' && VALID_BOSS_TYPES.has(value);
}

function isValidWeaponId(value: unknown): value is WeaponId {
  return typeof value === 'string' && value in WEAPON_CONFIGS;
}

function isValidSpiritCosmeticId(value: unknown): value is SpiritCosmeticId {
  return typeof value === 'string' && value in SPIRIT_COSMETICS;
}

function isValidSpiritSkillId(value: unknown): value is SpiritSkillId {
  return typeof value === 'string' && value in SPIRIT_SKILL_CONFIGS;
}

export function isCosmeticConditionMet(
  condition: CosmeticUnlockCondition,
  data: Pick<SaveData, 'clearedMaps' | 'defeatedBosses' | 'bestCombo' | 'totalShardsCollected'>
): boolean {
  switch (condition.kind) {
    case 'default':
      return true;
    case 'combo':
      return data.bestCombo >= condition.minCombo;
    case 'shards_collected':
      return data.totalShardsCollected >= condition.totalShards;
    case 'clear_map':
      return data.clearedMaps.includes(condition.mapId);
    case 'defeat_boss':
      return (
        data.defeatedBosses.includes(condition.bossType) ||
        data.clearedMaps.includes(condition.mapId)
      );
  }
}

function normalizeUpgradeLevel(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(value)));
}

export function getMaxHp(data: SaveData): number {
  return 100 + data.hpLevel * 20;
}

export function getWeaponDamageMultiplier(data: SaveData, weaponId: WeaponId): number {
  const forgeLv = data.weaponLevels[weaponId] || 0;
  const refineTier = data.weaponRefinements?.[weaponId] || 0;
  return (1 + forgeLv * 0.15) * (1 + refineTier * WEAPON_REFINEMENT_ATK_PER_TIER);
}

export function getHpUpgradeCost(level: number): number {
  return 25 + level * 20;
}

export function getWeaponUpgradeCost(level: number): number {
  return 20 + level * 18;
}

function cloneSaveData(data: SaveData): SaveData {
  return {
    shards: data.shards,
    unlockedSkins: [...data.unlockedSkins],
    equippedSkin: data.equippedSkin,
    unlockedCloaks: [...data.unlockedCloaks],
    equippedCloak: data.equippedCloak,
    unlockedMaps: [...data.unlockedMaps],
    clearedMaps: [...data.clearedMaps],
    defeatedBosses: [...data.defeatedBosses],
    bestCombo: data.bestCombo,
    totalShardsCollected: data.totalShardsCollected,
    unlockedWeapons: [...data.unlockedWeapons],
    equippedWeapon: data.equippedWeapon,
    hpLevel: data.hpLevel,
    weaponLevels: { ...data.weaponLevels },
    unlockedSpiritCosmetics: [...data.unlockedSpiritCosmetics],
    equippedSpiritCosmetic: data.equippedSpiritCosmetic,
    equippedSpiritSkill: data.equippedSpiritSkill,
    bossRushBestWave: data.bossRushBestWave,
    bossRushBestTimeSec: data.bossRushBestTimeSec,
    unlockedCosmetics: [...data.unlockedCosmetics],
    equippedCosmetics: { ...data.equippedCosmetics },
    huntingMaterials: { ...data.huntingMaterials },
    weaponRefinements: { ...data.weaponRefinements },
    resonanceLock: { ...data.resonanceLock },
    unlockedFamiliars: [...data.unlockedFamiliars],
    equippedFamiliar: data.equippedFamiliar,
    bestiary: normalizeBestiaryState(data.bestiary),
    temperedBloodmoonEnabled: Boolean(data.temperedBloodmoonEnabled),
    graphicsQuality: isValidGraphicsQualityMode(data.graphicsQuality)
      ? data.graphicsQuality
      : 'high',
  };
}

function normalizeSaveData(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') {
    return cloneSaveData(DEFAULT_SAVE_DATA);
  }

  const record = raw as Partial<SaveData>;

  const shards =
    typeof record.shards === 'number' && Number.isFinite(record.shards)
      ? Math.max(0, Math.floor(record.shards))
      : DEFAULT_SAVE_DATA.shards;

  const unlockedSet = new Set<SkinId>(['moonlight_knight']);
  if (Array.isArray(record.unlockedSkins)) {
    for (const item of record.unlockedSkins) {
      if (isValidSkinId(item)) {
        unlockedSet.add(item);
      }
    }
  }
  const unlockedSkins = Array.from(unlockedSet);

  const equippedSkin =
    isValidSkinId(record.equippedSkin) && unlockedSet.has(record.equippedSkin)
      ? record.equippedSkin
      : 'moonlight_knight';

  const unlockedCloakSet = new Set<CloakId>(['moonlight_short_cape']);
  if (Array.isArray(record.unlockedCloaks)) {
    for (const item of record.unlockedCloaks) {
      if (isValidCloakId(item)) {
        unlockedCloakSet.add(item);
      }
    }
  }
  const unlockedCloaks = Array.from(unlockedCloakSet);

  const equippedCloak =
    isValidCloakId(record.equippedCloak) && unlockedCloakSet.has(record.equippedCloak)
      ? record.equippedCloak
      : 'moonlight_short_cape';

  const unlockedMapSet = new Set<MapId>(['moonlight_ruins']);
  if (Array.isArray(record.unlockedMaps)) {
    for (const item of record.unlockedMaps) {
      if (isValidMapId(item)) {
        unlockedMapSet.add(item);
      }
    }
  }
  const unlockedMaps = Array.from(unlockedMapSet);

  const clearedMapSet = new Set<MapId>();
  if (Array.isArray(record.clearedMaps)) {
    for (const item of record.clearedMaps) {
      if (isValidMapId(item)) {
        clearedMapSet.add(item);
      }
    }
  }
  const clearedMaps = Array.from(clearedMapSet);

  const defeatedBossSet = new Set<BossType>();
  if (Array.isArray(record.defeatedBosses)) {
    for (const item of record.defeatedBosses) {
      if (isValidBossType(item)) {
        defeatedBossSet.add(item);
      }
    }
  }
  const defeatedBosses = Array.from(defeatedBossSet);

  const bestCombo =
    typeof record.bestCombo === 'number' && Number.isFinite(record.bestCombo)
      ? Math.max(0, Math.floor(record.bestCombo))
      : 0;

  const totalShardsCollected =
    typeof record.totalShardsCollected === 'number' && Number.isFinite(record.totalShardsCollected)
      ? Math.max(shards, Math.floor(record.totalShardsCollected))
      : shards;

  const unlockedWeaponSet = new Set<WeaponId>(['greatsword', 'twinblades', 'katana']);
  if (Array.isArray(record.unlockedWeapons)) {
    for (const item of record.unlockedWeapons) {
      if (isValidWeaponId(item)) {
        unlockedWeaponSet.add(item);
      }
    }
  }
  const unlockedWeapons = Array.from(unlockedWeaponSet);

  const equippedWeapon =
    isValidWeaponId(record.equippedWeapon) && unlockedWeaponSet.has(record.equippedWeapon)
      ? record.equippedWeapon
      : 'greatsword';

  const hpLevel = normalizeUpgradeLevel(record.hpLevel);

  const weaponLevels: Record<WeaponId, number> = { ...DEFAULT_WEAPON_LEVELS };
  if (record.weaponLevels && typeof record.weaponLevels === 'object') {
    const rawLevels = record.weaponLevels as Partial<Record<WeaponId, unknown>>;
    for (const weaponId of Object.keys(DEFAULT_WEAPON_LEVELS) as WeaponId[]) {
      weaponLevels[weaponId] = normalizeUpgradeLevel(rawLevels[weaponId]);
    }
  }

  const unlockedSpiritSet = new Set<SpiritCosmeticId>(['crescent_sprout']);
  if (Array.isArray(record.unlockedSpiritCosmetics)) {
    for (const item of record.unlockedSpiritCosmetics) {
      if (isValidSpiritCosmeticId(item)) {
        unlockedSpiritSet.add(item);
      }
    }
  }
  const unlockedSpiritCosmetics = Array.from(unlockedSpiritSet);

  const equippedSpiritCosmetic =
    isValidSpiritCosmeticId(record.equippedSpiritCosmetic) &&
    unlockedSpiritSet.has(record.equippedSpiritCosmetic)
      ? record.equippedSpiritCosmetic
      : 'crescent_sprout';

  const equippedSpiritSkill = isValidSpiritSkillId(record.equippedSpiritSkill)
    ? record.equippedSpiritSkill
    : 'heal_aura';

  const bossRushBestWave =
    typeof record.bossRushBestWave === 'number' && Number.isFinite(record.bossRushBestWave)
      ? Math.max(0, Math.floor(record.bossRushBestWave))
      : 0;

  const bossRushBestTimeSec =
    typeof record.bossRushBestTimeSec === 'number' &&
    Number.isFinite(record.bossRushBestTimeSec) &&
    record.bossRushBestTimeSec > 0
      ? Math.round(record.bossRushBestTimeSec * 100) / 100
      : null;

  const unlockedCosmeticSet = new Set<AnyCosmeticId>(DEFAULT_UNLOCKED_COSMETICS);
  if (Array.isArray(record.unlockedCosmetics)) {
    for (const item of record.unlockedCosmetics) {
      if (isValidAnyCosmeticId(item)) {
        unlockedCosmeticSet.add(item);
      }
    }
  }
  const unlockedCosmetics = Array.from(unlockedCosmeticSet);

  const rawEquipped =
    record.equippedCosmetics && typeof record.equippedCosmetics === 'object'
      ? (record.equippedCosmetics as Partial<Record<CosmeticCategory, unknown>>)
      : {};
  const equippedCosmetics: EquippedCosmetics = {
    headgear:
      isValidHeadgearCosmeticId(rawEquipped.headgear) &&
      unlockedCosmeticSet.has(rawEquipped.headgear)
        ? rawEquipped.headgear
        : null,
    back:
      isValidBackCosmeticId(rawEquipped.back) && unlockedCosmeticSet.has(rawEquipped.back)
        ? rawEquipped.back
        : null,
    furColor:
      isValidFurColorCosmeticId(rawEquipped.furColor) &&
      unlockedCosmeticSet.has(rawEquipped.furColor)
        ? rawEquipped.furColor
        : null,
    trailStyle:
      isValidTrailStyleCosmeticId(rawEquipped.trailStyle) &&
      unlockedCosmeticSet.has(rawEquipped.trailStyle)
        ? rawEquipped.trailStyle
        : null,
  };

  const huntingMaterials = normalizeHuntingMaterials(record.huntingMaterials);
  const weaponRefinements = normalizeWeaponRefinements(record.weaponRefinements);
  const rawLock =
    record.resonanceLock && typeof record.resonanceLock === 'object'
      ? (record.resonanceLock as Partial<ResonanceLockState>)
      : null;
  const lockedSetId: ThemeSetId | null =
    rawLock && isValidThemeSetId(rawLock.setId) ? rawLock.setId : null;
  const resonanceLock: ResonanceLockState = {
    enabled: Boolean(rawLock?.enabled && lockedSetId),
    setId: lockedSetId,
  };

  const unlockedFamiliarSet = new Set<EclipseFamiliarId>(['shadow_fluff']);
  if (Array.isArray(record.unlockedFamiliars)) {
    for (const item of record.unlockedFamiliars) {
      if (isValidEclipseFamiliarId(item)) {
        unlockedFamiliarSet.add(item);
      }
    }
  }
  const unlockedFamiliars = Array.from(unlockedFamiliarSet);
  const equippedFamiliar: EclipseFamiliarId =
    isValidEclipseFamiliarId(record.equippedFamiliar) &&
    unlockedFamiliarSet.has(record.equippedFamiliar)
      ? record.equippedFamiliar
      : 'shadow_fluff';
  const bestiary = normalizeBestiaryState(record.bestiary);
  const temperedBloodmoonEnabled = Boolean(record.temperedBloodmoonEnabled);
  const graphicsQuality: GraphicsQualityMode = isValidGraphicsQualityMode(record.graphicsQuality)
    ? record.graphicsQuality
    : 'high';

  return {
    shards,
    unlockedSkins,
    equippedSkin,
    unlockedCloaks,
    equippedCloak,
    unlockedMaps,
    clearedMaps,
    defeatedBosses,
    bestCombo,
    totalShardsCollected,
    unlockedWeapons,
    equippedWeapon,
    hpLevel,
    weaponLevels,
    unlockedSpiritCosmetics,
    equippedSpiritCosmetic,
    equippedSpiritSkill,
    bossRushBestWave,
    bossRushBestTimeSec,
    unlockedCosmetics,
    equippedCosmetics,
    huntingMaterials,
    weaponRefinements,
    resonanceLock,
    unlockedFamiliars,
    equippedFamiliar,
    bestiary,
    temperedBloodmoonEnabled,
    graphicsQuality,
  };
}

class SaveManager {
  private memoryFallback: SaveData = cloneSaveData(DEFAULT_SAVE_DATA);

  private persist(data: SaveData): void {
    const normalized = normalizeSaveData(data);
    this.memoryFallback = cloneSaveData(normalized);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      }
    } catch {
      // 忽略 iOS Safari 無痕模式或儲存配額限制所拋出的例外，保留記憶體內存檔狀態
    }
  }

  public load(): SaveData {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed: unknown = JSON.parse(raw);
          const normalized = normalizeSaveData(parsed);
          this.memoryFallback = cloneSaveData(normalized);
          return cloneSaveData(normalized);
        }
      }
    } catch {
      // localStorage 無法讀取或 JSON 損毀時退回預設值／記憶體快取
    }

    return cloneSaveData(this.memoryFallback);
  }

  public addShards(amount: number): SaveData {
    const current = this.load();
    const delta = Number.isFinite(amount) ? Math.floor(amount) : 0;
    const next: SaveData = {
      ...current,
      shards: Math.max(0, current.shards + delta),
      totalShardsCollected:
        delta > 0 ? current.totalShardsCollected + delta : current.totalShardsCollected,
    };
    const evaluated = this.evaluateAndUnlockCosmetics(next);
    return evaluated.data;
  }

  public unlockAndEquipSkin(skinId: SkinId): { success: boolean; data: SaveData } {
    if (!isValidSkinId(skinId)) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    if (
      current.unlockedSkins.includes(skinId) ||
      isCosmeticConditionMet(SKIN_CONFIGS[skinId].unlockCondition, current)
    ) {
      const unlockedSkins = current.unlockedSkins.includes(skinId)
        ? current.unlockedSkins
        : [...current.unlockedSkins, skinId];
      const updated: SaveData = {
        ...current,
        unlockedSkins,
        equippedSkin: skinId,
      };
      this.persist(updated);
      return { success: true, data: cloneSaveData(updated) };
    }

    const price = SKIN_PRICES[skinId];
    if (current.shards < price) {
      return { success: false, data: cloneSaveData(current) };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - price,
      unlockedSkins: [...current.unlockedSkins, skinId],
      equippedSkin: skinId,
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public unlockAndEquipCloak(cloakId: CloakId): { success: boolean; data: SaveData } {
    if (!isValidCloakId(cloakId)) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    if (
      current.unlockedCloaks.includes(cloakId) ||
      isCosmeticConditionMet(CLOAK_CONFIGS[cloakId].unlockCondition, current)
    ) {
      const unlockedCloaks = current.unlockedCloaks.includes(cloakId)
        ? current.unlockedCloaks
        : [...current.unlockedCloaks, cloakId];
      const updated: SaveData = {
        ...current,
        unlockedCloaks,
        equippedCloak: cloakId,
      };
      this.persist(updated);
      return { success: true, data: cloneSaveData(updated) };
    }

    const price = CLOAK_PRICES[cloakId];
    if (current.shards < price) {
      return { success: false, data: cloneSaveData(current) };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - price,
      unlockedCloaks: [...current.unlockedCloaks, cloakId],
      equippedCloak: cloakId,
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public evaluateAndUnlockCosmetics(baseData?: SaveData): CosmeticUnlockResult {
    const current = baseData ? cloneSaveData(baseData) : this.load();
    const skinSet = new Set<SkinId>(current.unlockedSkins);
    const cloakSet = new Set<CloakId>(current.unlockedCloaks);
    const newlyUnlockedSkins: SkinId[] = [];
    const newlyUnlockedCloaks: CloakId[] = [];

    for (const skinId of SKIN_ORDER) {
      if (!skinSet.has(skinId) && isCosmeticConditionMet(SKIN_CONFIGS[skinId].unlockCondition, current)) {
        skinSet.add(skinId);
        newlyUnlockedSkins.push(skinId);
      }
    }

    for (const cloakId of CLOAK_ORDER) {
      if (
        !cloakSet.has(cloakId) &&
        isCosmeticConditionMet(CLOAK_CONFIGS[cloakId].unlockCondition, current)
      ) {
        cloakSet.add(cloakId);
        newlyUnlockedCloaks.push(cloakId);
      }
    }

    const updated: SaveData = {
      ...current,
      unlockedSkins: Array.from(skinSet),
      unlockedCloaks: Array.from(cloakSet),
    };
    this.persist(updated);

    return {
      data: cloneSaveData(updated),
      newlyUnlockedSkins,
      newlyUnlockedCloaks,
    };
  }

  public recordBattleProgress(progress: BattleProgressInput): CosmeticUnlockResult {
    const current = this.load();
    const clearedSet = new Set<MapId>(current.clearedMaps);
    const bossSet = new Set<BossType>(current.defeatedBosses);

    const earnedShards =
      typeof progress.shardsEarned === 'number' && Number.isFinite(progress.shardsEarned)
        ? Math.max(0, Math.floor(progress.shardsEarned))
        : 0;
    const runCombo =
      typeof progress.maxCombo === 'number' && Number.isFinite(progress.maxCombo)
        ? Math.max(0, Math.floor(progress.maxCombo))
        : 0;

    if (progress.victory && progress.stageCleared && isValidMapId(progress.mapId)) {
      clearedSet.add(progress.mapId);
    }
    if (progress.bossDefeated && isValidBossType(progress.bossDefeated)) {
      bossSet.add(progress.bossDefeated);
    }

    const updatedBestiary = applyBestiaryRunUpdate(current.bestiary, {
      weaponId: progress.weaponUsed,
      countWeaponSortie: Boolean(progress.victory && progress.stageCleared),
      temperedVictory: Boolean(progress.temperedVictory && progress.victory && progress.stageCleared),
      encounters: progress.bestiaryEncounters,
    });

    const next: SaveData = {
      ...current,
      shards: Math.max(0, current.shards + earnedShards),
      totalShardsCollected: current.totalShardsCollected + earnedShards,
      bestCombo: Math.max(current.bestCombo, runCombo),
      clearedMaps: Array.from(clearedSet),
      defeatedBosses: Array.from(bossSet),
      bestiary: updatedBestiary,
    };

    return this.evaluateAndUnlockCosmetics(next);
  }

  public recordBossRushResult(input: BossRushRecordInput): BossRushRecordResult {
    const current = this.load();
    const bossSet = new Set<BossType>(current.defeatedBosses);

    if (Array.isArray(input.defeatedBosses)) {
      for (const bossType of input.defeatedBosses) {
        if (isValidBossType(bossType)) {
          bossSet.add(bossType);
        }
      }
    }

    const clearedWaves =
      typeof input.clearedWaves === 'number' && Number.isFinite(input.clearedWaves)
        ? Math.max(0, Math.floor(input.clearedWaves))
        : 0;

    const earnedShards =
      typeof input.shardsEarned === 'number' && Number.isFinite(input.shardsEarned)
        ? Math.max(0, Math.floor(input.shardsEarned))
        : 0;

    const runCombo =
      typeof input.maxCombo === 'number' && Number.isFinite(input.maxCombo)
        ? Math.max(0, Math.floor(input.maxCombo))
        : 0;

    const isNewBestWave = clearedWaves > current.bossRushBestWave;
    const nextBestWave = isNewBestWave ? clearedWaves : current.bossRushBestWave;

    const validTimeSec =
      clearedWaves >= 3 &&
      typeof input.threeWaveClearTimeSec === 'number' &&
      Number.isFinite(input.threeWaveClearTimeSec) &&
      input.threeWaveClearTimeSec > 0
        ? Math.round(input.threeWaveClearTimeSec * 100) / 100
        : null;

    const isNewBestTime =
      validTimeSec !== null &&
      (current.bossRushBestTimeSec === null || validTimeSec < current.bossRushBestTimeSec);

    const nextBestTimeSec = isNewBestTime ? validTimeSec : current.bossRushBestTimeSec;

    const updatedBestiary = applyBestiaryRunUpdate(current.bestiary, {
      weaponId: input.weaponUsed,
      countWeaponSortie: clearedWaves > 0,
      temperedVictory: Boolean(input.temperedVictory && clearedWaves >= 3),
      encounters: input.bestiaryEncounters,
    });

    const next: SaveData = {
      ...current,
      shards: Math.max(0, current.shards + earnedShards),
      totalShardsCollected: current.totalShardsCollected + earnedShards,
      bestCombo: Math.max(current.bestCombo, runCombo),
      defeatedBosses: Array.from(bossSet),
      bossRushBestWave: nextBestWave,
      bossRushBestTimeSec: nextBestTimeSec,
      bestiary: updatedBestiary,
    };

    const evaluated = this.evaluateAndUnlockCosmetics(next);
    return {
      ...evaluated,
      isNewBestWave,
      isNewBestTime,
    };
  }

  public unlockMap(mapId: MapId): { success: boolean; data: SaveData } {
    if (!isValidMapId(mapId)) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    if (current.unlockedMaps.includes(mapId)) {
      return { success: true, data: cloneSaveData(current) };
    }

    const cost = MAP_CONFIGS[mapId].unlockCost;
    if (current.shards < cost) {
      return { success: false, data: cloneSaveData(current) };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - cost,
      unlockedMaps: [...current.unlockedMaps, mapId],
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public unlockAndEquipWeapon(weaponId: WeaponId): { success: boolean; data: SaveData } {
    if (!isValidWeaponId(weaponId)) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    if (current.unlockedWeapons.includes(weaponId)) {
      const updated: SaveData = {
        ...current,
        equippedWeapon: weaponId,
      };
      this.persist(updated);
      return { success: true, data: cloneSaveData(updated) };
    }

    const cost = WEAPON_CONFIGS[weaponId].unlockCost;
    if (current.shards < cost) {
      return { success: false, data: cloneSaveData(current) };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - cost,
      unlockedWeapons: [...current.unlockedWeapons, weaponId],
      equippedWeapon: weaponId,
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public getMaxHp(data: SaveData): number {
    return getMaxHp(data);
  }

  public getWeaponDamageMultiplier(data: SaveData, weaponId: WeaponId): number {
    return getWeaponDamageMultiplier(data, weaponId);
  }

  public getHpUpgradeCost(level: number): number {
    return getHpUpgradeCost(level);
  }

  public getWeaponUpgradeCost(level: number): number {
    return getWeaponUpgradeCost(level);
  }

  public upgradeMaxHp(): { success: boolean; data: SaveData } {
    const current = this.load();
    if (current.hpLevel >= MAX_UPGRADE_LEVEL) {
      return { success: false, data: cloneSaveData(current) };
    }

    const cost = getHpUpgradeCost(current.hpLevel);
    if (current.shards < cost) {
      return { success: false, data: cloneSaveData(current) };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - cost,
      hpLevel: current.hpLevel + 1,
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public upgradeWeapon(weaponId: WeaponId): { success: boolean; data: SaveData } {
    if (!isValidWeaponId(weaponId)) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    if (!current.unlockedWeapons.includes(weaponId)) {
      return { success: false, data: cloneSaveData(current) };
    }

    const currentLevel = current.weaponLevels[weaponId] || 0;
    if (currentLevel >= MAX_UPGRADE_LEVEL) {
      return { success: false, data: cloneSaveData(current) };
    }

    const cost = getWeaponUpgradeCost(currentLevel);
    if (current.shards < cost) {
      return { success: false, data: cloneSaveData(current) };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - cost,
      weaponLevels: {
        ...current.weaponLevels,
        [weaponId]: currentLevel + 1,
      },
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public unlockAndEquipSpiritCosmetic(
    cosmeticId: SpiritCosmeticId
  ): { success: boolean; data: SaveData } {
    if (!isValidSpiritCosmeticId(cosmeticId)) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    if (current.unlockedSpiritCosmetics.includes(cosmeticId)) {
      const updated: SaveData = {
        ...current,
        equippedSpiritCosmetic: cosmeticId,
      };
      this.persist(updated);
      return { success: true, data: cloneSaveData(updated) };
    }

    const cost = SPIRIT_COSMETICS[cosmeticId].unlockCost;
    if (current.shards < cost) {
      return { success: false, data: cloneSaveData(current) };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - cost,
      unlockedSpiritCosmetics: [...current.unlockedSpiritCosmetics, cosmeticId],
      equippedSpiritCosmetic: cosmeticId,
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public equipSpiritSkill(skillId: SpiritSkillId): { success: boolean; data: SaveData } {
    if (!isValidSpiritSkillId(skillId)) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    const updated: SaveData = {
      ...current,
      equippedSpiritSkill: skillId,
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public unlockAndEquipCosmetic(
    cosmeticId: AnyCosmeticId
  ): { success: boolean; data: SaveData; unlockedNew: boolean } {
    if (!isValidAnyCosmeticId(cosmeticId)) {
      return { success: false, data: this.load(), unlockedNew: false };
    }

    const item = COSMETIC_ITEM_MAP[cosmeticId];
    const current = this.load();
    const alreadyUnlocked =
      current.unlockedCosmetics.includes(cosmeticId) || item.price <= 0;

    if (alreadyUnlocked) {
      const unlockedCosmetics = current.unlockedCosmetics.includes(cosmeticId)
        ? current.unlockedCosmetics
        : [...current.unlockedCosmetics, cosmeticId];
      const updated: SaveData = {
        ...current,
        unlockedCosmetics,
        equippedCosmetics: {
          ...current.equippedCosmetics,
          [item.category]: cosmeticId,
        },
      };
      this.persist(updated);
      return { success: true, data: cloneSaveData(updated), unlockedNew: false };
    }

    if (item.craftOnly) {
      return { success: false, data: cloneSaveData(current), unlockedNew: false };
    }

    if (current.shards < item.price) {
      return { success: false, data: cloneSaveData(current), unlockedNew: false };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - item.price,
      unlockedCosmetics: [...current.unlockedCosmetics, cosmeticId],
      equippedCosmetics: {
        ...current.equippedCosmetics,
        [item.category]: cosmeticId,
      },
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated), unlockedNew: true };
  }

  public unequipCosmeticSlot(
    category: CosmeticCategory
  ): { success: boolean; data: SaveData } {
    const current = this.load();
    if (current.equippedCosmetics[category] === null) {
      return { success: true, data: cloneSaveData(current) };
    }
    const updated: SaveData = {
      ...current,
      equippedCosmetics: {
        ...current.equippedCosmetics,
        [category]: null,
      },
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public addHuntingMaterials(
    drops: Partial<Record<HuntingMaterialId, number>>
  ): SaveData {
    const current = this.load();
    const nextMats = { ...current.huntingMaterials };
    mergeHuntingMaterialDrops(nextMats, drops);
    const updated: SaveData = {
      ...current,
      huntingMaterials: nextMats,
    };
    this.persist(updated);
    return cloneSaveData(updated);
  }

  public craftCosmeticWithMaterials(
    cosmeticId: AnyCosmeticId
  ): { success: boolean; data: SaveData } {
    if (!isValidAnyCosmeticId(cosmeticId)) {
      return { success: false, data: this.load() };
    }
    const recipe = LUNAR_CRAFT_RECIPE_MAP[cosmeticId];
    if (!recipe) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    if (current.unlockedCosmetics.includes(cosmeticId)) {
      const updated: SaveData = {
        ...current,
        equippedCosmetics: {
          ...current.equippedCosmetics,
          [recipe.category]: cosmeticId,
        },
      };
      this.persist(updated);
      return { success: true, data: cloneSaveData(updated) };
    }

    if (!canAffordCraftRecipe(recipe, current.shards, current.huntingMaterials)) {
      return { success: false, data: cloneSaveData(current) };
    }

    const nextMats = { ...current.huntingMaterials };
    (Object.entries(recipe.materials) as [HuntingMaterialId, number][]).forEach(([matId, need]) => {
      nextMats[matId] = Math.max(0, (nextMats[matId] || 0) - need);
    });

    const updated: SaveData = {
      ...current,
      shards: current.shards - recipe.shards,
      huntingMaterials: nextMats,
      unlockedCosmetics: [...current.unlockedCosmetics, cosmeticId],
      equippedCosmetics: {
        ...current.equippedCosmetics,
        [recipe.category]: cosmeticId,
      },
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public refineWeapon(weaponId: WeaponId): { success: boolean; data: SaveData } {
    if (!isValidWeaponId(weaponId)) {
      return { success: false, data: this.load() };
    }
    const current = this.load();
    if (!current.unlockedWeapons.includes(weaponId)) {
      return { success: false, data: cloneSaveData(current) };
    }
    const tier = current.weaponRefinements[weaponId] || 0;
    if (
      tier >= WEAPON_REFINEMENT_MAX_TIER ||
      !canAffordWeaponRefinement(tier, current.huntingMaterials)
    ) {
      return { success: false, data: cloneSaveData(current) };
    }

    const nextMats = { ...current.huntingMaterials };
    nextMats.obsidian_broken_horn = Math.max(
      0,
      nextMats.obsidian_broken_horn - WEAPON_REFINEMENT_COST_PER_TIER.obsidian_broken_horn
    );
    nextMats.shattered_crystal_core = Math.max(
      0,
      nextMats.shattered_crystal_core - WEAPON_REFINEMENT_COST_PER_TIER.shattered_crystal_core
    );

    const updated: SaveData = {
      ...current,
      huntingMaterials: nextMats,
      weaponRefinements: {
        ...current.weaponRefinements,
        [weaponId]: tier + 1,
      },
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public setResonanceLock(lockState: ResonanceLockState): { success: boolean; data: SaveData } {
    const current = this.load();
    const validSetId = lockState.setId && isValidThemeSetId(lockState.setId) ? lockState.setId : null;
    const updated: SaveData = {
      ...current,
      resonanceLock: {
        enabled: Boolean(lockState.enabled && validSetId),
        setId: validSetId,
      },
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public unlockAndEquipFamiliar(
    familiarId: EclipseFamiliarId
  ): { success: boolean; data: SaveData; unlockedNew: boolean } {
    if (!isValidEclipseFamiliarId(familiarId)) {
      return { success: false, data: this.load(), unlockedNew: false };
    }
    const current = this.load();
    if (current.unlockedFamiliars.includes(familiarId)) {
      const updated: SaveData = {
        ...current,
        equippedFamiliar: familiarId,
      };
      this.persist(updated);
      return { success: true, data: cloneSaveData(updated), unlockedNew: false };
    }

    const cost = ECLIPSE_FAMILIARS[familiarId].unlockCost;
    if (current.shards < cost) {
      return { success: false, data: cloneSaveData(current), unlockedNew: false };
    }

    const updated: SaveData = {
      ...current,
      shards: current.shards - cost,
      unlockedFamiliars: [...current.unlockedFamiliars, familiarId],
      equippedFamiliar: familiarId,
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated), unlockedNew: true };
  }

  public claimBestiaryMilestone(milestoneId: string): { success: boolean; data: SaveData } {
    const milestone = BESTIARY_MILESTONES.find((m) => m.id === milestoneId);
    if (!milestone) {
      return { success: false, data: this.load() };
    }
    const current = this.load();
    if (current.bestiary.claimedMilestones.includes(milestoneId)) {
      return { success: false, data: cloneSaveData(current) };
    }
    if (milestone.getProgress(current.bestiary) < milestone.target) {
      return { success: false, data: cloneSaveData(current) };
    }

    const nextMats = { ...current.huntingMaterials };
    if (milestone.reward.materials) {
      mergeHuntingMaterialDrops(nextMats, milestone.reward.materials);
    }

    const nextBestiary: BestiaryState = {
      ...current.bestiary,
      claimedMilestones: [...current.bestiary.claimedMilestones, milestoneId],
    };

    const next: SaveData = {
      ...current,
      shards: current.shards + milestone.reward.shards,
      totalShardsCollected: current.totalShardsCollected + milestone.reward.shards,
      huntingMaterials: nextMats,
      bestiary: nextBestiary,
    };
    const evaluated = this.evaluateAndUnlockCosmetics(next);
    return { success: true, data: evaluated.data };
  }

  public setTemperedBloodmoonEnabled(enabled: boolean): { success: boolean; data: SaveData } {
    const current = this.load();
    const updated: SaveData = {
      ...current,
      temperedBloodmoonEnabled: Boolean(enabled),
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }

  public setGraphicsQuality(mode: GraphicsQualityMode): { success: boolean; data: SaveData } {
    const current = this.load();
    const nextMode: GraphicsQualityMode = isValidGraphicsQualityMode(mode) ? mode : 'high';
    const updated: SaveData = {
      ...current,
      graphicsQuality: nextMode,
    };
    this.persist(updated);
    return { success: true, data: cloneSaveData(updated) };
  }
}

export const saveManager = new SaveManager();
