import type {
  AnyCosmeticId,
  BackCosmeticId,
  CosmeticCategory,
  EquippedCosmetics,
  FurColorCosmeticId,
  HeadgearCosmeticId,
  TrailStyleCosmeticId,
} from '../game/cosmeticCatalog';
import type { WeaponId } from '../game/weapons';
import type { HuntingMaterialId, HuntingMaterialInventory } from './bossHunt';

export type ThemeSetId =
  | 'crimson_onidragon'
  | 'astral_seraph'
  | 'abyssal_reaper'
  | 'cyber_moonrabbit'
  | 'eclipse_hierophant';

export interface ThemeSetPieces {
  headgear: HeadgearCosmeticId;
  furColor: FurColorCosmeticId;
  back: BackCosmeticId;
  trailStyle: TrailStyleCosmeticId;
}

export interface ThemeSetDefinition {
  id: ThemeSetId;
  name: string;
  shortName: string;
  subtitle: string;
  accentHex: string;
  glowHex: number;
  pieces: ThemeSetPieces;
  twoPieceTitle: string;
  twoPieceDesc: string;
  fourPieceTitle: string;
  fourPieceDesc: string;
}

export const THEME_SET_ORDER: readonly ThemeSetId[] = [
  'crimson_onidragon',
  'astral_seraph',
  'abyssal_reaper',
  'cyber_moonrabbit',
  'eclipse_hierophant',
];

export const THEME_SET_DEFINITIONS: Record<ThemeSetId, ThemeSetDefinition> = {
  crimson_onidragon: {
    id: 'crimson_onidragon',
    name: '【緋紅・鬼武龍骨】',
    shortName: '鬼武龍骨',
    subtitle: 'Crimson Onidragon Resonance',
    accentHex: '#fb7185',
    glowHex: 0xe11d48,
    pieces: {
      headgear: 'extermination_dragon_horns',
      furColor: 'crimson_dragonscale_haori',
      back: 'dragonbone_eclipse_six_wings',
      trailStyle: 'crimson_dragon_thunder_trail',
    },
    twoPieceTitle: '2 件共鳴 · 破龍會心',
    twoPieceDesc: '暴擊率 +12%，對巨獸首領「斬斷／粉碎」部位破壞累積速度 +25%',
    fourPieceTitle: '4 件共鳴 · 龍魂解放',
    fourPieceDesc: '全螢幕無雙奧義終結傷害 +30%，釋放奧義後 6 秒內普攻附帶緋紅月弧劍氣波',
  },
  astral_seraph: {
    id: 'astral_seraph',
    name: '【星穹・聖輝天翼】',
    shortName: '聖輝天翼',
    subtitle: 'Astral Seraph Resonance',
    accentHex: '#fde047',
    glowHex: 0xfacc15,
    pieces: {
      headgear: 'astral_crown_halo',
      furColor: 'platinum_starweave_cloak',
      back: 'seraph_halo_wings',
      trailStyle: 'holy_white_starlight_trail',
    },
    twoPieceTitle: '2 件共鳴 · 星步御風',
    twoPieceDesc: '基礎移動速度 +12%，閃避翻滾無敵幀時間大幅延長（+0.14 秒）',
    fourPieceTitle: '4 件共鳴 · 熾天守護',
    fourPieceDesc: '無雙能量獲取效率 +25%，且每 10 秒自動凝聚「減傷星盾」（抵禦下次受擊 55% 傷害）',
  },
  abyssal_reaper: {
    id: 'abyssal_reaper',
    name: '【深淵・幽冥死神】',
    shortName: '幽冥死神',
    subtitle: 'Abyssal Reaper Resonance',
    accentHex: '#2dd4bf',
    glowHex: 0x14b8a6,
    pieces: {
      headgear: 'netherfire_reaper_hood',
      furColor: 'dark_violet_crow_attire',
      back: 'floating_blackmoon_wheel',
      trailStyle: 'nether_abyssal_flame_trail',
    },
    twoPieceTitle: '2 件共鳴 · 刈魂汲血',
    twoPieceDesc: '擊殺任何敵人時立即回復 4% 最大生命值',
    fourPieceTitle: '4 件共鳴 · 死神處刑',
    fourPieceDesc: '對處於硬直／破防狀態，或背對騎士的敵人與首領傷害額外提升 +35%',
  },
  cyber_moonrabbit: {
    id: 'cyber_moonrabbit',
    name: '【幻光・賽博月兔】',
    shortName: '賽博月兔',
    subtitle: 'Cyber Moonrabbit Resonance',
    accentHex: '#22d3ee',
    glowHex: 0x0ea5e9,
    pieces: {
      headgear: 'holo_moonrabbit_visor',
      furColor: 'luminous_tech_robe',
      back: 'geometric_photon_wings',
      trailStyle: 'neon_plasma_moon_trail',
    },
    twoPieceTitle: '2 件共鳴 · 光速運算',
    twoPieceDesc: '基礎攻速 +15%，連段揮擊與收招動作銜接更迅捷流暢',
    fourPieceTitle: '4 件共鳴 · 電漿連鎖',
    fourPieceDesc: '每第 4 下普攻觸發高壓連鎖閃電，自動彈射並貫穿最多 3 名鄰近敵人／首領',
  },
  eclipse_hierophant: {
    id: 'eclipse_hierophant',
    name: '【蝕日・古神祭司】',
    shortName: '蝕日古神',
    subtitle: 'Eclipse Hierophant Resonance',
    accentHex: '#fbbf24',
    glowHex: 0xf59e0b,
    pieces: {
      headgear: 'obsidian_eclipsesun_crown',
      furColor: 'goldthread_priest_robe',
      back: 'eclipsesun_golden_wheel',
      trailStyle: 'eclipsesun_goldflame_trail',
    },
    twoPieceTitle: '2 件共鳴 · 古神日冕',
    twoPieceDesc: '無雙充能效率 +18%，「閃避躍起跳砍」與重擊傷害額外 +15%',
    fourPieceTitle: '4 件共鳴 · 蝕日焚天',
    fourPieceDesc: '奧義與跳砍命中觸發太陽金「蝕日灼印」範圍爆裂；部位破壞硬直巨獸承傷再 +25%',
  },
};

