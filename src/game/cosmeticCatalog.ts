import {
  THEME_SET_BACK_ITEMS,
  THEME_SET_FUR_ITEMS,
  THEME_SET_HEADGEAR_ITEMS,
  THEME_SET_TRAIL_ITEMS,
} from './themeSetCosmetics';
import {
  ECLIPSE_HIEROPHANT_BACK_ITEMS,
  ECLIPSE_HIEROPHANT_FUR_ITEMS,
  ECLIPSE_HIEROPHANT_HEADGEAR_ITEMS,
  ECLIPSE_HIEROPHANT_TRAIL_ITEMS,
  STANDALONE_MIX_BACK_ITEMS,
  STANDALONE_MIX_FUR_ITEMS,
} from './eclipseSunCosmetics';

/**
 * 《月蝕之刃：絨毛騎士》豪華版多部位外觀搭配商城 — 純資料設定表與型別定義
 * 涵蓋 4 大部位分類（頭飾 / 背飾披風羽翼 / 毛色塗裝 / 刀光殘影），含四大主題系列套裝與立體羽翼光翼，
 * 支援與現有造型、披風、武器自由混搭，並提供分層定價梯度（0 💎 預設至高階傳說稀有款）。
 */

export type CosmeticCategory = 'headgear' | 'back' | 'furColor' | 'trailStyle';

export type CosmeticRarity = 'common' | 'rare' | 'epic' | 'legendary';

export type HeadgearCosmeticId =
  | 'fluffy_bunny_band'
  | 'crimson_samurai_band'
  | 'shadow_ninja_plate'
  | 'mini_moon_horns'
  | 'cyber_shadow_goggles'
  | 'oni_twin_horns'
  | 'golden_laurel_wreath'
  | 'starlight_halo_ring'
  | 'eclipse_mini_crown'
  | 'bloodmoon_crescent_crown'
  | 'astral_holo_visor'
  | 'kitsune_thunder_crest'
  | 'abyssal_ghostfire_horns'
  | 'extermination_dragon_horns'
  | 'astral_crown_halo'
  | 'netherfire_reaper_hood'
  | 'holo_moonrabbit_visor'
  | 'obsidian_eclipsesun_crown';

export type BackCosmeticId =
  | 'starlight_ribbon_scarf'
  | 'tattered_night_cloak'
  | 'samurai_war_banner'
  | 'dual_katana_scabbards'
  | 'crimson_eclipse_cape'
  | 'platinum_royal_cape'
  | 'obsidian_dark_wings'
  | 'seraph_holy_wings'
  | 'eclipse_back_halo'
  | 'bloodmoon_dharma_wheel'
  | 'astral_thruster_wings'
  | 'nine_tail_thunder_tails'
  | 'abyssal_tattered_shroud'
  | 'celestial_seraph_wings'
  | 'starlight_radiant_wings'
  | 'dawnbreaker_wings'
  | 'bloodmoon_eclipse_wings'
  | 'thunder_arc_wings'
  | 'abyssal_nether_wings'
  | 'dragonbone_eclipse_six_wings'
  | 'seraph_halo_wings'
  | 'floating_blackmoon_wheel'
  | 'geometric_photon_wings'
  | 'eclipsesun_golden_wheel'
  | 'initial_traveler_cloak'
  | 'shadow_assassin_cloak';

export type FurColorCosmeticId =
  | 'snow_knight_fur'
  | 'aurora_mint_fur'
  | 'sakura_blizzard_fur'
  | 'amber_gold_fur'
  | 'royal_cobalt_fur'
  | 'obsidian_shadow_fur'
  | 'bloodmoon_crimson_fur'
  | 'abyss_violet_fur'
  | 'platinum_radiance_fur'
  | 'hierophant_crimson_fur'
  | 'titanium_starblue_fur'
  | 'thunder_white_gold_fur'
  | 'abyss_mist_violet_fur'
  | 'crimson_dragonscale_haori'
  | 'platinum_starweave_cloak'
  | 'dark_violet_crow_attire'
  | 'luminous_tech_robe'
  | 'goldthread_priest_robe'
  | 'starcore_heavy_armor';

export type TrailStyleCosmeticId =
  | 'default_moon_silver'
  | 'emerald_gale_trail'
  | 'sakura_petal_trail'
  | 'aurora_azure_trail'
  | 'blazing_scarlet_trail'
  | 'crimson_eclipse_trail'
  | 'violet_thunder_trail'
  | 'starlight_gold_trail'
  | 'prism_nebula_trail'
  | 'bloodmoon_crack_trail'
  | 'cyber_plasma_trail'
  | 'violet_lightning_trail'
  | 'abyssal_cyan_flame_trail'
  | 'crimson_dragon_thunder_trail'
  | 'holy_white_starlight_trail'
  | 'nether_abyssal_flame_trail'
  | 'neon_plasma_moon_trail'
  | 'eclipsesun_goldflame_trail';

export type AnyCosmeticId =
  | HeadgearCosmeticId
  | BackCosmeticId
  | FurColorCosmeticId
  | TrailStyleCosmeticId;

export interface EquippedCosmetics {
  headgear: HeadgearCosmeticId | null;
  back: BackCosmeticId | null;
  furColor: FurColorCosmeticId | null;
  trailStyle: TrailStyleCosmeticId | null;
}

export type HeadgearTemplateKind =
  | 'bunny_band'
  | 'samurai_band'
  | 'ninja_plate'
  | 'moon_horns'
  | 'cyber_goggles'
  | 'oni_horns'
  | 'laurel_wreath'
  | 'starlight_halo'
  | 'eclipse_crown'
  | 'bloodmoon_crown'
  | 'holo_visor'
  | 'kitsune_crest'
  | 'ghostfire_crown'
  | 'oni_dragon_horns'
  | 'astral_crown_halo'
  | 'reaper_ghost_hood'
  | 'cyber_visor_ears'
  | 'obsidian_eclipsesun_crown';

export type BackTemplateKind =
  | 'ribbon_scarf'
  | 'tattered_cloak'
  | 'war_banner'
  | 'dual_katanas'
  | 'long_cape'
  | 'royal_cape'
  | 'dark_wings'
  | 'holy_wings'
  | 'eclipse_wheel'
  | 'bloodmoon_wheel'
  | 'mecha_wings'
  | 'nine_tails'
  | 'phantom_cloak'
  | 'seraph_six_wings'
  | 'starlight_wings'
  | 'dawn_wings'
  | 'bloodmoon_wings'
  | 'thunder_wings'
  | 'nether_wings'
  | 'dragonbone_six_wings'
  | 'seraph_halo_wings'
  | 'abyssal_moon_disc'
  | 'cyber_energy_wings'
  | 'eclipsesun_golden_wheel'
  | 'traveler_cloak'
  | 'assassin_cloak';

