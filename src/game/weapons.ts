export type WeaponId =
  | 'greatsword'
  | 'twinblades'
  | 'moon_staff'
  | 'blood_scythe'
  | 'starlight_bow'
  | 'katana';

export interface WeaponComboEntry {
  input: string;
  name: string;
  desc: string;
}

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  styleTag: string;
  skillName: string;
  skillCooldown: number;
  unlockCost: number;
  themeColor: number;
  mechanicTip: string;
  combos: { input: string; name: string; desc: string }[];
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
    mechanicTip: '弱攻起手後，連按「強攻」可觸發多段重擊連鎖',
    combos: [
      { input: 'C1 (強)', name: '破盾重劈', desc: '原地蓄力砸地造成高硬直' },
      { input: 'C3 (輕×2 → 強×3)', name: '月牙天衝', desc: '三連重擊終結發射貫穿月牙波' },
      { input: 'C5 (輕×4 → 強×4)', name: '日蝕隕星大重劈', desc: '八段終極連鎖引發全場衝擊波' },
    ],
  },
  twinblades: {
    id: 'twinblades',
    name: '月光雙刀',
    styleTag: '極速連擊',
    skillName: '幻影亂舞',
    skillCooldown: 5.0,
    unlockCost: 0,
    themeColor: 0x2dd4bf,
    mechanicTip: '移速+15%，弱攻最高4段後按強攻傾瀉自動多段連舞',
    combos: [
      { input: 'C3 (輕×2 → 強)', name: '青藍十字氣刃', desc: '4連擊交錯雙氣刃' },
      { input: 'C4 (輕×3 → 強)', name: '幻影旋風亂舞', desc: '6連擊無敵高速旋轉斬' },
      { input: 'C5 (輕×4 → 強)', name: '月蝕千刃終結', desc: '8連擊高速穿梭瞬斬＋後空翻' },
    ],
  },
  moon_staff: {
    id: 'moon_staff',
    name: '聖光月輪法杖',
    styleTag: '遠程追蹤法術',
    skillName: '星隕審判',
    skillCooldown: 6.5,
    unlockCost: 60,
    themeColor: 0xa855f7,
    mechanicTip: '弱攻積攢環繞法球，C4時「長按強攻」可持續噴射雷射',
    combos: [
      { input: 'C1 (強)', name: '新月斥力場', desc: '彈開周圍靠近的怪物保命' },
      { input: 'C3 (輕×2 → 強)', name: '星隕審判光柱', desc: '前方召喚垂直光柱轟炸' },
      { input: 'C4 (輕×3 → 長按強)', name: '月光極光射線', desc: '持續噴射1.5秒貫穿光束' },
      { input: 'C5 (輕×4 → 強)', name: '超新星黑洞', desc: '吸引周圍怪物聚集後大爆炸' },
    ],
  },
  blood_scythe: {
    id: 'blood_scythe',
    name: '血月巨鐮',
    styleTag: '超大範圍吸血',
    skillName: '猩紅收割',
    skillCooldown: 6.0,
    unlockCost: 120,
    themeColor: 0xf43f5e,
    mechanicTip: '支援「輕→重→輕→重」交替死神舞步，強攻命中可吸血',
    combos: [
      { input: 'C1 (強)', name: '血鎖鉤鐮', desc: '將遠處怪物強行拉近身邊' },
      { input: 'C2 (輕 → 強)', name: '猩紅圓舞', desc: '360度大旋風橫掃並回復HP' },
      { input: '交替 (輕→重→輕→重)', name: '幽影瞬步處決', desc: '紅霧瞬移穿過背後十字斬' },
      { input: 'C5 (輕×4 → 強)', name: '血月降臨', desc: '高躍巨型血月斬擊大量回血' },
    ],
  },
  starlight_bow: {
    id: 'starlight_bow',
    name: '星辰獵月弓',
    styleTag: '遠程物理狙擊',
    skillName: '流星箭雨',
    skillCooldown: 6.5,
    unlockCost: 150,
    themeColor: 0xfacc15,
    mechanicTip: '弱攻可全速移動走射不減速，強攻自帶後空翻躲招',
    combos: [
      { input: 'C1 (強)', name: '散射三連箭', desc: '扇形齊射3箭並向後跳開' },
      { input: 'C2 (輕 → 強)', name: '穿雲破甲狙擊', desc: '射出高穿透金色光束矢' },
      { input: 'C3 (輕×2 → 強)', name: '騰空流星箭雨', desc: '後空翻躍起降下密集箭雨' },
      { input: 'C5 (輕×4 → 強)', name: '日蝕軌道光砲', desc: '最高滯空轟出毀滅光束砲' },
    ],
  },
  katana: {
    id: 'katana',
    name: '緋紅太刀',
    styleTag: '高爆破防居合',
    skillName: '居合連續閃斬',
    skillCooldown: 5.5,
    unlockCost: 0,
    themeColor: 0xe11d48,
    mechanicTip: '高暴擊＋高破防＋極速連斬！輕攻L1/L4帶居合踏前突進，無雙進入0.2秒無敵納刀並於前方扇形瞬閃次元連斬',
    combos: [
      { input: 'L1~L4 (輕)', name: '居合踏前連斬', desc: '起手L1與終結L4高速踏前穿身，快速貼近與繞背破盾' },
      { input: 'C1 (強)', name: '納刀·一閃突進', desc: '收刀蓄勢後極速拔刀貫穿敵陣並大幅削韌' },
      { input: 'C3 (輕×2 → 強)', name: '緋紅破盾居合破', desc: '高暴擊超高破防，正面亦可迅速擊潰持盾與精英架勢' },
      { input: 'C5 (輕×4 → 強)', name: '無銘·緋紅次元斬', desc: '無敵瞬閃穿身並綻放交錯次元刀氣' },
    ],
  },
};

export const WEAPON_LIST: WeaponConfig[] = [
  WEAPON_CONFIGS.greatsword,
  WEAPON_CONFIGS.twinblades,
  WEAPON_CONFIGS.katana,
  WEAPON_CONFIGS.moon_staff,
  WEAPON_CONFIGS.blood_scythe,
  WEAPON_CONFIGS.starlight_bow,
];
