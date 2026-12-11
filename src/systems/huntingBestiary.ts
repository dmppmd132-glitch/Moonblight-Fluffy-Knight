import type { BossType } from '../game/boss';
import type { WeaponId } from '../game/weapons';
import type { HuntingMaterialId } from './bossHunt';

export interface BossBestiaryRecord {
  kills: number;
  tailSevers: number;
  armorShatters: number;
}

export interface BestiaryState {
  bossRecords: Record<BossType, BossBestiaryRecord>;
  weaponSorties: Record<WeaponId, number>;
  temperedVictories: number;
  claimedMilestones: string[];
}

export interface BestiaryBossCatalogEntry {
  bossType: BossType;
  name: string;
  subtitle: string;
  habitat: string;
  weaknessTip: string;
  accentHex: string;
}

export const BESTIARY_BOSS_ORDER: readonly BossType[] = [
  'warden',
  'direwolf',
  'executioner',
] as const;

export const BESTIARY_BOSS_CATALOG: Record<BossType, BestiaryBossCatalogEntry> = {
  warden: {
    bossType: 'warden',
    name: '星核岩龍・月蝕守衛',
    subtitle: 'STARCORE ROCK DRAGON',
    habitat: '月蝕遺跡 · 聖壇高台',
    weaknessTip: '繞背攻擊龍尾可快速累積斬斷值；二階段需先擊碎雙側共鳴晶石破盾。',
    accentHex: '#38bdf8',
  },
  direwolf: {
    bossType: 'direwolf',
    name: '霜月巨狼・寒魄獵手',
    subtitle: 'FROSTMOON DIREWOLF',
    habitat: '腐沼血門前哨 · 寒霜壇場',
    weaknessTip: '前撲與震波蓄力期間閃出破招光芒，以閃避跳砍或重擊可直接打斷。',
    accentHex: '#7dd3fc',
  },
  executioner: {
    bossType: 'executioner',
    name: '幽冥骸骨巨像・冥界守衛',
    subtitle: 'NETHERBONE COLOSSUS',
    habitat: '天穹浮空遺跡 · 終焉聖壇',
    weaknessTip: '高舉雙刃處刑巨斧時為最大打斷契機；斷尾後橫掃會陷入失衡破綻。',
    accentHex: '#2dd4bf',
  },
};

export interface BestiaryMilestoneReward {
  shards: number;
  materials?: Partial<Record<HuntingMaterialId, number>>;
}

export interface BestiaryMilestone {
  id: string;
  title: string;
  description: string;
  target: number;
  getProgress: (state: BestiaryState) => number;
  reward: BestiaryMilestoneReward;
}

function totalBossKills(state: BestiaryState): number {
  return (
    state.bossRecords.warden.kills +
    state.bossRecords.direwolf.kills +
    state.bossRecords.executioner.kills
  );
}

function totalTailSevers(state: BestiaryState): number {
  return (
    state.bossRecords.warden.tailSevers +
    state.bossRecords.direwolf.tailSevers +
    state.bossRecords.executioner.tailSevers
  );
}

function totalArmorShatters(state: BestiaryState): number {
  return (
    state.bossRecords.warden.armorShatters +
    state.bossRecords.direwolf.armorShatters +
    state.bossRecords.executioner.armorShatters
  );
}

function distinctWeaponsUsed(state: BestiaryState): number {
  let count = 0;
  for (const val of Object.values(state.weaponSorties)) {
    if (val > 0) count += 1;
  }
  return count;
}

function totalWeaponSorties(state: BestiaryState): number {
  let sum = 0;
  for (const val of Object.values(state.weaponSorties)) {
    sum += val;
  }
  return sum;
}

export const BESTIARY_MILESTONES: readonly BestiaryMilestone[] = [
  {
    id: 'first_giant_hunt',
    title: '初獵月蝕巨獸',
    description: '累計討伐任意巨獸首領 1 次',
    target: 1,
    getProgress: totalBossKills,
    reward: {
      shards: 45,
      materials: { obsidian_broken_horn: 1 },
    },
  },
  {
    id: 'tail_cutter_3',
    title: '斷尾行家',
    description: '累計斬斷巨獸尾節 3 次',
    target: 3,
    getProgress: totalTailSevers,
    reward: {
      shards: 65,
      materials: { eclipse_dragon_tail: 1, obsidian_broken_horn: 1 },
    },
  },
  {
    id: 'armor_breaker_3',
    title: '碎甲重錘手',
    description: '累計粉碎巨獸星核／霜骨甲殼 3 次',
    target: 3,
    getProgress: totalArmorShatters,
    reward: {
      shards: 65,
      materials: { starcore_carapace: 1, shattered_crystal_core: 1 },
    },
  },
  {
    id: 'giant_slayer_6',
    title: '老練巨獸獵人',
    description: '累計討伐巨獸首領 6 次',
    target: 6,
    getProgress: totalBossKills,
    reward: {
      shards: 110,
      materials: { eclipse_dragon_tail: 1, starcore_carapace: 1 },
    },
  },
  {
    id: 'weapon_adept_3',
    title: '百兵試煉者',
    description: '使用至少 3 把不同武器完成討伐或試煉',
    target: 3,
    getProgress: distinctWeaponsUsed,
    reward: {
      shards: 80,
      materials: { obsidian_broken_horn: 2, shattered_crystal_core: 2 },
    },
  },
  {
    id: 'weapon_master_10',
    title: '月蝕全武器大師',
    description: '各兵器累計出戰勝場達 10 次',
    target: 10,
    getProgress: totalWeaponSorties,
    reward: {
      shards: 150,
      materials: { eclipse_dragon_tail: 2, starcore_carapace: 2 },
    },
  },
  {
    id: 'bloodmoon_conqueror',
    title: '血月歷戰征服者',
    description: '在「歷戰・血月」模式下累計贏得 2 次首領討伐／試煉',
    target: 2,
    getProgress: (state) => state.temperedVictories,
    reward: {
      shards: 180,
      materials: { eclipse_dragon_tail: 2, starcore_carapace: 2 },
    },
  },
];