export interface CosmeticBaseMeta {
  id: AnyCosmeticId;
  category: CosmeticCategory;
  name: string;
  subtitle: string;
  summary: string;
  price: number;
  rarity: CosmeticRarity;
  accentHex: string;
  swatchHex: string;
  /** 所屬主題套裝名稱（若為主題套裝單品則顯示標籤與篩選） */
  themeSet?: string;
  /** 僅限營火鍛造工坊以巨獸素材打造（商城不可直接用碎片購買） */
  craftOnly?: boolean;
}

export interface HeadgearCosmeticItem extends CosmeticBaseMeta {
  id: HeadgearCosmeticId;
  category: 'headgear';
  template: HeadgearTemplateKind;
  primaryColor: number;
  secondaryColor: number;
  glowColor: number;
}

export interface BackCosmeticItem extends CosmeticBaseMeta {
  id: BackCosmeticId;
  category: 'back';
  template: BackTemplateKind;
  primaryColor: number;
  secondaryColor: number;
  glowColor: number;
  /** 是否隱藏基礎短披風或天使光翼以避免重疊穿模 */
  replacesBaseCape: boolean;
}

export interface FurColorCosmeticItem extends CosmeticBaseMeta {
  id: FurColorCosmeticId;
  category: 'furColor';
  furColor: number;
  innerEarColor: number;
  sheenColor: number;
  rimRgb: readonly [number, number, number];
  armorColor: number;
  trimColor: number;
  cloakColor?: number;
  blushColor: number;
  noseColor: number;
}

export interface TrailStyleCosmeticItem extends CosmeticBaseMeta {
  id: TrailStyleCosmeticId;
  category: 'trailStyle';
  /** 刀光外弧與技能主色 */
  primaryColor: number;
  /** 刀光內核高光色 */
  coreColor: number;
  /** 滑翔、衝刺與殘影尾跡主色 */
  glideColor: number;
  /** 次要閃光點綴色 */
  accentColor: number;
  /** 是否為幻彩動態變色（幻彩星雲專用） */
  iridescent?: boolean;
}

export type AnyCosmeticItem =
  | HeadgearCosmeticItem
  | BackCosmeticItem
  | FurColorCosmeticItem
  | TrailStyleCosmeticItem;

export const COSMETIC_CATEGORY_ORDER: readonly CosmeticCategory[] = [
  'headgear',
  'back',
  'furColor',
  'trailStyle',
];

export const COSMETIC_CATEGORY_LABELS: Record<
  CosmeticCategory,
  { short: string; title: string; emptyHint: string }
> = {
  headgear: {
    short: '👑 頭飾',
    title: '頭飾精選',
    emptyHint: '跟隨騎士造型預設頭盔／面具',
  },
  back: {
    short: '🪽 背飾',
    title: '背飾與披風',
    emptyHint: '跟隨造型原生披風與翼飾',
  },
  furColor: {
    short: '🎨 毛色',
    title: '毛色／戰甲塗裝',
    emptyHint: '跟隨騎士造型原生毛色與戰甲',
  },
  trailStyle: {
    short: '✨ 刀光',
    title: '刀光殘影風格',
    emptyHint: '依各武器與披風預設色綻放',
  },
};

export const COSMETIC_RARITY_LABELS: Record<
  CosmeticRarity,
  { label: string; badgeClass: string }
> = {
  common: {
    label: '平價',
    badgeClass: 'border-slate-500/50 bg-slate-800/80 text-slate-200',
  },
  rare: {
    label: '精良',
    badgeClass: 'border-sky-400/55 bg-sky-500/20 text-sky-200',
  },
  epic: {
    label: '稀有',
    badgeClass: 'border-violet-400/60 bg-violet-500/20 text-violet-200',
  },
  legendary: {
    label: '傳說',
    badgeClass: 'border-amber-300/70 bg-amber-500/25 text-amber-200',
  },
};

