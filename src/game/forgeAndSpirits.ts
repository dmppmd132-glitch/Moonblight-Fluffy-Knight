/**
 * 《月蝕之刃：絨毛騎士》進階養成系統資料與純查詢模組
 * 包含：
 * 1. 武器強化進階詞條覺醒規則（強化達 +3 / +5 自動覺醒專屬被動）
 * 2. 《凱娜》隨行星靈外觀頭飾／光暈收集設定
 * 3. 星靈輔助技能二選一（月露守護 / 共鳴增幅）與生效參數查詢
 */

import type { WeaponId } from './weapons';

/** 武器進階詞條覺醒門檻等級 */
export type AwakeningTier = 3 | 5;

/** 武器覺醒被動提供的量化數值加成（供戰鬥邏輯直接讀取） */
export interface WeaponAwakeningEffect {
  /** 額外暴擊率（0 ~ 1） */
  critChanceBonus?: number;
  /** 額外暴擊傷害倍率加成 */
  critDamageBonus?: number;
  /** 對持盾／精英與首領韌性條的額外破防倍率加成 */
  poiseBreakMultBonus?: number;
  /** 每次命中額外縮減的無雙大招冷卻秒數 */
  ultChargePerHit?: number;
  /** 每次擊殺額外縮減的無雙大招冷卻秒數 */
  ultChargePerKill?: number;
  /** 額外吸血回復比例（最大生命百分比） */
  lifestealBonusPct?: number;
  /** 額外攻擊速度倍率加成 */
  attackSpeedBonus?: number;
  /** 完美閃避後獲得的必暴擊＋微突進斬擊次數（例如緋紅太刀 +5 緋雷極意） */
  perfectDodgeGuaranteedCritCharges?: number;
  /** 完美閃避強化斬擊附帶的微幅突進倍率 */
  perfectDodgeDashBoost?: number;
}

export interface WeaponAwakeningPerk {
  id: string;
  tier: AwakeningTier;
  name: string;
  summary: string;
  effect: WeaponAwakeningEffect;
}

export interface ActiveWeaponAwakeningState {
  weaponId: WeaponId;
  level: number;
  perks: readonly [WeaponAwakeningPerk, WeaponAwakeningPerk];
  unlockedPerks: readonly WeaponAwakeningPerk[];
  nextLockedPerk: WeaponAwakeningPerk | null;
  bonuses: Required<WeaponAwakeningEffect>;
}

/** 六把武器達 +3 與 +5 強化等級時自動解鎖的專屬進階詞條 */
export const WEAPON_AWAKENINGS: Record<
  WeaponId,
  readonly [WeaponAwakeningPerk, WeaponAwakeningPerk]
