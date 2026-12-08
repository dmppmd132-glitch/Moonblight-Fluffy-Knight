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
    mechanicTip: '輕攻厚重鋪墊，所有強攻（含 C1）皆可連按追加多段重擊壓制',
    combos: [
      { input: 'C1 (強 → 強)', name: '破盾蓄力 → 震地重擊', desc: '二段重擊砸地造成高硬直與破防震波' },
      { input: 'C3 (輕×2 → 強×3)', name: '月牙天衝', desc: '三連重擊終結發射貫穿月牙波' },
      { input: 'C5 (輕×4 → 強×4)', name: '日蝕隕星大重劈', desc: '八段終極連鎖引發全場衝擊波' },
    ],
  },
  twinblades: {
    id: 'twinblades',
    name: '月光雙刀',
    styleTag: '極速變招連舞',
    skillName: '幻影亂舞',
    skillCooldown: 5.0,
    unlockCost: 0,
    themeColor: 0x2dd4bf,
    mechanicTip: '移速+15%，極速3段輕攻搭配7種重擊與追擊變招，靈活高頻搓招',
    combos: [
      { input: 'C1 (強 → 強)', name: '破防突刺 → 雙星十字剪', desc: '突刺後追加交錯青藍雙氣刃' },
      { input: 'C2 (輕 → 強 → 強)', name: '昇龍挑空 → 浮空亂斬', desc: '挑空後追加無敵浮空四連爆裂' },
      { input: 'C3 (輕×2 → 強 → 強)', name: '狂風破盾 → 旋風轟飛', desc: '破盾震暈並追擊6連無敵旋風斬' },
      { input: 'C5 (輕×3 → 強)', name: '月蝕千刃終結', desc: '8連擊高速穿梭瞬斬＋後空翻' },
    ],
  },
  moon_staff: {
    id: 'moon_staff',
    name: '聖光月輪法杖',
    styleTag: '遠程切換法術',
    skillName: '星隕審判',
    skillCooldown: 6.5,
    unlockCost: 60,
    themeColor: 0xa855f7,
    mechanicTip: '輕攻追蹤法球積攢環繞星晶（L4雙發），強攻切換控場／轟炸法術型態',
    combos: [
      { input: 'C1 (強 → 強)', name: '新月斥力 → 星彈齊射', desc: '彈開近身敵人後立即銜接追蹤彈幕' },
      { input: 'C3 (輕×2 → 強)', name: '星隕審判光柱', desc: '展開法陣並召喚垂直聖光柱轟炸' },
      { input: 'C4 (輕×3 → 長按強)', name: '月光極光射線', desc: '持續噴射1.5秒貫穿光束' },
      { input: 'C5 (輕×4 → 強)', name: '超新星黑洞', desc: '吸引周圍怪物聚集後大爆炸' },
    ],
  },
  blood_scythe: {
    id: 'blood_scythe',
    name: '血月巨鐮',
    styleTag: '聚怪吸血橫掃',
    skillName: '猩紅收割',
    skillCooldown: 6.0,
    unlockCost: 120,
    themeColor: 0xf43f5e,
    mechanicTip: '強攻命中即吸血；支援「聚怪鉤鐮→狂風血輪」連按與「輕重交替」死神舞步',
    combos: [
      { input: 'C1 (強 → 強)', name: '血鎖聚怪 → 狂風血輪', desc: '強力渦流拉近敵群後直接旋轉收割震暈' },
      { input: 'C2 (輕 → 強)', name: '猩紅昇龍上撩', desc: '大範圍血弧挑空並回復HP' },
      { input: '交替 (輕→重→輕→重)', name: '幽影瞬步處決', desc: '紅霧瞬移穿過背後十字斬' },
      { input: 'C5 (輕×4 → 強)', name: '血月降臨', desc: '高躍巨型血月斬擊大量回血' },
    ],
  },
  starlight_bow: {
    id: 'starlight_bow',
    name: '星辰獵月弓',
    styleTag: '走射狙擊箭雨',
    skillName: '流星箭雨',
    skillCooldown: 6.5,
    unlockCost: 150,
    themeColor: 0xfacc15,
    mechanicTip: '輕攻全速移動走射不減速，強攻可從五連散射一氣呵成轉狙擊與箭雨',
    combos: [
      { input: 'C1 (強 → 強 → 強)', name: '散射退敵 → 狙擊 → 箭雨', desc: '五連散射後跳，接高穿狙擊與流星箭雨' },
      { input: 'C2 (輕 → 強)', name: '穿雲破甲狙擊', desc: '射出極速高穿透青藍破甲光矢' },
      { input: 'C3 (輕×2 → 強)', name: '騰空流星箭雨', desc: '後空翻躍起降下密集箭雨' },
      { input: 'C5 (輕×4 → 強)', name: '日蝕軌道光砲', desc: '最高滯空轟出毀滅光束砲' },
    ],
  },
  katana: {
    id: 'katana',
    name: '緋紅太刀',
    styleTag: '三段居合破防',
    skillName: '居合連續閃斬',
    skillCooldown: 5.5,
    unlockCost: 0,
    themeColor: 0xe11d48,
    mechanicTip: '高暴擊＋極速3段居合推進！一閃可追擊二連拔刀閃，輕鬆打斷敵人前搖與破盾',
    combos: [
      { input: 'L1~L3 (輕)', name: '居合踏前連斬', desc: '三段俐落居合推進，L3極速穿身繞背破盾' },
      { input: 'C1 (強 → 強)', name: '納刀一閃 → 殘心逆閃', desc: '突進打斷前搖後追擊紅蓮劍氣二連閃' },
      { input: 'C3 (輕×2 → 強)', name: '櫻裂破盾震暈居合', desc: '超高破防擊潰持盾與精英架勢' },
      { input: 'C4 (輕×3 → 強 → 強)', name: '疾風轟飛 → 緋月次元斬', desc: '360°橫掃後再接無敵穿身次元切裂' },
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