export interface ResonanceLockState {
  enabled: boolean;
  setId: ThemeSetId | null;
}

export interface FashionResonanceBonuses {
  activeSetId: ThemeSetId | null;
  activeSetName: string;
  activeTier: 0 | 2 | 4;
  isTransmogLocked: boolean;
  pieceCounts: Record<ThemeSetId, number>;
  /** 鬼武龍骨 2pc */
  critChanceBonus: number;
  partBreakSpeedMult: number;
  /** 鬼武龍骨 4pc */
  ultFinaleDamageMult: number;
  postUltBladeWaveDuration: number;
  /** 聖輝天翼 2pc */
  moveSpeedMult: number;
  dodgeInvulnBonus: number;
  /** 聖輝天翼 4pc / 蝕日古神 2pc */
  ultChargeMult: number;
  starShieldIntervalSec: number;
  /** 幽冥死神 2pc */
  killHealRatio: number;
  /** 幽冥死神 4pc */
  staggerOrBackstabDamageMult: number;
  /** 賽博月兔 2pc */
  attackSpeedBonus: number;
  /** 賽博月兔 4pc */
  chainLightningEvery4th: boolean;
  /** 蝕日・古神祭司 2pc / 4pc */
  leapAndHeavyDamageMult: number;
  eclipseSunBrandPct: number;
  partBreakStaggerDamageMult: number;
}

export function createNeutralResonanceBonuses(): FashionResonanceBonuses {
  return {
    activeSetId: null,
    activeSetName: '',
    activeTier: 0,
    isTransmogLocked: false,
    pieceCounts: {
      crimson_onidragon: 0,
      astral_seraph: 0,
      abyssal_reaper: 0,
      cyber_moonrabbit: 0,
      eclipse_hierophant: 0,
    },
    critChanceBonus: 0,
    partBreakSpeedMult: 1,
    ultFinaleDamageMult: 1,
    postUltBladeWaveDuration: 0,
    moveSpeedMult: 1,
    dodgeInvulnBonus: 0,
    ultChargeMult: 1,
    starShieldIntervalSec: 0,
    killHealRatio: 0,
    staggerOrBackstabDamageMult: 1,
    attackSpeedBonus: 0,
    chainLightningEvery4th: false,
    leapAndHeavyDamageMult: 1,
    eclipseSunBrandPct: 0,
    partBreakStaggerDamageMult: 1,
  };
}