export const HEADGEAR_CATALOG: readonly HeadgearCosmeticItem[] = [
  {
    id: 'fluffy_bunny_band',
    category: 'headgear',
    name: '絨毛雙耳頭箍',
    subtitle: 'Fluffy Ear Headband',
    summary: '軟萌粉白絲絨雙耳蝴蝶頭箍，輕鬆百搭所有造型',
    price: 20,
    rarity: 'common',
    accentHex: '#f9a8d4',
    swatchHex: '#f472b6',
    template: 'bunny_band',
    primaryColor: 0xfef2f2,
    secondaryColor: 0xf472b6,
    glowColor: 0xfbcfe8,
  },
  {
    id: 'crimson_samurai_band',
    category: 'headgear',
    name: '緋紅武士額帶',
    subtitle: 'Crimson Samurai Hachimaki',
    summary: '戰場緋紅緞帶束額配金紋月印，俐落武人風範',
    price: 35,
    rarity: 'common',
    accentHex: '#fb7185',
    swatchHex: '#e11d48',
    template: 'samurai_band',
    primaryColor: 0xbe123c,
    secondaryColor: 0xfacc15,
    glowColor: 0xfda4af,
  },
  {
    id: 'shadow_ninja_plate',
    category: 'headgear',
    name: '暗影忍者護額',
    subtitle: 'Shadow Shinobi Forehead Plate',
    summary: '黑曜護鐵片刻有彎月紋章，搭配深靛後垂布帶',
    price: 50,
    rarity: 'rare',
    accentHex: '#94a3b8',
    swatchHex: '#334155',
    template: 'ninja_plate',
    primaryColor: 0x1e293b,
    secondaryColor: 0x94a3b8,
    glowColor: 0x38bdf8,
  },
  {
    id: 'mini_moon_horns',
    category: 'headgear',
    name: '迷你月魔角',
    subtitle: 'Mini Moon Demon Horns',
    summary: '紫晶漸層微彎雙小角，帶出俏皮暗夜小惡魔氣息',
    price: 65,
    rarity: 'rare',
    accentHex: '#c084fc',
    swatchHex: '#9333ea',
    template: 'moon_horns',
    primaryColor: 0x3b0764,
    secondaryColor: 0xd4af37,
    glowColor: 0xc084fc,
  },
  {
    id: 'cyber_shadow_goggles',
    category: 'headgear',
    name: '暗影機械護目鏡',
    subtitle: 'Obsidian Tactical Visor',
    summary: '架於額前的蒼藍雙鏡片戰術護目鏡，夜間偵查必備',
    price: 90,
    rarity: 'epic',
    accentHex: '#38bdf8',
    swatchHex: '#0284c7',
    template: 'cyber_goggles',
    primaryColor: 0x1f2937,
    secondaryColor: 0x64748b,
    glowColor: 0x38bdf8,
  },
  {
    id: 'oni_twin_horns',
    category: 'headgear',
    name: '鬼面雙角',
    subtitle: 'Crimson Oni Horns',
    summary: '雄渾緋紅鬼角配嵌金額飾，氣勢震懾全場黑蝕怪',
    price: 115,
    rarity: 'epic',
    accentHex: '#f87171',
    swatchHex: '#dc2626',
    template: 'oni_horns',
    primaryColor: 0x991b1b,
    secondaryColor: 0xfacc15,
    glowColor: 0xef4444,
  },
  {
    id: 'golden_laurel_wreath',
    category: 'headgear',
    name: '黃金月桂冠',
    subtitle: 'Golden Laurel Crown',
    summary: '純金鍛葉交織而成的榮耀月桂冠，映襯聖騎士榮光',
    price: 140,
    rarity: 'epic',
    accentHex: '#fde047',
    swatchHex: '#eab308',
    template: 'laurel_wreath',
    primaryColor: 0xeab308,
    secondaryColor: 0xfef08a,
    glowColor: 0xfde047,
  },
  {
    id: 'starlight_halo_ring',
    category: 'headgear',
    name: '星辰光環',
    subtitle: 'Astral Starlight Halo',
    summary: '懸浮頭頂緩緩旋轉的雙層星辰光環與四枚星菱微光',
    price: 165,
    rarity: 'legendary',
    accentHex: '#7dd3fc',
    swatchHex: '#38bdf8',
    template: 'starlight_halo',
    primaryColor: 0xe0f2fe,
    secondaryColor: 0xfde047,
    glowColor: 0x38bdf8,
  },
  {
    id: 'eclipse_mini_crown',
    category: 'headgear',
    name: '月蝕小王冠',
    subtitle: 'Eclipse Sovereign Tiara',
    summary: '白金尖頂小王冠鑲嵌月蝕寶石，王者威儀與可愛並存',
    price: 195,
    rarity: 'legendary',
    accentHex: '#f3d999',
    swatchHex: '#f59e0b',
    template: 'eclipse_crown',
    primaryColor: 0xfbbf24,
    secondaryColor: 0xe2e8f0,
    glowColor: 0xf43f5e,
  },
  {
    id: 'bloodmoon_crescent_crown',
    category: 'headgear',
    name: '彎月神冠',
    subtitle: 'Bloodmoon Hierophant Crown',
    summary: '血月神官專屬赤金神冠，懸浮血蝕彎月映照赤晶神徽',
    price: 135,
    rarity: 'epic',
    accentHex: '#f87171',
    swatchHex: '#b91c1c',
    themeSet: '血月神官',
    template: 'bloodmoon_crown',
    primaryColor: 0x7f1d1d,
    secondaryColor: 0xfbbf24,
    glowColor: 0xef4444,
  },
  {
    id: 'astral_holo_visor',
    category: 'headgear',
    name: '全息護目面甲',
    subtitle: 'Astral Mecha Holo-Visor',
    summary: '星界機甲鈦銀額箍搭流線全息青藍光幕護目鏡與雙翼天線',
    price: 150,
    rarity: 'epic',
    accentHex: '#38bdf8',
    swatchHex: '#0ea5e9',
    themeSet: '星界機甲',
    template: 'holo_visor',
    primaryColor: 0xcbd5e1,
    secondaryColor: 0x334155,
    glowColor: 0x22d3ee,
  },
  {
    id: 'kitsune_thunder_crest',
    category: 'headgear',
    name: '靈狐額飾',
    subtitle: 'Thunder Kitsune Brow Crest',
    summary: '雷鳴妖狐鎏金狐面額飾配閃耀紫電靈紋與御神勾玉',
    price: 160,
    rarity: 'epic',
    accentHex: '#c084fc',
    swatchHex: '#9333ea',
    themeSet: '雷鳴妖狐',
    template: 'kitsune_crest',
    primaryColor: 0xf8fafc,
    secondaryColor: 0xfacc15,
    glowColor: 0xa855f7,
  },
  {
    id: 'abyssal_ghostfire_horns',
    category: 'headgear',
    name: '幽火角冠',
    subtitle: 'Abyssal Ghostfire Crown',
    summary: '深淵幽靈冥鐵枯角冠，角尖燃起漂浮不滅的幽冥青魂火',
    price: 95,
    rarity: 'rare',
    accentHex: '#2dd4bf',
    swatchHex: '#0f766e',
    themeSet: '深淵幽靈',
    template: 'ghostfire_crown',
    primaryColor: 0x1e1b2e,
    secondaryColor: 0x64748b,
    glowColor: 0x2dd4bf,
  },
  ...THEME_SET_HEADGEAR_ITEMS,
  ...ECLIPSE_HIEROPHANT_HEADGEAR_ITEMS,
];

