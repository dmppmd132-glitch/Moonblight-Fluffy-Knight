/**
 * 《月蝕之刃：絨毛騎士》騎士衣櫃外觀／造型設定模組
 * 統一集中管理造型 ID、3D 模型配色參數、頭飾類型、解鎖順序與價格及衣櫃描述，
 * 供 3D 角色渲染（rabbitModel.ts）、存檔系統（saveData.ts）與營火衣櫃介面（CampfireMenu.tsx）共用。
 */

import type { BossType } from './boss';
import type { MapId } from './maps';

/** 所有可選騎士造型的唯一識別碼 */
export type SkinId =
  | 'moonlight_knight'
  | 'shadow_assassin'
  | 'astral_paladin'
  | 'crimson_bloodhunter'
  | 'inari_miko';

/** 騎士衣櫃可收集的短版肩披風識別碼（下緣皆止於腰帶／膝蓋上方，絕不拖地穿模） */
export type CloakId =
  | 'moonlight_short_cape'
  | 'shadow_gale_mantle'
  | 'crimson_split_shawl'
  | 'saintess_eclipse_cape';

/** 角色頭頂掛載點（headSocket）支援的互斥頭飾模型識別碼 */
export type SkinHeadgearType =
  | 'valkyrie_circlet'
  | 'crusader_helm'
  | 'astral_crown'
  | 'hunter_tricorn'
  | 'kitsune_mask';

/** 造型與披風的解鎖條件定義（支援初始、高連擊、累計碎片、通關關卡與擊敗指定首領，亦保留碎片提早解鎖） */
export type CosmeticUnlockCondition =
  | {
      kind: 'default';
      shardCost: 0;
      label: string;
    }
  | {
      kind: 'combo';
      minCombo: number;
      shardCost: number;
      label: string;
    }
  | {
      kind: 'shards_collected';
      totalShards: number;
      shardCost: number;
      label: string;
    }
  | {
      kind: 'clear_map';
      mapId: MapId;
      shardCost: number;
      label: string;
    }
  | {
      kind: 'defeat_boss';
      bossType: BossType;
      mapId: MapId;
      shardCost: number;
      label: string;
    };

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
  /** 滑翔與閃避移動時的 3D 粒子尾跡主色（Three.js 16 進位色碼） */
  trailColor: number;
  /** 滑翔光環與披風高光點綴色（Three.js 16 進位色碼） */
  accentColor: number;
  /** 啟用的頭飾模型類型 */
  headgear: SkinHeadgearType;
  /** 解鎖條件與對應說明 */
  unlockCondition: CosmeticUnlockCondition;
}

/** 騎士衣櫃 UI 卡片顯示用的造型副標題、特徵摘要與主題強調色 */
export interface SkinDescription {
  /** 英文副標題（顯示於中文名稱旁） */
  subtitle: string;
  /** 造型外觀亮點簡述 */
  summary: string;
  /** UI 選中邊框與光暈使用的 CSS 十六進位色碼 */
  accent: string;
  /** 滑翔尾跡色系名稱 */
  trailLabel: string;
}

/** 短版肩披風收集款式設定（維持短肩披風／後開衩短衣擺，絕不拖地穿模） */
export interface CloakConfig {
  id: CloakId;
  name: string;
  subtitle: string;
  summary: string;
  /** 若為 true，代表跟隨當前穿戴造型的原生披風與衣擺配色 */
  useSkinColors: boolean;
  /** 短肩披風布料主色（Three.js 16 進位色碼） */
  cloakColor: number;
  /** 飾邊與金屬扣點綴色（Three.js 16 進位色碼） */
  trimColor: number;
  /** 絲絨高光反射色（Three.js 16 進位色碼） */
  sheenColor: number;
  /** 滑翔／衝刺／移動尾跡主色（Three.js 16 進位色碼） */
  trailColor: number;
  /** 尾跡次要閃耀點綴色（Three.js 16 進位色碼） */
  accentColor: number;
  /** UI 強調色 */
  accentHex: string;
  /** 尾跡色系名稱 */
  trailLabel: string;
  /** 解鎖條件與對應說明 */
  unlockCondition: CosmeticUnlockCondition;
}