export function getUnlockedSetPieceCount(
  setId: ThemeSetId,
  unlockedCosmetics: readonly AnyCosmeticId[]
): number {
  const pieces = THEME_SET_DEFINITIONS[setId].pieces;
  let count = 0;
  if (unlockedCosmetics.includes(pieces.headgear)) count += 1;
  if (unlockedCosmetics.includes(pieces.furColor)) count += 1;
  if (unlockedCosmetics.includes(pieces.back)) count += 1;
  if (unlockedCosmetics.includes(pieces.trailStyle)) count += 1;
  return count;
}

export function getEquippedSetPieceCounts(
  equipped: EquippedCosmetics
): Record<ThemeSetId, number> {
  const counts: Record<ThemeSetId, number> = {
    crimson_onidragon: 0,
    astral_seraph: 0,
    abyssal_reaper: 0,
    cyber_moonrabbit: 0,
    eclipse_hierophant: 0,
  };
  for (let i = 0; i < THEME_SET_ORDER.length; i++) {
    const id = THEME_SET_ORDER[i];
    const pieces = THEME_SET_DEFINITIONS[id].pieces;
    let c = 0;
    if (equipped.headgear === pieces.headgear) c += 1;
    if (equipped.furColor === pieces.furColor) c += 1;
    if (equipped.back === pieces.back) c += 1;
    if (equipped.trailStyle === pieces.trailStyle) c += 1;
    counts[id] = c;
  }
  return counts;
}

function applySetTierToBonuses(
  bonuses: FashionResonanceBonuses,
  setId: ThemeSetId,
  tier: 2 | 4
): void {
  if (setId === 'crimson_onidragon') {
    bonuses.critChanceBonus += 0.12;
    bonuses.partBreakSpeedMult *= 1.25;
    if (tier >= 4) {
      bonuses.ultFinaleDamageMult *= 1.3;
      bonuses.postUltBladeWaveDuration = Math.max(bonuses.postUltBladeWaveDuration, 6.0);
    }
  } else if (setId === 'astral_seraph') {
    bonuses.moveSpeedMult *= 1.12;
    bonuses.dodgeInvulnBonus += 0.14;
    if (tier >= 4) {
      bonuses.ultChargeMult *= 1.25;
      bonuses.starShieldIntervalSec = 10.0;
    }
  } else if (setId === 'abyssal_reaper') {
    bonuses.killHealRatio = Math.max(bonuses.killHealRatio, 0.04);
    if (tier >= 4) {
      bonuses.staggerOrBackstabDamageMult *= 1.35;
    }
  } else if (setId === 'cyber_moonrabbit') {
    bonuses.attackSpeedBonus += 0.15;
    if (tier >= 4) {
      bonuses.chainLightningEvery4th = true;
    }
  } else if (setId === 'eclipse_hierophant') {
    bonuses.ultChargeMult *= 1.18;
    bonuses.leapAndHeavyDamageMult *= 1.15;
    if (tier >= 4) {
      bonuses.eclipseSunBrandPct = Math.max(bonuses.eclipseSunBrandPct, 0.28);
      bonuses.partBreakStaggerDamageMult *= 1.25;
    }
  }
}

export function resolveActiveResonance(
  equipped: EquippedCosmetics,
  unlockedCosmetics: readonly AnyCosmeticId[],
  lockState?: ResonanceLockState | null
): FashionResonanceBonuses {
  const bonuses = createNeutralResonanceBonuses();
  const equippedCounts = getEquippedSetPieceCounts(equipped);
  bonuses.pieceCounts = equippedCounts;

  if (lockState?.enabled && lockState.setId) {
    const unlockedCount = getUnlockedSetPieceCount(lockState.setId, unlockedCosmetics);
    const tier: 0 | 2 | 4 = unlockedCount >= 4 ? 4 : unlockedCount >= 2 ? 2 : 0;
    if (tier === 2 || tier === 4) {
      bonuses.activeSetId = lockState.setId;
      bonuses.activeSetName = THEME_SET_DEFINITIONS[lockState.setId].name;
      bonuses.activeTier = tier;
      bonuses.isTransmogLocked = true;
      applySetTierToBonuses(bonuses, lockState.setId, tier);
      return bonuses;
    }
  }

  // 未啟用幻化鎖定時，套用目前穿戴中已達 2/4 件的所有風格效果，並選出主顯示套裝
  let bestSetId: ThemeSetId | null = null;
  let bestTier: 0 | 2 | 4 = 0;

  for (let i = 0; i < THEME_SET_ORDER.length; i++) {
    const id = THEME_SET_ORDER[i];
    const count = equippedCounts[id];
    const tier: 0 | 2 | 4 = count >= 4 ? 4 : count >= 2 ? 2 : 0;
    if (tier === 2 || tier === 4) {
      applySetTierToBonuses(bonuses, id, tier);
      if (tier > bestTier) {
        bestTier = tier;
        bestSetId = id;
      }
    }
  }

  if (bestSetId && bestTier > 0) {
    bonuses.activeSetId = bestSetId;
    bonuses.activeSetName = THEME_SET_DEFINITIONS[bestSetId].name;
    bonuses.activeTier = bestTier;
  }

  return bonuses;
}