export const BACK_CATALOG: readonly BackCosmeticItem[] = [
  {
    id: 'starlight_ribbon_scarf',
    category: 'back',
    name: '星辰流光圍巾',
    subtitle: 'Starlight Flowing Scarf',
    summary: '繞頸雙垂天藍星塵絲巾，跑動跳躍時於身後輕盈飄揚',
    price: 25,
    rarity: 'common',
    accentHex: '#7dd3fc',
    swatchHex: '#0ea5e9',
    template: 'ribbon_scarf',
    primaryColor: 0x1e3a8a,
    secondaryColor: 0x7dd3fc,
    glowColor: 0x38bdf8,
    replacesBaseCape: false,
  },
  {
    id: 'tattered_night_cloak',
    category: 'back',
    name: '暗夜破敗斗篷',
    subtitle: 'Tattered Shadow Mantle',
    summary: '歷戰鋸齒下擺的炭黑流浪斗篷，散發深淵旅者氣息',
    price: 40,
    rarity: 'common',
    accentHex: '#94a3b8',
    swatchHex: '#1f2937',
    template: 'tattered_cloak',
    primaryColor: 0x18181b,
    secondaryColor: 0x52525b,
    glowColor: 0xa855f7,
    replacesBaseCape: true,
  },
  {
    id: 'samurai_war_banner',
    category: 'back',
    name: '日系武士戰旗',
    subtitle: 'Samurai Sashimono Banner',
    summary: '背負式赤金月紋指物戰旗，隨風獵獵作響盡顯將星氣魄',
    price: 65,
    rarity: 'rare',
    accentHex: '#fb7185',
    swatchHex: '#b91c1c',
    template: 'war_banner',
    primaryColor: 0x991b1b,
    secondaryColor: 0xfacc15,
    glowColor: 0xf43f5e,
    replacesBaseCape: true,
  },
  {
    id: 'dual_katana_scabbards',
    category: 'back',
    name: '雙太刀背鞘',
    subtitle: 'Crossed Twin Katana Saya',
    summary: '漆黑金鐔雙太刀交叉負於背脊，劍聖級別的極致浪漫',
    price: 85,
    rarity: 'rare',
    accentHex: '#f59e0b',
    swatchHex: '#334155',
    template: 'dual_katanas',
    primaryColor: 0x0f172a,
    secondaryColor: 0xd4af37,
    glowColor: 0xf43f5e,
    replacesBaseCape: true,
  },
  {
    id: 'crimson_eclipse_cape',
    category: 'back',
    name: '緋紅月蝕長披風',
    subtitle: 'Crimson Eclipse Cape',
    summary: '高領金釦絨面猩紅長披風，背面綴有金月紋章',
    price: 110,
    rarity: 'epic',
    accentHex: '#f43f5e',
    swatchHex: '#9f1239',
    template: 'long_cape',
    primaryColor: 0x7f1d1d,
    secondaryColor: 0xfbbf24,
    glowColor: 0xf43f5e,
    replacesBaseCape: true,
  },
  {
    id: 'platinum_royal_cape',
    category: 'back',
    name: '白金皇家披風',
    subtitle: 'Platinum Royal Cloak',
    summary: '象牙白絲絨配黃金流蘇肩飾，王室禁衛騎士禮裝披風',
    price: 130,
    rarity: 'epic',
    accentHex: '#fde68a',
    swatchHex: '#e2e8f0',
    template: 'royal_cape',
    primaryColor: 0xf1f5f9,
    secondaryColor: 0xd4af37,
    glowColor: 0x38bdf8,
    replacesBaseCape: true,
  },
  {
    id: 'obsidian_dark_wings',
    category: 'back',
    name: '暗黑羽翼',
    subtitle: 'Obsidian Fallen Wings',
    summary: '層疊黑曜蝠羽翼張開於背脊，羽尖流露幽紫暗炎微光',
    price: 160,
    rarity: 'epic',
    accentHex: '#c084fc',
    swatchHex: '#312e81',
    template: 'dark_wings',
    primaryColor: 0x18181b,
    secondaryColor: 0x4c1d95,
    glowColor: 0xa855f7,
    replacesBaseCape: true,
  },
  {
    id: 'seraph_holy_wings',
    category: 'back',
    name: '聖光羽翼',
    subtitle: 'Seraphic Radiant Wings',
    summary: '純白金骨六翼聖光羽毛，輕盈振翅散發璀璨天光',
    price: 185,
    rarity: 'legendary',
    accentHex: '#fef08a',
    swatchHex: '#f8fafc',
    template: 'holy_wings',
    primaryColor: 0xf8fafc,
    secondaryColor: 0xfacc15,
    glowColor: 0x7dd3fc,
    replacesBaseCape: true,
  },
  {
    id: 'eclipse_back_halo',
    category: 'back',
    name: '背負式月蝕光輪',
    subtitle: 'Eclipse Sovereign Dharma Wheel',
    summary: '懸浮於背後緩慢轉動的黃金月蝕輪盤與星辰符號',
    price: 210,
    rarity: 'legendary',
    accentHex: '#fbbf24',
    swatchHex: '#d97706',
    template: 'eclipse_wheel',
    primaryColor: 0xfbbf24,
    secondaryColor: 0x1e293b,
    glowColor: 0x38bdf8,
    replacesBaseCape: true,
  },
  {
    id: 'bloodmoon_dharma_wheel',
    category: 'back',
    name: '血月浮游法輪背飾',
    subtitle: 'Bloodmoon Floating Dharma Wheel',
    summary: '雙層逆旋的血蝕赤金法輪與六枚祭司星珠，威嚴壓迫感十足',
    price: 225,
    rarity: 'legendary',
    accentHex: '#ef4444',
    swatchHex: '#991b1b',
    themeSet: '血月神官',
    template: 'bloodmoon_wheel',
    primaryColor: 0x991b1b,
    secondaryColor: 0xfbbf24,
    glowColor: 0xf87171,
    replacesBaseCape: true,
  },
  {
    id: 'astral_thruster_wings',
    category: 'back',
    name: '光翼推進器背飾',
    subtitle: 'Astral Plasma Thruster Wings',
    summary: '鈦銀推進背包展開六片電漿全息能量光翼，高速機動姿態滿點',
    price: 240,
    rarity: 'legendary',
    accentHex: '#22d3ee',
    swatchHex: '#0284c7',
    themeSet: '星界機甲',
    template: 'mecha_wings',
    primaryColor: 0x94a3b8,
    secondaryColor: 0x1e293b,
    glowColor: 0x38bdf8,
    replacesBaseCape: true,
  },
  {
    id: 'nine_tail_thunder_tails',
    category: 'back',
    name: '九尾雷光狐尾背飾',
    subtitle: 'Nine-Tail Thunder Kitsune Tails',
    summary: '九道雷白金紋狐尾於身後扇形搖曳，尾尖躍動璀璨紫電弧光',
    price: 260,
    rarity: 'legendary',
    accentHex: '#d8b4fe',
    swatchHex: '#7e22ce',
    themeSet: '雷鳴妖狐',
    template: 'nine_tails',
    primaryColor: 0xf8fafc,
    secondaryColor: 0xfacc15,
    glowColor: 0xa855f7,
    replacesBaseCape: true,
  },
  {
    id: 'abyssal_tattered_shroud',
    category: 'back',
    name: '幽冥殘破披風',
    subtitle: 'Abyssal Phantom Tattered Shroud',
    summary: '霧紫鋸齒殘破冥衣伴隨兩縷懸浮幽冥青焰鬼火，隱現深淵鬼影',
    price: 165,
    rarity: 'epic',
    accentHex: '#5eead4',
    swatchHex: '#3b0764',
    themeSet: '深淵幽靈',
    template: 'phantom_cloak',
    primaryColor: 0x2e1065,
    secondaryColor: 0x475569,
    glowColor: 0x14b8a6,
    replacesBaseCape: true,
  },
  {
    id: 'starlight_radiant_wings',
    category: 'back',
    name: '星輝光翼',
    subtitle: 'Starlight Prism Wings',
    summary: '半透明蒼藍晶輝能量翼刃配銀月背樞，揮翼時流轉璀璨星芒',
    price: 175,
    rarity: 'epic',
    accentHex: '#7dd3fc',
    swatchHex: '#0ea5e9',
    template: 'starlight_wings',
    primaryColor: 0xe2e8f0,
    secondaryColor: 0x64748b,
    glowColor: 0x38bdf8,
    replacesBaseCape: true,
  },
  {
    id: 'dawnbreaker_wings',
    category: 'back',
    name: '破曉黎明翼',
    subtitle: 'Dawnbreaker Solar Wings',
    summary: '白金與玫瑰金交織的晨曦五重羽翼，如破曉第一道日光展翅',
    price: 190,
    rarity: 'epic',
    accentHex: '#fdba74',
    swatchHex: '#f59e0b',
    template: 'dawn_wings',
    primaryColor: 0xfef3c7,
    secondaryColor: 0xfb7185,
    glowColor: 0xf59e0b,
    replacesBaseCape: true,
  },
  {
    id: 'celestial_seraph_wings',
    category: 'back',
    name: '熾天使羽翼',
    subtitle: 'Archangel Six-Wing Radiance',
    summary: '上中下三對六翼熾天聖羽搭配背後神聖光環，莊嚴華麗的傳說羽翼',
    price: 235,
    rarity: 'legendary',
    accentHex: '#fde047',
    swatchHex: '#fef08a',
    template: 'seraph_six_wings',
    primaryColor: 0xf8fafc,
    secondaryColor: 0xfbbf24,
    glowColor: 0xfb923c,
    replacesBaseCape: true,
  },
  {
    id: 'bloodmoon_eclipse_wings',
    category: 'back',
    name: '血月蝕翼',
    subtitle: 'Bloodmoon Eclipse Wings',
    summary: '血月神官專屬赤金骨樞血羽翼，背心懸浮赤蝕彎月印記',
    price: 250,
    rarity: 'legendary',
    accentHex: '#f87171',
    swatchHex: '#991b1b',
    themeSet: '血月神官',
    template: 'bloodmoon_wings',
    primaryColor: 0x7f1d1d,
    secondaryColor: 0xfbbf24,
    glowColor: 0xef4444,
    replacesBaseCape: true,
  },
  {
    id: 'thunder_arc_wings',
    category: 'back',
    name: '雷鳴電弧翼',
    subtitle: 'Thunder Arc Kitsune Wings',
    summary: '雷鳴妖狐雷鼓導引柱綻放雙側紫電雷金弧翼，疾雷氣勢震撼全場',
    price: 255,
    rarity: 'legendary',
    accentHex: '#c084fc',
    swatchHex: '#7e22ce',
    themeSet: '雷鳴妖狐',
    template: 'thunder_wings',
    primaryColor: 0x312e81,
    secondaryColor: 0xfacc15,
    glowColor: 0xa855f7,
    replacesBaseCape: true,
  },
  {
    id: 'abyssal_nether_wings',
    category: 'back',
    name: '深淵幽冥翼',
    subtitle: 'Abyssal Nether Phantom Wings',
    summary: '深淵幽靈冥鐵骨翼展開半透幽冥青焰翼膜，伴隨雙枚鬼火靈珠漂浮',
    price: 205,
    rarity: 'epic',
    accentHex: '#2dd4bf',
    swatchHex: '#134e4a',
    themeSet: '深淵幽靈',
    template: 'nether_wings',
    primaryColor: 0x1e1b2e,
    secondaryColor: 0x475569,
    glowColor: 0x2dd4bf,
    replacesBaseCape: true,
  },
  ...THEME_SET_BACK_ITEMS,
  ...ECLIPSE_HIEROPHANT_BACK_ITEMS,
  ...STANDALONE_MIX_BACK_ITEMS,
];