const DEFAULT_WEAPON_SORTIES: Record<WeaponId, number> = {
  greatsword: 0,
  twinblades: 0,
  moon_staff: 0,
  blood_scythe: 0,
  starlight_bow: 0,
  katana: 0,
};

export function createEmptyBestiaryState(): BestiaryState {
  return {
    bossRecords: {
      warden: { kills: 0, tailSevers: 0, armorShatters: 0 },
      direwolf: { kills: 0, tailSevers: 0, armorShatters: 0 },
      executioner: { kills: 0, tailSevers: 0, armorShatters: 0 },
    },
    weaponSorties: { ...DEFAULT_WEAPON_SORTIES },
    temperedVictories: 0,
    claimedMilestones: [],
  };
}

function clampCount(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(0, Math.min(99999, Math.floor(val)))
    : 0;
}

export function normalizeBestiaryState(raw: unknown): BestiaryState {
  const out = createEmptyBestiaryState();
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Partial<BestiaryState>;

  if (obj.bossRecords && typeof obj.bossRecords === 'object') {
    for (const bossType of BESTIARY_BOSS_ORDER) {
      const rec = (obj.bossRecords as Record<string, unknown>)[bossType];
      if (rec && typeof rec === 'object') {
        const r = rec as Partial<BossBestiaryRecord>;
        out.bossRecords[bossType] = {
          kills: clampCount(r.kills),
          tailSevers: clampCount(r.tailSevers),
          armorShatters: clampCount(r.armorShatters),
        };
      }
    }
  }

  if (obj.weaponSorties && typeof obj.weaponSorties === 'object') {
    const rawSorties = obj.weaponSorties as Record<string, unknown>;
    for (const weaponId of Object.keys(DEFAULT_WEAPON_SORTIES) as WeaponId[]) {
      out.weaponSorties[weaponId] = clampCount(rawSorties[weaponId]);
    }
  }

  out.temperedVictories = clampCount(obj.temperedVictories);

  if (Array.isArray(obj.claimedMilestones)) {
    const validIds = new Set(BESTIARY_MILESTONES.map((m) => m.id));
    const claimedSet = new Set<string>();
    for (const id of obj.claimedMilestones) {
      if (typeof id === 'string' && validIds.has(id)) {
        claimedSet.add(id);
      }
    }
    out.claimedMilestones = Array.from(claimedSet);
  }

  return out;
}

export interface BestiaryEncounterInput {
  bossType: BossType;
  kills?: number;
  tailSevers?: number;
  armorShatters?: number;
}

export interface BestiaryRunUpdateInput {
  weaponId?: WeaponId;
  countWeaponSortie?: boolean;
  temperedVictory?: boolean;
  encounters?: readonly BestiaryEncounterInput[];
}

export function applyBestiaryRunUpdate(
  current: BestiaryState,
  input: BestiaryRunUpdateInput
): BestiaryState {
  const next = normalizeBestiaryState(current);

  if (input.encounters && input.encounters.length > 0) {
    for (let i = 0; i < input.encounters.length; i++) {
      const enc = input.encounters[i];
      const rec = next.bossRecords[enc.bossType];
      if (!rec) continue;
      rec.kills += Math.max(0, Math.floor(enc.kills ?? 0));
      rec.tailSevers += Math.max(0, Math.floor(enc.tailSevers ?? 0));
      rec.armorShatters += Math.max(0, Math.floor(enc.armorShatters ?? 0));
    }
  }

  if (input.weaponId && input.countWeaponSortie && input.weaponId in next.weaponSorties) {
    next.weaponSorties[input.weaponId] += 1;
  }

  if (input.temperedVictory) {
    next.temperedVictories += 1;
  }

  return next;
}

export function getClaimableBestiaryMilestoneCount(state: BestiaryState): number {
  let count = 0;
  for (let i = 0; i < BESTIARY_MILESTONES.length; i++) {
    const m = BESTIARY_MILESTONES[i];
    if (!state.claimedMilestones.includes(m.id) && m.getProgress(state) >= m.target) {
      count += 1;
    }
  }
  return count;
}