> = {
  greatsword: [
    {
      id: 'gs_poise_crush',
      tier: 3,
      name: '重刃震盪',
      summary: '重擊與月牙波破防效率 +30%，命中時額外回復 0.35 秒無雙冷卻',
      effect: {
        poiseBreakMultBonus: 0.3,
        ultChargePerHit: 0.35,
      },
    },
    {
      id: 'gs_eclipse_wrath',
      tier: 5,
      name: '日蝕狂怒',
      summary: '暴擊率 +18%、暴擊傷害 +25%，擊殺敵人額外回復 1.2 秒無雙冷卻',
      effect: {
        critChanceBonus: 0.18,
        critDamageBonus: 0.25,
        ultChargePerKill: 1.2,
      },
    },
  ],
  twinblades: [
    {
      id: 'tb_gale_flow',
      tier: 3,
      name: '疾風流轉',
      summary: '雙刀暴擊率 +14%，高速連斬每次命中額外回復 0.3 秒無雙冷卻',
      effect: {
        critChanceBonus: 0.14,
        ultChargePerHit: 0.3,
      },
    },
    {
      id: 'tb_phantom_step',
      tier: 5,
      name: '幻影瞬殺',
      summary: '攻速 +10%、破防 +20%，完美閃避後下一次斬擊必定暴擊並附帶微幅突進',
      effect: {
        attackSpeedBonus: 0.1,
        poiseBreakMultBonus: 0.2,
        perfectDodgeGuaranteedCritCharges: 1,
        perfectDodgeDashBoost: 0.85,
      },
    },
  ],
  moon_staff: [
    {
      id: 'ms_astral_conduit',
      tier: 3,
      name: '星輝導流',
      summary: '法球與極光射線命中額外回復 0.4 秒無雙冷卻，破防效率 +22%',
      effect: {
        ultChargePerHit: 0.4,
        poiseBreakMultBonus: 0.22,
      },
    },
    {
      id: 'ms_nova_flare',
      tier: 5,
      name: '新星耀斑',
      summary: '法術暴擊率 +20%、暴擊傷害 +25%，擊殺敵人額外回復 1.4 秒無雙冷卻',
      effect: {
        critChanceBonus: 0.2,
        critDamageBonus: 0.25,
        ultChargePerKill: 1.4,
      },
    },
  ],
  blood_scythe: [
    {
      id: 'bs_crimson_harvest',
      tier: 3,
      name: '嗜血收割',
      summary: '強攻命中額外回復 +3% 最大生命，擊殺敵人回復 1.3 秒無雙冷卻',
      effect: {
        lifestealBonusPct: 0.03,
        ultChargePerKill: 1.3,
      },
    },
    {
      id: 'bs_blood_verdict',
      tier: 5,
      name: '緋月斷罪',
      summary: '暴擊率 +16%、破防效率 +28%，斬擊命中額外回復 0.4 秒無雙冷卻',
      effect: {
        critChanceBonus: 0.16,
        poiseBreakMultBonus: 0.28,
        ultChargePerHit: 0.4,
      },
    },
  ],
  starlight_bow: [
    {
      id: 'sb_star_pierce',
      tier: 3,
      name: '穿星破甲',
      summary: '光矢破防效率 +30%，射擊暴擊率 +12%',
      effect: {
        poiseBreakMultBonus: 0.3,
        critChanceBonus: 0.12,
      },
    },
    {
      id: 'sb_astral_volley',
      tier: 5,
      name: '追月連星',
      summary: '暴擊傷害 +30%，命中回復 0.35 秒、擊殺回復 1.4 秒無雙冷卻',
      effect: {
        critDamageBonus: 0.3,
        ultChargePerHit: 0.35,
        ultChargePerKill: 1.4,
      },
    },
  ],
  katana: [
    {
      id: 'kt_zanshin_breath',
      tier: 3,
      name: '殘心回氣',
      summary: '居合斬擊命中或擊殺時額外回復無雙能量（命中 +0.45 秒 / 擊殺 +1.5 秒）',
      effect: {
        ultChargePerHit: 0.45,
        ultChargePerKill: 1.5,
        critChanceBonus: 0.06,
      },
    },
    {
      id: 'kt_crimson_thunder',
      tier: 5,
      name: '緋雷極意',
      summary: '完美閃避後下兩次斬擊必定暴擊並附帶微幅突進，且太刀破防效率 +25%',
      effect: {
        perfectDodgeGuaranteedCritCharges: 2,
        perfectDodgeDashBoost: 1.35,
        poiseBreakMultBonus: 0.25,
        critDamageBonus: 0.2,
      },
    },
  ],
};

/** 隨行星靈（《凱娜》風格）外觀頭飾／光暈識別碼 */
export type SpiritCosmeticId = 'crescent_sprout' | 'forest_wreath' | 'eclipse_tiara';

/** 星靈頭頂飾物 3D 樣式類型 */
export type SpiritHeadpieceType = 'crescent' | 'flower_wreath' | 'eclipse_crown';

export interface SpiritCosmeticConfig {
  id: SpiritCosmeticId;
  name: string;
  subtitle: string;
  summary: string;
  unlockCost: number;
  headpiece: SpiritHeadpieceType;
  /** 核心柔光色（Three.js 16 進位色碼） */
  coreHex: number;
  /** 外層靈氣光暈色（Three.js 16 進位色碼） */
  auraHex: number;
  /** 頭飾／光環點綴色（Three.js 16 進位色碼） */
  haloHex: number;
  /** UI 強調色 */
  accentHex: string;
}