export const FUR_COLOR_CATALOG: readonly FurColorCosmeticItem[] = [
  {
    id: 'snow_knight_fur',
    category: 'furColor',
    name: '雪白騎士',
    subtitle: 'Snow Knight Classic',
    summary: '經典柔雪象牙白絨毛與月銀輕甲（預設塗裝）',
    price: 0,
    rarity: 'common',
    accentHex: '#e2e8f0',
    swatchHex: '#eef2f7',
    furColor: 0xe8eaf0,
    innerEarColor: 0xf4aec2,
    sheenColor: 0xcffafe,
    rimRgb: [0.56, 0.86, 1.0],
    armorColor: 0x64748b,
    trimColor: 0xcf9e3e,
    blushColor: 0xf89fb7,
    noseColor: 0xf472b6,
  },
  {
    id: 'aurora_mint_fur',
    category: 'furColor',
    name: '極光薄荷',
    subtitle: 'Aurora Mint Frost',
    summary: '清澈薄荷霜毛搭翠藍精鋼甲，如北境極光般靈動',
    price: 25,
    rarity: 'common',
    accentHex: '#5eead4',
    swatchHex: '#99f6e4',
    furColor: 0xcffafe,
    innerEarColor: 0x5eead4,
    sheenColor: 0x99f6e4,
    rimRgb: [0.32, 0.94, 0.84],
    armorColor: 0x2dd4bf,
    trimColor: 0xe2e8f0,
    blushColor: 0x67e8f9,
    noseColor: 0x2dd4bf,
  },
  {
    id: 'sakura_blizzard_fur',
    category: 'furColor',
    name: '櫻吹雪粉白',
    subtitle: 'Sakura Blizzard Pink',
    summary: '柔霧初櫻粉白絨毛與玫瑰金甲邊，甜美與英氣兼備',
    price: 35,
    rarity: 'common',
    accentHex: '#f9a8d4',
    swatchHex: '#fbcfe8',
    furColor: 0xfce7f3,
    innerEarColor: 0xf472b6,
    sheenColor: 0xfbcfe8,
    rimRgb: [1.0, 0.65, 0.82],
    armorColor: 0xdbeafe,
    trimColor: 0xf472b6,
    blushColor: 0xfb7185,
    noseColor: 0xec4899,
  },
  {
    id: 'amber_gold_fur',
    category: 'furColor',
    name: '琥珀金棕',
    subtitle: 'Amber Honey Bronze',
    summary: '暖烘焦糖琥珀毛色配古銅甲飾，宛若秋林守望騎士',
    price: 55,
    rarity: 'rare',
    accentHex: '#fbbf24',
    swatchHex: '#d97706',
    furColor: 0xe7c28e,
    innerEarColor: 0xfca5a5,
    sheenColor: 0xfde68a,
    rimRgb: [0.98, 0.78, 0.36],
    armorColor: 0x78350f,
    trimColor: 0xfbbf24,
    blushColor: 0xfb923c,
    noseColor: 0xb45309,
  },
  {
    id: 'royal_cobalt_fur',
    category: 'furColor',
    name: '皇家深藍',
    subtitle: 'Royal Cobalt Vanguard',
    summary: '蒼穹深藍絨毛配秘銀亮甲，高貴冷冽的近衛軍團配色',
    price: 75,
    rarity: 'rare',
    accentHex: '#60a5fa',
    swatchHex: '#2563eb',
    furColor: 0x3b82f6,
    innerEarColor: 0x93c5fd,
    sheenColor: 0x93c5fd,
    rimRgb: [0.42, 0.72, 1.0],
    armorColor: 0x1e3a8a,
    trimColor: 0xfacc15,
    blushColor: 0x60a5fa,
    noseColor: 0x1d4ed8,
  },
  {
    id: 'obsidian_shadow_fur',
    category: 'furColor',
    name: '黑曜暗影',
    subtitle: 'Obsidian Nightstalker',
    summary: '極致深炭黑曜絨毛配暗金甲冑，隱匿夜霧的刺客塗裝',
    price: 95,
    rarity: 'epic',
    accentHex: '#a78bfa',
    swatchHex: '#1e1b2e',
    furColor: 0x1f222c,
    innerEarColor: 0x6d28d9,
    sheenColor: 0x7c3aed,
    rimRgb: [0.65, 0.38, 0.96],
    armorColor: 0x27272a,
    trimColor: 0xfacc15,
    blushColor: 0x881337,
    noseColor: 0xbe123c,
  },
  {
    id: 'bloodmoon_crimson_fur',
    category: 'furColor',
    name: '血月緋紅',
    subtitle: 'Bloodmoon Crimson',
    summary: '深緋赤月絨毛與鍛黑血甲，散發凌厲肅殺戰意',
    price: 120,
    rarity: 'epic',
    accentHex: '#f43f5e',
    swatchHex: '#be123c',
    furColor: 0x9f1239,
    innerEarColor: 0xfda4af,
    sheenColor: 0xf43f5e,
    rimRgb: [0.96, 0.25, 0.38],
    armorColor: 0x18181b,
    trimColor: 0xfda4af,
    blushColor: 0xfb7185,
    noseColor: 0xffe4e6,
  },
  {
    id: 'abyss_violet_fur',
    category: 'furColor',
    name: '深淵紫羅蘭',
    subtitle: 'Abyssal Violet Myst',
    summary: '迷離星雲紫羅蘭毛色搭配白銀秘法護甲，神祕魔導士風格',
    price: 140,
    rarity: 'epic',
    accentHex: '#c084fc',
    swatchHex: '#7e22ce',
    furColor: 0x6b21a8,
    innerEarColor: 0xe9d5ff,
    sheenColor: 0xd8b4fe,
    rimRgb: [0.8, 0.52, 1.0],
    armorColor: 0x312e81,
    trimColor: 0xe9d5ff,
    blushColor: 0xc084fc,
    noseColor: 0xf0abfc,
  },
  {
    id: 'platinum_radiance_fur',
    category: 'furColor',
    name: '白金聖光',
    subtitle: 'Platinum Seraph Gold',
    summary: '無瑕聖潔純白絨毛與璀璨白金甲冑，猶如聖堂降臨的傳說姿態',
    price: 165,
    rarity: 'legendary',
    accentHex: '#fde047',
    swatchHex: '#fef9c3',
    furColor: 0xf8fafc,
    innerEarColor: 0xfef08a,
    sheenColor: 0xfef9c3,
    rimRgb: [1.0, 0.92, 0.56],
    armorColor: 0xe2e8f0,
    trimColor: 0xfacc15,
    blushColor: 0xfde047,
    noseColor: 0xfbbf24,
  },
  {
    id: 'hierophant_crimson_fur',
    category: 'furColor',
    name: '赤蝕暗紅毛色',
    subtitle: 'Bloodmoon Hierophant Crimson',
    summary: '深邃赤蝕暗紅絨毛配黑金祭司戰甲，彰顯血月神官肅穆莊嚴',
    price: 145,
    rarity: 'epic',
    accentHex: '#ef4444',
    swatchHex: '#7f1d1d',
    themeSet: '血月神官',
    furColor: 0x6b1420,
    innerEarColor: 0xfca5a5,
    sheenColor: 0xf87171,
    rimRgb: [0.95, 0.28, 0.28],
    armorColor: 0x1c1917,
    trimColor: 0xfbbf24,
    blushColor: 0xf87171,
    noseColor: 0xfef08a,
  },
  {
    id: 'titanium_starblue_fur',
    category: 'furColor',
    name: '鈦銀星藍毛色',
    subtitle: 'Astral Titanium Star-Blue',
    summary: '精密鈦銀星藍塗裝絨毛搭冷鋼機甲與電光藍邊飾，星際戰甲質感',
    price: 155,
    rarity: 'epic',
    accentHex: '#38bdf8',
    swatchHex: '#64748b',
    themeSet: '星界機甲',
    furColor: 0xcbd5e1,
    innerEarColor: 0x38bdf8,
    sheenColor: 0x7dd3fc,
    rimRgb: [0.22, 0.78, 0.98],
    armorColor: 0x1e293b,
    trimColor: 0x38bdf8,
    blushColor: 0x7dd3fc,
    noseColor: 0x0ea5e9,
  },
  {
    id: 'thunder_white_gold_fur',
    category: 'furColor',
    name: '雷白金紋毛色',
    subtitle: 'Thunder Kitsune White-Gold',
    summary: '雷鳴潔白柔毛綴鎏金護甲紋路與紫電耳內暈光，妖狐神使之姿',
    price: 170,
    rarity: 'legendary',
    accentHex: '#facc15',
    swatchHex: '#fef3c7',
    themeSet: '雷鳴妖狐',
    furColor: 0xfafaf9,
    innerEarColor: 0xc084fc,
    sheenColor: 0xfef08a,
    rimRgb: [0.85, 0.58, 1.0],
    armorColor: 0x312e81,
    trimColor: 0xfacc15,
    blushColor: 0xe9d5ff,
    noseColor: 0xc084fc,
  },
  {
    id: 'abyss_mist_violet_fur',
    category: 'furColor',
    name: '冥夜霧紫毛色',
    subtitle: 'Abyssal Mist Violet',
    summary: '冥夜霧紫暗絨配幽冥青飾甲邊與冷灰護具，如幽影漫步深淵',
    price: 105,
    rarity: 'rare',
    accentHex: '#2dd4bf',
    swatchHex: '#4c1d95',
    themeSet: '深淵幽靈',
    furColor: 0x3b2667,
    innerEarColor: 0x2dd4bf,
    sheenColor: 0x5eead4,
    rimRgb: [0.18, 0.85, 0.75],
    armorColor: 0x0f172a,
    trimColor: 0x2dd4bf,
    blushColor: 0x5eead4,
    noseColor: 0x14b8a6,
  },
  ...THEME_SET_FUR_ITEMS,
  ...ECLIPSE_HIEROPHANT_FUR_ITEMS,
  ...STANDALONE_MIX_FUR_ITEMS,
];

