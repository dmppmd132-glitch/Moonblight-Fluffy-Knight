import { MAP_CONFIGS, type MapId } from './maps';
import { SKIN_CONFIGS, type SkinId } from './rabbitModel';
import { WEAPON_CONFIGS, type WeaponId } from './weapons';

export interface SaveData {
  /** 微光碎片數量 */
  shards: number;
  /** 已解鎖造型列表 */
  unlockedSkins: SkinId[];
  /** 目前穿戴造型 */
  equippedSkin: SkinId;
  /** 已解鎖地圖列表 */
  unlockedMaps: MapId[];
  /** 已解鎖武器列表 */
  unlockedWeapons: WeaponId[];
  /** 目前裝備武器 */
  equippedWeapon: WeaponId;
  /** 生命祝福等級（0~10 級，每級 +20 最大生命值） */
  hpLevel: number;
  /** 六把武器各自的鍛造強化等級（0~10 級，每級 +15% 傷害倍率） */
  weaponLevels: Record<WeaponId, number>;
}

export const SKIN_ORDER: readonly SkinId[] = [
  'moonlight_knight',
  'shadow_assassin',
  'astral_paladin',
  'crimson_bloodhunter',
  'inari_miko',
];

export const SKIN_PRICES: Record<SkinId, number> = {
  moonlight_knight: 0,
  shadow_assassin: 30,
  astral_paladin: 80,
  crimson_bloodhunter: 120,
  inari_miko: 160,
};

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
  unlockedMaps: ['moonlight_ruins'],
  unlockedWeapons: ['greatsword', 'twinblades', 'katana'],
  equippedWeapon: 'greatsword',
  hpLevel: 0,
  weaponLevels: { ...DEFAULT_WEAPON_LEVELS },
};

function isValidSkinId(value: unknown): value is SkinId {
  return typeof value === 'string' && value in SKIN_CONFIGS;
}

function isValidMapId(value: unknown): value is MapId {
  return typeof value === 'string' && value in MAP_CONFIGS;
}

function isValidWeaponId(value: unknown): value is WeaponId {
  return typeof value === 'string' && value in WEAPON_CONFIGS;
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
  return 1 + (data.weaponLevels[weaponId] || 0) * 0.15;
}

export function getHpUpgradeCost(level: number): number {
  return 30 + level * 25;
}

export function getWeaponUpgradeCost(level: number): number {
  return 25 + level * 20;
}

function cloneSaveData(data: SaveData): SaveData {
  return {
    shards: data.shards,
    unlockedSkins: [...data.unlockedSkins],
    equippedSkin: data.equippedSkin,
    unlockedMaps: [...data.unlockedMaps],
    unlockedWeapons: [...data.unlockedWeapons],
    equippedWeapon: data.equippedWeapon,
    hpLevel: data.hpLevel,
    weaponLevels: { ...data.weaponLevels },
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

  const unlockedMapSet = new Set<MapId>(['moonlight_ruins']);
  if (Array.isArray(record.unlockedMaps)) {
    for (const item of record.unlockedMaps) {
      if (isValidMapId(item)) {
        unlockedMapSet.add(item);
      }
    }
  }
  const unlockedMaps = Array.from(unlockedMapSet);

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

  return {
    shards,
    unlockedSkins,
    equippedSkin,
    unlockedMaps,
    unlockedWeapons,
    equippedWeapon,
    hpLevel,
    weaponLevels,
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
    };
    this.persist(next);
    return cloneSaveData(next);
  }

  public unlockAndEquipSkin(skinId: SkinId): { success: boolean; data: SaveData } {
    if (!isValidSkinId(skinId)) {
      return { success: false, data: this.load() };
    }

    const current = this.load();
    if (current.unlockedSkins.includes(skinId)) {
      const updated: SaveData = {
        ...current,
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
}

export const saveManager = new SaveManager();
