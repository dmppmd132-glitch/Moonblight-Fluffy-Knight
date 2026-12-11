import type { WeaponId } from '../game/weapons';

export type HuntingMaterialId =
  | 'eclipse_dragon_tail'
  | 'obsidian_broken_horn'
  | 'starcore_carapace'
  | 'shattered_crystal_core';

export type MaterialRarity = 'rare' | 'epic';
export type PartBreakKind = 'sever' | 'shatter';

export interface HuntingMaterialMeta {
  id: HuntingMaterialId;
  name: string;
  subtitle: string;
  rarity: MaterialRarity;
  rarityLabel: string;
  sourceKind: PartBreakKind;
  sourceLabel: string;
  colorHex: number;
  accentCss: string;
  icon: string;
  description: string;
}

export const HUNTING_MATERIAL_ORDER: readonly HuntingMaterialId[] = [
  'eclipse_dragon_tail',
  'obsidian_broken_horn',
  'starcore_carapace',
  'shattered_crystal_core',
];

export const HUNTING_MATERIALS: Record<HuntingMaterialId, HuntingMaterialMeta> = {
  eclipse_dragon_tail: {
    id: 'eclipse_dragon_tail',
    name: '蝕影龍尾',
    subtitle: 'Eclipse Dragon Tail',
    rarity: 'epic',
    rarityLabel: '稀有',
    sourceKind: 'sever',
    sourceLabel: '斬斷掉落',
    colorHex: 0xf43f5e,
    accentCss: '#fb7185',
    icon: '🐉',
    description: '斬斷巨獸尾節與羽翼時極高機率剝離的熾紅龍骨殘段，為鍛造頂級背飾的核心素材。',
  },
  obsidian_broken_horn: {
    id: 'obsidian_broken_horn',
    name: '黑曜斷角',
    subtitle: 'Obsidian Broken Horn',
    rarity: 'rare',
    rarityLabel: '精良',
    sourceKind: 'sever',
    sourceLabel: '斬斷掉落',
    colorHex: 0xf97316,
    accentCss: '#fb923c',
    icon: '🦴',
    description: '高頻斬擊切裂巨獸角冠時掉落的漆黑晶角，可用於武器月蝕精煉與頭飾鑄造。',
  },
  starcore_carapace: {
    id: 'starcore_carapace',
    name: '星核重甲殼',
    subtitle: 'Starcore Carapace',
    rarity: 'epic',
    rarityLabel: '稀有',
    sourceKind: 'shatter',
    sourceLabel: '粉碎掉落',
    colorHex: 0x38bdf8,
    accentCss: '#38bdf8',
    icon: '🛡️',
    description: '重擊震碎巨獸護甲後剝落的星輝重甲板，蘊含極高密度的星界魔能。',
  },
  shattered_crystal_core: {
    id: 'shattered_crystal_core',
    name: '碎裂結晶核',
    subtitle: 'Shattered Crystal Core',
    rarity: 'rare',
    rarityLabel: '精良',
    sourceKind: 'shatter',
    sourceLabel: '粉碎掉落',
    colorHex: 0xa855f7,
    accentCss: '#c084fc',
    icon: '🔮',
    description: '擊碎巨獸體表月蝕結晶時迸出的高純度結晶碎片，武器月蝕精煉必備素材。',
  },
};

export type HuntingMaterialInventory = Record<HuntingMaterialId, number>;

export function createEmptyHuntingMaterials(): HuntingMaterialInventory {
  return {
    eclipse_dragon_tail: 0,
    obsidian_broken_horn: 0,
    starcore_carapace: 0,
    shattered_crystal_core: 0,
  };
}

export function normalizeHuntingMaterials(raw: unknown): HuntingMaterialInventory {
  const out = createEmptyHuntingMaterials();
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (let i = 0; i < HUNTING_MATERIAL_ORDER.length; i++) {
    const id = HUNTING_MATERIAL_ORDER[i];
    const val = obj[id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[id] = Math.max(0, Math.min(9999, Math.floor(val)));
    }
  }
  return out;
}