export const TRAIL_STYLE_CATALOG: readonly TrailStyleCosmeticItem[] = [
  {
    id: 'default_moon_silver',
    category: 'trailStyle',
    name: '預設月銀',
    subtitle: 'Default Moon Silver',
    summary: '保留各把武器與造型披風的原版刀光與滑翔尾跡（預設）',
    price: 0,
    rarity: 'common',
    accentHex: '#bae6fd',
    swatchHex: '#7dd3fc',
    primaryColor: 0x38bdf8,
    coreColor: 0xe0f2fe,
    glideColor: 0x38bdf8,
    accentColor: 0x7dd3fc,
  },
  {
    id: 'emerald_gale_trail',
    category: 'trailStyle',
    name: '翡翠疾風',
    subtitle: 'Emerald Gale Slash',
    summary: '翠綠疾風弧光伴隨清新森嵐殘影，輕靈迅捷',
    price: 25,
    rarity: 'common',
    accentHex: '#34d399',
    swatchHex: '#10b981',
    primaryColor: 0x10b981,
    coreColor: 0xd1fae5,
    glideColor: 0x34d399,
    accentColor: 0x6ee7b7,
  },
  {
    id: 'sakura_petal_trail',
    category: 'trailStyle',
    name: '櫻花落英粉',
    subtitle: 'Sakura Petal Arc',
    summary: '柔粉花嵐刀芒與櫻雪殘影，每揮一刀皆如漫天落英',
    price: 40,
    rarity: 'common',
    accentHex: '#f472b6',
    swatchHex: '#ec4899',
    primaryColor: 0xf472b6,
    coreColor: 0xfce7f3,
    glideColor: 0xfb7185,
    accentColor: 0xfbcfe8,
  },
  {
    id: 'aurora_azure_trail',
    category: 'trailStyle',
    name: '極光蒼藍',
    subtitle: 'Aurora Borealis Cyan',
    summary: '冰晶極光蒼藍銳芒與冷白高光核心，極具穿透感',
    price: 60,
    rarity: 'rare',
    accentHex: '#22d3ee',
    swatchHex: '#06b6d4',
    primaryColor: 0x06b6d4,
    coreColor: 0xecfeff,
    glideColor: 0x22d3ee,
    accentColor: 0x67e8f9,
  },
  {
    id: 'blazing_scarlet_trail',
    category: 'trailStyle',
    name: '烈焰赤紅',
    subtitle: 'Blazing Inferno Flare',
    summary: '熾焰赤橘爆裂斬擊與金紅火星殘跡，狂暴火熱',
    price: 80,
    rarity: 'rare',
    accentHex: '#fb923c',
    swatchHex: '#ea580c',
    primaryColor: 0xf97316,
    coreColor: 0xffedd5,
    glideColor: 0xef4444,
    accentColor: 0xfacc15,
  },
  {
    id: 'crimson_eclipse_trail',
    category: 'trailStyle',
    name: '緋紅月蝕',
    subtitle: 'Crimson Eclipse Slash',
    summary: '濃烈血月深紅刀芒與玫瑰白核心，致命血色月斬',
    price: 100,
    rarity: 'epic',
    accentHex: '#f43f5e',
    swatchHex: '#e11d48',
    primaryColor: 0xe11d48,
    coreColor: 0xffe4e6,
    glideColor: 0xf43f5e,
    accentColor: 0xfda4af,
  },
  {
    id: 'violet_thunder_trail',
    category: 'trailStyle',
    name: '紫電幽冥',
    subtitle: 'Violet Thunder Arc',
    summary: '雷鳴幽紫電弧斬波與紫白閃電粒子，宛如瞬雷降世',
    price: 125,
    rarity: 'epic',
    accentHex: '#c084fc',
    swatchHex: '#9333ea',
    primaryColor: 0xa855f7,
    coreColor: 0xf3e8ff,
    glideColor: 0x9333ea,
    accentColor: 0xe879f9,
  },
  {
    id: 'starlight_gold_trail',
    category: 'trailStyle',
    name: '流金星辰',
    subtitle: 'Starlight Golden Radiance',
    summary: '皇室鎏金輝煌刀弧配白金星芒，無雙斬擊盡顯榮耀',
    price: 145,
    rarity: 'epic',
    accentHex: '#fde047',
    swatchHex: '#eab308',
    primaryColor: 0xfacc15,
    coreColor: 0xfefce8,
    glideColor: 0xfbbf24,
    accentColor: 0xfef08a,
  },
  {
    id: 'prism_nebula_trail',
    category: 'trailStyle',
    name: '幻彩星雲',
    subtitle: 'Prismatic Nebula Spectrum',
    summary: '隨時間漸變的極光虹彩星雲刀光，綻放青藍、粉紫與金輝幻影',
    price: 175,
    rarity: 'legendary',
    accentHex: '#e879f9',
    swatchHex: '#a855f7',
    primaryColor: 0x38bdf8,
    coreColor: 0xfdf4ff,
    glideColor: 0xe879f9,
    accentColor: 0x38bdf8,
    iridescent: true,
  },
  {
    id: 'bloodmoon_crack_trail',
    category: 'trailStyle',
    name: '血月赤金裂痕刀光',
    subtitle: 'Bloodmoon Crimson-Gold Rift',
    summary: '深赤血月外弧鑲嵌璀璨赤金核心，無雙與法陣皆綻放神官血金裂痕',
    price: 190,
    rarity: 'legendary',
    accentHex: '#f87171',
    swatchHex: '#dc2626',
    themeSet: '血月神官',
    primaryColor: 0xdc2626,
    coreColor: 0xfef08a,
    glideColor: 0xef4444,
    accentColor: 0xfacc15,
  },
  {
    id: 'cyber_plasma_trail',
    category: 'trailStyle',
    name: '賽博電漿刀光',
    subtitle: 'Cybernetic Plasma Arc',
    summary: '高壓電漿星藍刀弧配冰青高頻核心，全武器彈道化作數位光刃',
    price: 210,
    rarity: 'legendary',
    accentHex: '#22d3ee',
    swatchHex: '#0ea5e9',
    themeSet: '星界機甲',
    primaryColor: 0x0ea5e9,
    coreColor: 0xa5f3fc,
    glideColor: 0x38bdf8,
    accentColor: 0x22d3ee,
  },
  {
    id: 'violet_lightning_trail',
    category: 'trailStyle',
    name: '紫電雷鳴刀光',
    subtitle: 'Violet Thunder Kitsune Arc',
    summary: '狂暴紫電弧光包裹耀眼雷金核心，斬擊與箭雨閃耀妖狐神雷',
    price: 230,
    rarity: 'legendary',
    accentHex: '#c084fc',
    swatchHex: '#9333ea',
    themeSet: '雷鳴妖狐',
    primaryColor: 0x9333ea,
    coreColor: 0xfde047,
    glideColor: 0xa855f7,
    accentColor: 0xfacc15,
  },
  {
    id: 'abyssal_cyan_flame_trail',
    category: 'trailStyle',
    name: '幽冥青焰刀光',
    subtitle: 'Abyssal Cyan Soulfire Arc',
    summary: '幽深青碧魂焰外芒配冷螢青火核心，連段與大招瀰漫幽冥鬼火',
    price: 180,
    rarity: 'epic',
    accentHex: '#2dd4bf',
    swatchHex: '#0d9488',
    themeSet: '深淵幽靈',
    primaryColor: 0x0d9488,
    coreColor: 0x99f6e4,
    glideColor: 0x14b8a6,
    accentColor: 0x5eead4,
  },
  ...THEME_SET_TRAIL_ITEMS,
  ...ECLIPSE_HIEROPHANT_TRAIL_ITEMS,
];