export interface LunarCraftRecipe {
  cosmeticId: AnyCosmeticId;
  category: CosmeticCategory;
  setId?: ThemeSetId;
  materials: Partial<Record<HuntingMaterialId, number>>;
  shards: number;
  featured?: boolean;
}

export const LUNAR_CRAFT_RECIPES: readonly LunarCraftRecipe[] = [
  // 核心指定巨獸素材配方
  {
    cosmeticId: 'dragonbone_eclipse_six_wings',
    category: 'back',
    setId: 'crimson_onidragon',
    materials: { eclipse_dragon_tail: 2, starcore_carapace: 2 },
    shards: 500,
    featured: true,
  },
  {
    cosmeticId: 'extermination_dragon_horns',
    category: 'headgear',
    setId: 'crimson_onidragon',
    materials: { obsidian_broken_horn: 3, shattered_crystal_core: 1 },
    shards: 250,
    featured: true,
  },
  {
    cosmeticId: 'crimson_dragonscale_haori',
    category: 'furColor',
    setId: 'crimson_onidragon',
    materials: { eclipse_dragon_tail: 1, starcore_carapace: 2 },
    shards: 350,
    featured: true,
  },
  {
    cosmeticId: 'crimson_dragon_thunder_trail',
    category: 'trailStyle',
    setId: 'crimson_onidragon',
    materials: { obsidian_broken_horn: 2, shattered_crystal_core: 1 },
    shards: 200,
  },
  // 【星穹・聖輝天翼】系列
  {
    cosmeticId: 'seraph_halo_wings',
    category: 'back',
    setId: 'astral_seraph',
    materials: { starcore_carapace: 2, shattered_crystal_core: 3 },
    shards: 450,
    featured: true,
  },
  {
    cosmeticId: 'astral_crown_halo',
    category: 'headgear',
    setId: 'astral_seraph',
    materials: { shattered_crystal_core: 2 },
    shards: 180,
  },
  {
    cosmeticId: 'platinum_starweave_cloak',
    category: 'furColor',
    setId: 'astral_seraph',
    materials: { starcore_carapace: 1, shattered_crystal_core: 2 },
    shards: 260,
  },
  {
    cosmeticId: 'holy_white_starlight_trail',
    category: 'trailStyle',
    setId: 'astral_seraph',
    materials: { shattered_crystal_core: 2 },
    shards: 180,
  },
  // 【深淵・幽冥死神】系列
  {
    cosmeticId: 'floating_blackmoon_wheel',
    category: 'back',
    setId: 'abyssal_reaper',
    materials: { eclipse_dragon_tail: 2, obsidian_broken_horn: 3 },
    shards: 450,
    featured: true,
  },
  {
    cosmeticId: 'netherfire_reaper_hood',
    category: 'headgear',
    setId: 'abyssal_reaper',
    materials: { obsidian_broken_horn: 2 },
    shards: 180,
  },
  {
    cosmeticId: 'dark_violet_crow_attire',
    category: 'furColor',
    setId: 'abyssal_reaper',
    materials: { eclipse_dragon_tail: 1, obsidian_broken_horn: 2 },
    shards: 260,
  },
  {
    cosmeticId: 'nether_abyssal_flame_trail',
    category: 'trailStyle',
    setId: 'abyssal_reaper',
    materials: { obsidian_broken_horn: 2 },
    shards: 180,
  },
  // 【幻光・賽博月兔】系列
  {
    cosmeticId: 'geometric_photon_wings',
    category: 'back',
    setId: 'cyber_moonrabbit',
    materials: { starcore_carapace: 1, shattered_crystal_core: 3 },
    shards: 380,
    featured: true,
  },
  {
    cosmeticId: 'holo_moonrabbit_visor',
    category: 'headgear',
    setId: 'cyber_moonrabbit',
    materials: { obsidian_broken_horn: 1, shattered_crystal_core: 2 },
    shards: 190,
  },
  {
    cosmeticId: 'luminous_tech_robe',
    category: 'furColor',
    setId: 'cyber_moonrabbit',
    materials: { shattered_crystal_core: 3 },
    shards: 240,
  },
  {
    cosmeticId: 'neon_plasma_moon_trail',
    category: 'trailStyle',
    setId: 'cyber_moonrabbit',
    materials: { obsidian_broken_horn: 1, shattered_crystal_core: 2 },
    shards: 190,
  },
  // 【蝕日・古神祭司】系列
  {
    cosmeticId: 'eclipsesun_golden_wheel',
    category: 'back',
    setId: 'eclipse_hierophant',
    materials: { eclipse_dragon_tail: 2, obsidian_broken_horn: 2, shattered_crystal_core: 1 },
    shards: 490,
    featured: true,
  },
  {
    cosmeticId: 'obsidian_eclipsesun_crown',
    category: 'headgear',
    setId: 'eclipse_hierophant',
    materials: { obsidian_broken_horn: 2, shattered_crystal_core: 1 },
    shards: 250,
  },
  {
    cosmeticId: 'goldthread_priest_robe',
    category: 'furColor',
    setId: 'eclipse_hierophant',
    materials: { eclipse_dragon_tail: 1, starcore_carapace: 2 },
    shards: 340,
  },
  {
    cosmeticId: 'eclipsesun_goldflame_trail',
    category: 'trailStyle',
    setId: 'eclipse_hierophant',
    materials: { obsidian_broken_horn: 1, shattered_crystal_core: 2 },
    shards: 230,
  },
  // 營火鍛造工坊限定單品
  {
    cosmeticId: 'starcore_heavy_armor',
    category: 'furColor',
    materials: { starcore_carapace: 1, shattered_crystal_core: 2 },
    shards: 300,
    featured: true,
  },
];