export function mergeHuntingMaterialDrops(
  target: HuntingMaterialInventory,
  drops: Partial<Record<HuntingMaterialId, number>>
): void {
  for (let i = 0; i < HUNTING_MATERIAL_ORDER.length; i++) {
    const id = HUNTING_MATERIAL_ORDER[i];
    const count = drops[id] ?? 0;
    if (count > 0) {
      target[id] = Math.min(9999, target[id] + Math.floor(count));
    }
  }
}

export function formatMaterialDropsSummary(
  drops: Partial<Record<HuntingMaterialId, number>>
): string {
  const parts: string[] = [];
  for (let i = 0; i < HUNTING_MATERIAL_ORDER.length; i++) {
    const id = HUNTING_MATERIAL_ORDER[i];
    const count = drops[id] ?? 0;
    if (count > 0) {
      const meta = HUNTING_MATERIALS[id];
      parts.push(`${meta.icon} ${meta.name} ×${count}`);
    }
  }
  return parts.join(' · ');
}

export const BOSS_GIANT_SCALE = 1.35;
export const BOSS_ENRAGE_HP_THRESHOLDS: readonly [number, number] = [0.6, 0.3];
export const BOSS_PART_BREAK_STAGGER_SEC = 1.5;
export const BOSS_SHATTER_DAMAGE_TAKEN_BONUS = 0.15;

export interface WeaponPartBreakEfficiency {
  sever: number;
  shatter: number;
  specialtyLabel: string;
}

const WEAPON_BREAK_EFFICIENCY: Record<WeaponId, WeaponPartBreakEfficiency> = {
  katana: { sever: 1.0, shatter: 0.12, specialtyLabel: '斬斷特化' },
  twinblades: { sever: 1.0, shatter: 0.12, specialtyLabel: '斬斷特化' },
  greatsword: { sever: 0.12, shatter: 1.0, specialtyLabel: '粉碎特化' },
  moon_staff: { sever: 0.12, shatter: 1.0, specialtyLabel: '粉碎特化' },
  starlight_bow: { sever: 0.5, shatter: 0.5, specialtyLabel: '斬粉雙修' },
  blood_scythe: { sever: 0.5, shatter: 0.5, specialtyLabel: '斬粉雙修' },
};

export function getWeaponPartBreakEfficiency(weaponId: WeaponId): WeaponPartBreakEfficiency {
  return WEAPON_BREAK_EFFICIENCY[weaponId] ?? WEAPON_BREAK_EFFICIENCY.greatsword;
}

export interface BossBreakThresholds {
  severMax: number;
  shatterMax: number;
}

export function getBossBreakThresholds(
  maxHp: number,
  isBossRushWave = false
): BossBreakThresholds {
  const base = Math.max(180, Math.round(maxHp * (isBossRushWave ? 0.34 : 0.38)));
  return {
    severMax: base,
    shatterMax: base,
  };
}

export type PartFocusHitZone = 'tail' | 'armor' | 'balanced';

export interface PartBreakPositionBias {
  severMult: number;
  shatterMult: number;
  focusZone: PartFocusHitZone;
}

/**
 * 依攻擊方位（frontBackDot: +1=正面/肩背晶甲, -1=背後/龍尾）與武器特性計算部位命中偏向：
 * - 繞至龍尾／側後方（frontBackDot <= -0.18）：強化「斬斷值」（太刀/雙刀尤為顯著），降低粉碎偏向。
 * - 正對正面／肩背晶甲（frontBackDot >= 0.18）：強化「粉碎值」（大劍/月光法杖尤為顯著），降低斬斷偏向。
 * - 星辰獵月弓、血月巨鐮（斬粉雙修）：維持全角度 1.0x 均衡蓄積不受站位懲罰，仍依方位提供局部部位回饋。
 */