export const COSMETIC_CATALOG_BY_CATEGORY = {
  headgear: HEADGEAR_CATALOG,
  back: BACK_CATALOG,
  furColor: FUR_COLOR_CATALOG,
  trailStyle: TRAIL_STYLE_CATALOG,
} as const;

export const HEADGEAR_COSMETIC_MAP: Record<HeadgearCosmeticId, HeadgearCosmeticItem> =
  HEADGEAR_CATALOG.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<HeadgearCosmeticId, HeadgearCosmeticItem>
  );

export const BACK_COSMETIC_MAP: Record<BackCosmeticId, BackCosmeticItem> =
  BACK_CATALOG.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<BackCosmeticId, BackCosmeticItem>
  );

export const FUR_COLOR_COSMETIC_MAP: Record<FurColorCosmeticId, FurColorCosmeticItem> =
  FUR_COLOR_CATALOG.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<FurColorCosmeticId, FurColorCosmeticItem>
  );

export const TRAIL_STYLE_COSMETIC_MAP: Record<TrailStyleCosmeticId, TrailStyleCosmeticItem> =
  TRAIL_STYLE_CATALOG.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<TrailStyleCosmeticId, TrailStyleCosmeticItem>
  );

export const ALL_COSMETIC_ITEMS: readonly AnyCosmeticItem[] = [
  ...HEADGEAR_CATALOG,
  ...BACK_CATALOG,
  ...FUR_COLOR_CATALOG,
  ...TRAIL_STYLE_CATALOG,
];