export const SPIRIT_COSMETICS: Record<SpiritCosmeticId, SpiritCosmeticConfig> = {
  crescent_sprout: {
    id: 'crescent_sprout',
    name: '初始月芽',
    subtitle: 'Crescent Sprout',
    summary: '清澈蒼藍月芽光環與雙耳微光，溫柔伴隨守護左右',
    unlockCost: 0,
    headpiece: 'crescent',
    coreHex: 0xa5f3fc,
    auraHex: 0x38bdf8,
    haloHex: 0x67e8f9,
    accentHex: '#38bdf8',
  },
  forest_wreath: {
    id: 'forest_wreath',
    name: '森林花冠',
    subtitle: 'Forest Wreath',
    summary: '編織苔森新綠葉冠與晨露花瓣，散發翠綠治癒星輝',
    unlockCost: 45,
    headpiece: 'flower_wreath',
    coreHex: 0xd1fae5,
    auraHex: 0x34d399,
    haloHex: 0xfde047,
    accentHex: '#34d399',
  },
  eclipse_tiara: {
    id: 'eclipse_tiara',
    name: '月蝕星冕',
    subtitle: 'Eclipse Tiara',
    summary: '懸浮鎏金月蝕王冠與紫晶星環，映照破陣共鳴威光',
    unlockCost: 95,
    headpiece: 'eclipse_crown',
    coreHex: 0xf5d0fe,
    auraHex: 0xc084fc,
    haloHex: 0xfacc15,
    accentHex: '#c084fc',
  },
};

export const SPIRIT_COSMETIC_ORDER: readonly SpiritCosmeticId[] = [
  'crescent_sprout',
  'forest_wreath',
  'eclipse_tiara',
];

/** 隨行星靈輔助技能二選一識別碼 */
export type SpiritSkillId = 'heal_aura' | 'resonance_boost';

export interface SpiritSkillParams {
  /** 微光碎片自動磁吸半徑（公尺） */
  shardMagnetRadius: number;
  /** 週期性微幅治療觸發間隔（秒；0 代表停用定期回血） */
  periodicHealIntervalSec: number;
  /** 週期性治療每次回復的最大生命百分比（0 ~ 1） */
  periodicHealPct: number;
  /** 共鳴光波與波動判定範圍倍率 */
  resonanceRadiusMult: number;
  /** 星靈攻擊與共鳴波對敵人韌性條的破防倍率 */
  spiritPoiseBreakMult: number;
  /** 共鳴脈衝對遺蹟符文柱／Boss 水晶的破陣效率倍率 */
  crystalDamageMult: number;
}

export interface SpiritSkillConfig {
  id: SpiritSkillId;
  planLabel: string;
  name: string;
  subtitle: string;
  summary: string;
  accentHex: string;
  params: SpiritSkillParams;
}

export const SPIRIT_SKILL_CONFIGS: Record<SpiritSkillId, SpiritSkillConfig> = {
  heal_aura: {
    id: 'heal_aura',
    planLabel: '方案 A',
    name: '月露守護',
    subtitle: 'Dewdrop Sanctuary',
    summary: '自動吸引周圍微光碎片，並每隔 10 秒為騎士回復 6% 最大生命值',
    accentHex: '#34d399',
    params: {
      shardMagnetRadius: 11.5,
      periodicHealIntervalSec: 10,
      periodicHealPct: 0.06,
      resonanceRadiusMult: 1.0,
      spiritPoiseBreakMult: 1.0,
      crystalDamageMult: 1.0,
    },
  },
  resonance_boost: {
    id: 'resonance_boost',
    planLabel: '方案 B',
    name: '共鳴增幅',
    subtitle: 'Resonance Amplifier',
    summary: '擴大 45% 共鳴光波判定範圍，並提升 55% 星靈對敵人與晶石的破防效率',
    accentHex: '#a855f7',
    params: {
      shardMagnetRadius: 4.5,
      periodicHealIntervalSec: 0,
      periodicHealPct: 0,
      resonanceRadiusMult: 1.45,
      spiritPoiseBreakMult: 1.55,
      crystalDamageMult: 1.6,
    },
  },
};

export const SPIRIT_SKILL_ORDER: readonly SpiritSkillId[] = [
  'heal_aura',
  'resonance_boost',
];

export interface ActiveSpiritLoadout {
  cosmetic: SpiritCosmeticConfig;
  skill: SpiritSkillConfig;
}