export function resolveDirectionalPartBias(
  weaponId: WeaponId,
  frontBackDot?: number
): PartBreakPositionBias {
  if (typeof frontBackDot !== 'number' || !Number.isFinite(frontBackDot)) {
    return { severMult: 1, shatterMult: 1, focusZone: 'balanced' };
  }
  const dot = Math.max(-1, Math.min(1, frontBackDot));
  const isBalancedWeapon = weaponId === 'starlight_bow' || weaponId === 'blood_scythe';
  const isSeverSpecialty = weaponId === 'katana' || weaponId === 'twinblades';
  const isShatterSpecialty = weaponId === 'greatsword' || weaponId === 'moon_staff';

  if (isBalancedWeapon) {
    return {
      severMult: 1.0,
      shatterMult: 1.0,
      focusZone: dot <= -0.18 ? 'tail' : dot >= 0.18 ? 'armor' : 'balanced',
    };
  }

  if (dot <= -0.18) {
    const rearIntensity = Math.min(1, (-dot - 0.18) / 0.82);
    return {
      severMult: isSeverSpecialty ? 1.5 + rearIntensity * 0.35 : 1.2 + rearIntensity * 0.15,
      shatterMult: 0.55 - rearIntensity * 0.15,
      focusZone: 'tail',
    };
  }

  if (dot >= 0.18) {
    const frontIntensity = Math.min(1, (dot - 0.18) / 0.82);
    return {
      severMult: 0.55 - frontIntensity * 0.15,
      shatterMult: isShatterSpecialty ? 1.5 + frontIntensity * 0.35 : 1.2 + frontIntensity * 0.15,
      focusZone: 'armor',
    };
  }

  return { severMult: 1.0, shatterMult: 1.0, focusZone: 'balanced' };
}

export interface PartBreakBuildupInput {
  weaponId: WeaponId;
  damage: number;
  isHeavyOrUlt: boolean;
  partBreakSpeedMult?: number;
  frontBackDot?: number;
}

export interface PartBreakBuildupDelta {
  severDelta: number;
  shatterDelta: number;
  focusZone: PartFocusHitZone;
}

export function computePartBreakBuildup(input: PartBreakBuildupInput): PartBreakBuildupDelta {
  const eff = getWeaponPartBreakEfficiency(input.weaponId);
  const posBias = resolveDirectionalPartBias(input.weaponId, input.frontBackDot);
  const weight = input.isHeavyOrUlt ? 1.28 : 1.0;
  const speedMult = Math.max(0.5, input.partBreakSpeedMult ?? 1.0);
  const rawBase = Math.max(4, input.damage) * weight * speedMult;
  return {
    severDelta: rawBase * eff.sever * posBias.severMult,
    shatterDelta: rawBase * eff.shatter * posBias.shatterMult,
    focusZone: posBias.focusZone,
  };
}

export interface MaterialDropEntry {
  materialId: HuntingMaterialId;
  count: number;
}

export function rollPartBreakDrops(
  kind: PartBreakKind,
  isHighTierBoss: boolean,
  temperedBoost = false
): MaterialDropEntry[] {
  const rareId: HuntingMaterialId =
    kind === 'sever' ? 'obsidian_broken_horn' : 'shattered_crystal_core';
  const epicId: HuntingMaterialId =
    kind === 'sever' ? 'eclipse_dragon_tail' : 'starcore_carapace';

  const rareCount = temperedBoost ? (Math.random() < 0.85 ? 2 : 1) : Math.random() < 0.6 ? 2 : 1;
  const entries: MaterialDropEntry[] = [{ materialId: rareId, count: rareCount }];

  const epicChance = temperedBoost ? 0.95 : isHighTierBoss ? 0.85 : 0.55;
  if (Math.random() < epicChance) {
    entries.push({ materialId: epicId, count: temperedBoost && Math.random() < 0.35 ? 2 : 1 });
  }
  return entries;
}

export function rollBossKillDrop(
  isHighTierBoss = false,
  temperedBoost = false
): MaterialDropEntry[] {
  const idx = Math.floor(Math.random() * HUNTING_MATERIAL_ORDER.length);
  const firstId = HUNTING_MATERIAL_ORDER[idx];
  const entries: MaterialDropEntry[] = [{ materialId: firstId, count: 1 }];
  if (temperedBoost || (isHighTierBoss && Math.random() < 0.5)) {
    const bonusId = HUNTING_MATERIAL_ORDER[(idx + 2) % HUNTING_MATERIAL_ORDER.length];
    entries.push({ materialId: bonusId, count: 1 });
  }
  if (temperedBoost && Math.random() < 0.65) {
    const epicPool: readonly HuntingMaterialId[] = ['eclipse_dragon_tail', 'starcore_carapace'];
    const epicId = epicPool[Math.floor(Math.random() * epicPool.length)];
    entries.push({ materialId: epicId, count: 1 });
  }
  return entries;
}