/** 各造型對應的 3D 模型配色、頭飾、尾跡色系與解鎖條件設定表 */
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
    trailColor: 0x38bdf8,
    accentColor: 0x7dd3fc,
    headgear: 'valkyrie_circlet',
    unlockCondition: {
      kind: 'default',
      shardCost: 0,
      label: '初始解鎖',
    },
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
    trailColor: 0xa855f7,
    accentColor: 0xfacc15,
    headgear: 'crusader_helm',
    unlockCondition: {
      kind: 'combo',
      minCombo: 25,
      shardCost: 30,
      label: '單場達成 25 連擊自動解鎖（或 💎 30）',
    },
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
    trailColor: 0x60a5fa,
    accentColor: 0xfde047,
    headgear: 'astral_crown',
    unlockCondition: {
      kind: 'shards_collected',
      totalShards: 80,
      shardCost: 80,
      label: '累計蒐集 80 顆微光碎片自動解鎖（或 💎 80）',
    },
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
    trailColor: 0xf43f5e,
    accentColor: 0xfda4af,
    headgear: 'hunter_tricorn',
    unlockCondition: {
      kind: 'clear_map',
      mapId: 'crimson_mire',
      shardCost: 120,
      label: '通關第 2 關「猩紅腐化沼澤」自動解鎖（或 💎 120）',
    },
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
    trailColor: 0xfb7185,
    accentColor: 0xfef08a,
    headgear: 'kitsune_mask',
    unlockCondition: {
      kind: 'defeat_boss',
      bossType: 'executioner',
      mapId: 'abyssal_throne',
      shardCost: 160,
      label: '擊敗第 3 關「幽冥骸骨巨像・冥界守衛」自動解鎖（或 💎 160）',
    },
  },
};

