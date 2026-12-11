import type {
  BackCosmeticItem,
  FurColorCosmeticItem,
  HeadgearCosmeticItem,
  TrailStyleCosmeticItem,
} from './cosmeticCatalog';

/**
 * 第五套主題套裝：【蝕日・古神祭司】（含全 4 件外觀與專屬風格共鳴）
 */
export const ECLIPSE_HIEROPHANT_HEADGEAR_ITEMS: readonly HeadgearCosmeticItem[] = [
  {
    id: 'obsidian_eclipsesun_crown',
    category: 'headgear',
    name: '黑曜蝕日冠',
    subtitle: 'Obsidian Eclipse-Sun Crown',
    summary: '黑曜祭鐵冠冕鑲嵌雙環蝕日星輪與金焰日芒寶石，散發古神祭司的日蝕威儀',
    price: 250,
    rarity: 'legendary',
    accentHex: '#fbbf24',
    swatchHex: '#b45309',
    themeSet: '【蝕日・古神祭司】',
    template: 'obsidian_eclipsesun_crown',
    primaryColor: 0x1c171c,
    secondaryColor: 0xd97706,
    glowColor: 0xfbbf24,
  },
];

export const ECLIPSE_HIEROPHANT_BACK_ITEMS: readonly BackCosmeticItem[] = [
  {
    id: 'eclipsesun_golden_wheel',
    category: 'back',
    name: '日蝕金輪背飾',
    subtitle: 'Eclipse-Sun Golden Wheel',
    summary: '雙重逆旋黑曜蝕輪環繞灼熱日炎金輪與八芒日蝕聖楔，共鳴下大幅加速奧義充能與跳砍爆發',
    price: 490,
    rarity: 'legendary',
    accentHex: '#fbbf24',
    swatchHex: '#f59e0b',
    themeSet: '【蝕日・古神祭司】',
    template: 'eclipsesun_golden_wheel',
    primaryColor: 0x1a151b,
    secondaryColor: 0xf59e0b,
    glowColor: 0xfde047,
    replacesBaseCape: true,
  },
];

export const ECLIPSE_HIEROPHANT_FUR_ITEMS: readonly FurColorCosmeticItem[] = [
  {
    id: 'goldthread_priest_robe',
    category: 'furColor',
    name: '金絲暗紋祭司袍',
    subtitle: 'Goldthread Hierophant Robe',
    summary: '象牙月白絨毛搭黑曜暗紋祭司袍與赤金聖紋飾邊，閃耀古神日蝕祭壇的熾金餘暉',
    price: 340,
    rarity: 'legendary',
    accentHex: '#fbbf24',
    swatchHex: '#78350f',
    themeSet: '【蝕日・古神祭司】',
    furColor: 0xfaf3e3,
    innerEarColor: 0xfbbf24,
    sheenColor: 0xfde68a,
    rimRgb: [0.98, 0.74, 0.22],
    armorColor: 0x1c191f,
    trimColor: 0xf59e0b,
    cloakColor: 0x3b1d14,
    blushColor: 0xfbbf24,
    noseColor: 0xd97706,
  },
];

export const ECLIPSE_HIEROPHANT_TRAIL_ITEMS: readonly TrailStyleCosmeticItem[] = [
  {
    id: 'eclipsesun_goldflame_trail',
    category: 'trailStyle',
    name: '日蝕金焰刀光',
    subtitle: 'Eclipse-Sun Goldflame Slash',
    summary: '熾烈日炎琥珀金外弧包裹耀白太陽內核，配合奧義與跳砍點燃蝕日灼印爆發',
    price: 230,
    rarity: 'legendary',
    accentHex: '#fbbf24',
    swatchHex: '#f59e0b',
    themeSet: '【蝕日・古神祭司】',
    primaryColor: 0xf59e0b,
    coreColor: 0xfef9c3,
    glideColor: 0xfbbf24,
    accentColor: 0xea580c,
  },
];

/**
 * 額外三件單品混搭服裝（初代旅人披風、暗影刺客斗篷、星核重裝戰甲）
 */
export const STANDALONE_MIX_BACK_ITEMS: readonly BackCosmeticItem[] = [
  {
    id: 'initial_traveler_cloak',
    category: 'back',
    name: '初代旅人披風',
    subtitle: 'First Traveler Cloak',
    summary: '剪裁俐落的深靛月銀旅人披風搭金屬領扣，陪伴絨毛騎士踏上初次月蝕巡禮',
    price: 45,
    rarity: 'common',
    accentHex: '#7dd3fc',
    swatchHex: '#334155',
    template: 'traveler_cloak',
    primaryColor: 0x2a3346,
    secondaryColor: 0x94a3b8,
    glowColor: 0x7dd3fc,
    replacesBaseCape: true,
  },
  {
    id: 'shadow_assassin_cloak',
    category: 'back',
    name: '暗影刺客斗篷',
    subtitle: 'Shadow Assassin Cloak',
    summary: '雙層裂尾暗影斗篷與銀紫暗刃扣飾，在高速衝刺與繞背突襲時無聲飄蕩',
    price: 130,
    rarity: 'rare',
    accentHex: '#c084fc',
    swatchHex: '#1f1635',
    template: 'assassin_cloak',
    primaryColor: 0x161322,
    secondaryColor: 0x4c1d95,
    glowColor: 0xc084fc,
    replacesBaseCape: true,
  },
];

export const STANDALONE_MIX_FUR_ITEMS: readonly FurColorCosmeticItem[] = [
  {
    id: 'starcore_heavy_armor',
    category: 'furColor',
    name: '星核重裝戰甲',
    subtitle: 'Starcore Heavy Plate',
    summary: '僅於營火鍛造工坊以「星核甲殼＋碎裂晶核」打造的重裝戰甲，蒼藍星核胸甲搭玄鐵護鎧',
    price: 300,
    rarity: 'epic',
    accentHex: '#38bdf8',
    swatchHex: '#1e3a5f',
    craftOnly: true,
    furColor: 0xe2e8f0,
    innerEarColor: 0x38bdf8,
    sheenColor: 0x7dd3fc,
    rimRgb: [0.22, 0.74, 0.98],
    armorColor: 0x1e293b,
    trimColor: 0x38bdf8,
    cloakColor: 0x0f172a,
    blushColor: 0x7dd3fc,
    noseColor: 0x0284c7,
  },
];