export const LUNAR_CRAFT_RECIPE_MAP: Partial<Record<AnyCosmeticId, LunarCraftRecipe>> =
  LUNAR_CRAFT_RECIPES.reduce(
    (acc, recipe) => {
      acc[recipe.cosmeticId] = recipe;
      return acc;
    },
    {} as Partial<Record<AnyCosmeticId, LunarCraftRecipe>>
  );

export function canAffordCraftRecipe(
  recipe: LunarCraftRecipe,
  shards: number,
  materials: HuntingMaterialInventory
): boolean {
  if (shards < recipe.shards) return false;
  const entries = Object.entries(recipe.materials) as [HuntingMaterialId, number][];
  for (let i = 0; i < entries.length; i++) {
    const [matId, needed] = entries[i];
    if ((materials[matId] || 0) < needed) return false;
  }
  return true;
}

export const WEAPON_REFINEMENT_MAX_TIER = 3;
export const WEAPON_REFINEMENT_ATK_PER_TIER = 0.12;
export const WEAPON_REFINEMENT_COST_PER_TIER: Readonly<Record<HuntingMaterialId, number>> = {
  eclipse_dragon_tail: 0,
  obsidian_broken_horn: 2,
  starcore_carapace: 0,
  shattered_crystal_core: 2,
};

export function canAffordWeaponRefinement(
  currentTier: number,
  materials: HuntingMaterialInventory
): boolean {
  if (currentTier >= WEAPON_REFINEMENT_MAX_TIER) return false;
  return (
    (materials.obsidian_broken_horn || 0) >= WEAPON_REFINEMENT_COST_PER_TIER.obsidian_broken_horn &&
    (materials.shattered_crystal_core || 0) >= WEAPON_REFINEMENT_COST_PER_TIER.shattered_crystal_core
  );
}

export function normalizeWeaponRefinements(raw: unknown): Record<WeaponId, number> {
  const out: Record<WeaponId, number> = {
    greatsword: 0,
    twinblades: 0,
    moon_staff: 0,
    blood_scythe: 0,
    starlight_bow: 0,
    katana: 0,
  };
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  (Object.keys(out) as WeaponId[]).forEach((w) => {
    const val = obj[w];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[w] = Math.max(0, Math.min(WEAPON_REFINEMENT_MAX_TIER, Math.floor(val)));
    }
  });
  return out;
}

export function isValidThemeSetId(value: unknown): value is ThemeSetId {
  return typeof value === 'string' && value in THEME_SET_DEFINITIONS;
}