/** 騎士衣櫃介面顯示用的造型描述與強調色對照表 */
export const SKIN_DESCRIPTIONS: Record<SkinId, SkinDescription> = {
  moonlight_knight: {
    subtitle: 'Moonlight Knight',
    summary: '象牙白絨毛 · 女武神銀翼冠 · 深紫短披風',
    accent: '#38bdf8',
    trailLabel: '蒼藍月風尾跡',
  },
  shadow_assassin: {
    subtitle: 'Shadow Assassin',
    summary: '深炭黑絨毛 · 緋紅雙瞳 · 暗金十字半盔',
    accent: '#facc15',
    trailLabel: '幽紫曜金星塵',
  },
  astral_paladin: {
    subtitle: 'Astral Paladin',
    summary: '雪白絨毛 · 雙翼金龍王冠 · 寶藍金甲光翼',
    accent: '#60a5fa',
    trailLabel: '星界天藍輝光',
  },
  crimson_bloodhunter: {
    subtitle: 'Crimson Bloodhunter',
    summary: '銀灰絨毛 · 哥德三角帽 · 猩紅高領開衩短風衣',
    accent: '#f87171',
    trailLabel: '緋紅血月殘影',
  },
  inari_miko: {
    subtitle: 'Inari Miko',
    summary: '櫻白絨毛 · 側戴白狐面具 · 注連繩開衩巫服',
    accent: '#fb7185',
    trailLabel: '櫻嵐金鈴流光',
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

/** 可收集的短版肩披風設定表（下緣皆止於腰帶／膝蓋上方，維持高機動力與零穿模） */
export const CLOAK_CONFIGS: Record<CloakId, CloakConfig> = {
  moonlight_short_cape: {
    id: 'moonlight_short_cape',
    name: '月蝕短肩披風',
    subtitle: 'Moonlight Short Cape',
    summary: '跟隨造型原色 · 短肩剪裁止於腰帶上方',
    useSkinColors: true,
    cloakColor: 0x451238,
    trimColor: 0xcf9e3e,
    sheenColor: 0xa855f7,
    trailColor: 0x38bdf8,
    accentColor: 0x7dd3fc,
    accentHex: '#38bdf8',
    trailLabel: '依造型原色尾跡',
    unlockCondition: {
      kind: 'default',
      shardCost: 0,
      label: '初始解鎖',
    },
  },
  shadow_gale_mantle: {
    id: 'shadow_gale_mantle',
    name: '疾影星塵短披肩',
    subtitle: 'Shadow Gale Mantle',
    summary: '夜靛短肩披風配鎏金飾邊 · 紫金疾風尾跡',
    useSkinColors: false,
    cloakColor: 0x1e1b4b,
    trimColor: 0xfacc15,
    sheenColor: 0xc084fc,
    trailColor: 0xc084fc,
    accentColor: 0xfde047,
    accentHex: '#c084fc',
    trailLabel: '紫金星塵疾風',
    unlockCondition: {
      kind: 'combo',
      minCombo: 20,
      shardCost: 25,
      label: '單場達成 20 連擊自動解鎖（或 💎 25）',
    },
  },
  crimson_split_shawl: {
    id: 'crimson_split_shawl',
    name: '猩紅狩獵短披風',
    subtitle: 'Crimson Split Shawl',
    summary: '深緋短肩披風配玫瑰銀紋 · 血月殘霧尾跡',
    useSkinColors: false,
    cloakColor: 0x7f1d1d,
    trimColor: 0xfda4af,
    sheenColor: 0xf43f5e,
    trailColor: 0xf43f5e,
    accentColor: 0xfda4af,
    accentHex: '#fb7185',
    trailLabel: '血月殘霧流影',
    unlockCondition: {
      kind: 'clear_map',
      mapId: 'crimson_mire',
      shardCost: 60,
      label: '通關第 2 關「猩紅腐化沼澤」自動解鎖（或 💎 60）',
    },
  },
  saintess_eclipse_cape: {
    id: 'saintess_eclipse_cape',
    name: '蒼白聖女月蝕短翼披',
    subtitle: 'Eclipse Seraph Mantle',
    summary: '霜白短肩披風配青藍星紋 · 聖女月環極光尾跡',
    useSkinColors: false,
    cloakColor: 0xe2e8f0,
    trimColor: 0x38bdf8,
    sheenColor: 0x7dd3fc,
    trailColor: 0x7dd3fc,
    accentColor: 0xfef08a,
    accentHex: '#7dd3fc',
    trailLabel: '月環極光聖輝',
    unlockCondition: {
      kind: 'defeat_boss',
      bossType: 'executioner',
      mapId: 'abyssal_throne',
      shardCost: 90,
      label: '擊敗第 3 關「幽冥骸骨巨像・冥界守衛」自動解鎖（或 💎 90）',
    },
  },
};

/** 披風收集清單排列順序 */
export const CLOAK_ORDER: readonly CloakId[] = [
  'moonlight_short_cape',
  'shadow_gale_mantle',
  'crimson_split_shawl',
  'saintess_eclipse_cape',
];

/** 各披風款式的微光碎片解鎖價格 */
export const CLOAK_PRICES: Record<CloakId, number> = {
  moonlight_short_cape: 0,
  shadow_gale_mantle: 25,
  crimson_split_shawl: 60,
  saintess_eclipse_cape: 90,
};

/** 依據當前造型與披風解析滑翔／閃避／移動使用的 3D 尾跡主色與高光色 */
export function resolveTrailColors(
  skinId: SkinId,
  cloakId: CloakId
): { trailColor: number; accentColor: number } {
  const cloakCfg = CLOAK_CONFIGS[cloakId];
  if (cloakCfg && !cloakCfg.useSkinColors) {
    return {
      trailColor: cloakCfg.trailColor,
      accentColor: cloakCfg.accentColor,
    };
  }
  const skinCfg = SKIN_CONFIGS[skinId] ?? SKIN_CONFIGS.moonlight_knight;
  return {
    trailColor: skinCfg.trailColor,
    accentColor: skinCfg.accentColor,
  };
}
