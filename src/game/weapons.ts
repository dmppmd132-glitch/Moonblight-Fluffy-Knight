export type WeaponId =
  | 'greatsword'
  | 'twinblades'
  | 'moon_staff'
  | 'blood_scythe'
  | 'starlight_bow';

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  styleTag: string;
  skillName: string;
  skillCooldown: number;
  unlockCost: number;
  themeColor: number;
}

export const WEAPON_CONFIGS: Record<WeaponId, WeaponConfig> = {
  greatsword: {
    id: 'greatsword',
    name: '黑暗符文大劍',
    styleTag: '重裝高傷',
    skillName: '月牙天衝',
    skillCooldown: 5.5,
    unlockCost: 0,
    themeColor: 0x38bdf8,
  },
  twinblades: {
    id: 'twinblades',
    name: '月光雙刀',
    styleTag: '極速連擊',
    skillName: '幻影亂舞',
    skillCooldown: 5.0,
    unlockCost: 0,
    themeColor: 0x2dd4bf,
  },
  moon_staff: {
    id: 'moon_staff',
    name: '聖光月輪法杖',
    styleTag: '遠程追蹤法術',
    skillName: '星隕審判',
    skillCooldown: 6.5,
    unlockCost: 60,
    themeColor: 0xa855f7,
  },
  blood_scythe: {
    id: 'blood_scythe',
    name: '血月巨鐮',
    styleTag: '超大範圍吸血',
    skillName: '猩紅收割',
    skillCooldown: 6.0,
    unlockCost: 120,
    themeColor: 0xf43f5e,
  },
  starlight_bow: {
    id: 'starlight_bow',
    name: '星辰獵月弓',
    styleTag: '遠程物理狙擊',
    skillName: '流星箭雨',
    skillCooldown: 6.5,
    unlockCost: 150,
    themeColor: 0xfacc15,
  },
};

export const WEAPON_LIST: WeaponConfig[] = [
  WEAPON_CONFIGS.greatsword,
  WEAPON_CONFIGS.twinblades,
  WEAPON_CONFIGS.moon_staff,
  WEAPON_CONFIGS.blood_scythe,
  WEAPON_CONFIGS.starlight_bow,
];