function createZeroAwakeningEffect(): Required<WeaponAwakeningEffect> {
  return {
    critChanceBonus: 0,
    critDamageBonus: 0,
    poiseBreakMultBonus: 0,
    ultChargePerHit: 0,
    ultChargePerKill: 0,
    lifestealBonusPct: 0,
    attackSpeedBonus: 0,
    perfectDodgeGuaranteedCritCharges: 0,
    perfectDodgeDashBoost: 0,
  };
}

/**
 * 查詢指定武器的兩階進階覺醒詞條列表（+3 與 +5）
 */
export function getWeaponAwakenings(
  weaponId: WeaponId
): readonly [WeaponAwakeningPerk, WeaponAwakeningPerk] {
  return WEAPON_AWAKENINGS[weaponId] ?? WEAPON_AWAKENINGS.greatsword;
}

/**
 * 依據目前鍛造等級計算該武器已解鎖的進階詞條與總和數值加成
 */
export function getActiveWeaponAwakeningState(
  weaponId: WeaponId,
  weaponLevel: number
): ActiveWeaponAwakeningState {
  const safeLevel = Number.isFinite(weaponLevel) ? Math.max(0, Math.floor(weaponLevel)) : 0;
  const perks = getWeaponAwakenings(weaponId);
  const unlockedPerks: WeaponAwakeningPerk[] = [];
  const bonuses = createZeroAwakeningEffect();
  let nextLockedPerk: WeaponAwakeningPerk | null = null;

  for (let i = 0; i < perks.length; i++) {
    const perk = perks[i];
    if (safeLevel >= perk.tier) {
      unlockedPerks.push(perk);
      const eff = perk.effect;
      bonuses.critChanceBonus += eff.critChanceBonus ?? 0;
      bonuses.critDamageBonus += eff.critDamageBonus ?? 0;
      bonuses.poiseBreakMultBonus += eff.poiseBreakMultBonus ?? 0;
      bonuses.ultChargePerHit += eff.ultChargePerHit ?? 0;
      bonuses.ultChargePerKill += eff.ultChargePerKill ?? 0;
      bonuses.lifestealBonusPct += eff.lifestealBonusPct ?? 0;
      bonuses.attackSpeedBonus += eff.attackSpeedBonus ?? 0;
      bonuses.perfectDodgeGuaranteedCritCharges += eff.perfectDodgeGuaranteedCritCharges ?? 0;
      bonuses.perfectDodgeDashBoost = Math.max(
        bonuses.perfectDodgeDashBoost,
        eff.perfectDodgeDashBoost ?? 0
      );
    } else if (!nextLockedPerk) {
      nextLockedPerk = perk;
    }
  }

  return {
    weaponId,
    level: safeLevel,
    perks,
    unlockedPerks,
    nextLockedPerk,
    bonuses,
  };
}

/**
 * 純函式：直接取得當前武器等級對應的量化詞條加成數值
 */
export function getEffectiveWeaponBonuses(
  weaponId: WeaponId,
  weaponLevel: number
): Required<WeaponAwakeningEffect> {
  return getActiveWeaponAwakeningState(weaponId, weaponLevel).bonuses;
}

/**
 * 純函式：取得星靈外觀設定（無效 ID 時安全退回初始月芽）
 */
export function getSpiritCosmeticConfig(
  cosmeticId: SpiritCosmeticId
): SpiritCosmeticConfig {
  return SPIRIT_COSMETICS[cosmeticId] ?? SPIRIT_COSMETICS.crescent_sprout;
}

/**
 * 純函式：取得星靈輔助技能參數設定（無效 ID 時安全退回月露守護）
 */
export function getSpiritSkillConfig(skillId: SpiritSkillId): SpiritSkillConfig {
  return SPIRIT_SKILL_CONFIGS[skillId] ?? SPIRIT_SKILL_CONFIGS.heal_aura;
}

/**
 * 純函式：合併查詢目前裝備的星靈外觀與輔助技能完整參數
 */
export function getActiveSpiritLoadout(
  cosmeticId: SpiritCosmeticId,
  skillId: SpiritSkillId
): ActiveSpiritLoadout {
  return {
    cosmetic: getSpiritCosmeticConfig(cosmeticId),
    skill: getSpiritSkillConfig(skillId),
  };
}
