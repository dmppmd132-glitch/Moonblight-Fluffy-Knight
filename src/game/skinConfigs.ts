/**
 * 《月蝕之刃：絨毛騎士》騎士衣櫃外觀／造型設定模組
 * 統一集中管理造型 ID、3D 模型配色參數、頭飾類型、解鎖順序與價格及衣櫃描述，
 * 供 3D 角色渲染（rabbitModel.ts）、存檔系統（saveData.ts）與營火衣櫃介面（CampfireMenu.tsx）共用。
 */

/** 所有可選騎士造型的唯一識別碼 */
export type SkinId =
  | 'moonlight_knight'
  | 'shadow_assassin'
  | 'astral_paladin'
  | 'crimson_bloodhunter'
  | 'inari_miko';

/** 角色頭頂掛載點（headSocket）支援的互斥頭飾模型識別碼 */
export type SkinHeadgearType =
  | 'valkyrie_circlet'
  | 'crusader_helm'
  | 'astral_crown'
  | 'hunter_tricorn'
  | 'kitsune_mask';

/** 3D 角色模型渲染所需的造型外觀與配色設定 */
export interface SkinConfig {
  /** 造型唯一識別碼（須與外層 Record 鍵值一致） */
  id: SkinId;
  /** 遊戲內顯示的造型名稱 */
  name: string;
  /** 絨毛主體基底色（Three.js 16 進位色碼） */
  furColor: number;
  /** 兔耳內側絨毛色（Three.js 16 進位色碼） */
  innerEarColor: number;
  /** 豆豆眼基礎顏色（Three.js 16 進位色碼） */
  eyeColor: number;
  /** 豆豆眼自發光色碼（0x000000 代表無自發光） */
  eyeEmissive: number;
  /** 肩披風與服飾布料主色（Three.js 16 進位色碼） */
  cloakColor: number;
  /** 滾邊、飾條與金屬點綴色（Three.js 16 進位色碼） */
  trimColor: number;
  /** 護甲與頭盔基底金屬色（Three.js 16 進位色碼） */
  armorColor: number;
  /** 啟用的頭飾模型類型 */
  headgear: SkinHeadgearType;
}

/** 騎士衣櫃 UI 卡片顯示用的造型副標題、特徵摘要與主題強調色 */
export interface SkinDescription {
  /** 英文副標題（顯示於中文名稱旁） */
  subtitle: string;
  /** 造型外觀亮點簡述 */
  summary: string;
  /** UI 選中邊框與光暈使用的 CSS 十六進位色碼 */
  accent: string;
}

/** 各造型對應的 3D 模型配色與頭飾設定表 */
export const SKIN_CONFIGS: Record<SkinId, SkinConfig> = {
  moonlight_knight: {
    id: 'moonlight_knight',
    name: '月光騎士',
    furColor: 0xe8eaf0,
    innerEarColor: 0xf4aec2,
    eyeColor: 0x090b10,
    eyeEmissive: 0x000000,
    cloakColor: 0x451238,
    trimColor: 0xcf9e3e,
    armorColor: 0x566070,
    headgear: 'valkyrie_circlet',
  },
  shadow_assassin: {
    id: 'shadow_assassin',
    name: '暗影黑兔',
    furColor: 0x1c1e26,
    innerEarColor: 0x4c1d24,
    eyeColor: 0xef4444,
    eyeEmissive: 0xdc2626,
    cloakColor: 0x0f1117,
    trimColor: 0xfacc15,
    armorColor: 0x262936,
    headgear: 'crusader_helm',
  },
  astral_paladin: {
    id: 'astral_paladin',
    name: '蒼穹星界聖騎',
    furColor: 0xf8fafc,
    innerEarColor: 0xf4aec2,
    eyeColor: 0x0f172a,
    eyeEmissive: 0x000000,
    cloakColor: 0x1d4ed8,
    trimColor: 0xfacc15,
    armorColor: 0x1d4ed8,
    headgear: 'astral_crown',
  },
  crimson_bloodhunter: {
    id: 'crimson_bloodhunter',
    name: '緋紅血月獵人',
    furColor: 0xd1d5db,
    innerEarColor: 0x9ca3af,
    eyeColor: 0xef4444,
    eyeEmissive: 0xdc2626,
    cloakColor: 0x7f1d1d,
    trimColor: 0x9ca3af,
    armorColor: 0x1f242d,
    headgear: 'hunter_tricorn',
  },
  inari_miko: {
    id: 'inari_miko',
    name: '稻荷神域巫祝',
    furColor: 0xfff1f2,
    innerEarColor: 0xf9a8d4,
    eyeColor: 0xf59e0b,
    eyeEmissive: 0xd97706,
    cloakColor: 0xdc2626,
    trimColor: 0xfbbf24,
    armorColor: 0xdc2626,
    headgear: 'kitsune_mask',
  },
};

/** 騎士衣櫃介面顯示用的造型描述與強調色對照表 */
export const SKIN_DESCRIPTIONS: Record<SkinId, SkinDescription> = {
  moonlight_knight: {
    subtitle: 'Moonlight Knight',
    summary: '象牙白絨毛 · 女武神銀翼冠 · 深紫短披風',
    accent: '#38bdf8',
  },
  shadow_assassin: {
    subtitle: 'Shadow Assassin',
    summary: '深炭黑絨毛 · 緋紅雙瞳 · 暗金十字半盔',
    accent: '#facc15',
  },
  astral_paladin: {
    subtitle: 'Astral Paladin',
    summary: '雪白絨毛 · 雙翼金龍王冠 · 寶藍金甲光翼',
    accent: '#60a5fa',
  },
  crimson_bloodhunter: {
    subtitle: 'Crimson Bloodhunter',
    summary: '銀灰絨毛 · 哥德三角帽 · 猩紅高領風衣',
    accent: '#f87171',
  },
  inari_miko: {
    subtitle: 'Inari Miko',
    summary: '櫻白絨毛 · 側戴白狐面具 · 注連繩金鈴巫服',
    accent: '#fb7185',
  },
};

/** 騎士衣櫃清單排列順序 */
export const SKIN_ORDER: readonly SkinId[] = [
  'moonlight_knight',
  'shadow_assassin',
  'astral_paladin',
  'crimson_bloodhunter',
  'inari_miko',
];

/** 各造型的微光碎片解鎖價格（0 代表預設已解鎖） */
export const SKIN_PRICES: Record<SkinId, number> = {
  moonlight_knight: 0,
  shadow_assassin: 30,
  astral_paladin: 80,
  crimson_bloodhunter: 120,
  inari_miko: 160,
};