export const COSMETIC_ITEM_MAP: Record<AnyCosmeticId, AnyCosmeticItem> =
  ALL_COSMETIC_ITEMS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<AnyCosmeticId, AnyCosmeticItem>
  );

export const DEFAULT_EQUIPPED_COSMETICS: EquippedCosmetics = {
  headgear: null,
  back: null,
  furColor: null,
  trailStyle: null,
};

export const DEFAULT_UNLOCKED_COSMETICS: readonly AnyCosmeticId[] = [
  'snow_knight_fur',
  'default_moon_silver',
];

export function isValidHeadgearCosmeticId(value: unknown): value is HeadgearCosmeticId {
  return typeof value === 'string' && value in HEADGEAR_COSMETIC_MAP;
}

export function isValidBackCosmeticId(value: unknown): value is BackCosmeticId {
  return typeof value === 'string' && value in BACK_COSMETIC_MAP;
}

export function isValidFurColorCosmeticId(value: unknown): value is FurColorCosmeticId {
  return typeof value === 'string' && value in FUR_COLOR_COSMETIC_MAP;
}

export function isValidTrailStyleCosmeticId(value: unknown): value is TrailStyleCosmeticId {
  return typeof value === 'string' && value in TRAIL_STYLE_COSMETIC_MAP;
}

export function isValidAnyCosmeticId(value: unknown): value is AnyCosmeticId {
  return typeof value === 'string' && value in COSMETIC_ITEM_MAP;
}

/** 依據目前刀光風格 ID 解析是否啟用自訂刀光色系（'default_moon_silver' 或 null 則維持原武器預設） */
export function resolveCustomTrailPalette(
  trailStyleId: TrailStyleCosmeticId | null | undefined
): TrailStyleCosmeticItem | null {
  if (!trailStyleId || trailStyleId === 'default_moon_silver') {
    return null;
  }
  return TRAIL_STYLE_COSMETIC_MAP[trailStyleId] ?? null;
}
