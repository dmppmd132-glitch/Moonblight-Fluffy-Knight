export interface TemperedBloodmoonConfig {
  id: 'tempered_bloodmoon';
  title: string;
  badgeText: string;
  subtitle: string;
  bossHpMult: number;
  bossDamageMult: number;
  bossAttackCooldownMult: number;
  bossWindupSpeedFactor: number;
  enemyHpMult: number;
  rareDropBoost: boolean;
  shardRewardMult: number;
  summaryBullets: readonly string[];
}

export const TEMPERED_BLOODMOON_CONFIG: TemperedBloodmoonConfig = {
  id: 'tempered_bloodmoon',
  title: '歷戰・血月',
  badgeText: '🩸 歷戰・血月',
  subtitle: 'BLOODMOON TEMPERED HUNT',
  bossHpMult: 1.28,
  bossDamageMult: 1.32,
  bossAttackCooldownMult: 0.72,
  bossWindupSpeedFactor: 0.9,
  enemyHpMult: 1.18,
  rareDropBoost: true,
  shardRewardMult: 1.4,
  summaryBullets: [
    '巨獸生命 +28% · 傷害 +32% · 攻勢頻率大幅加快',
    '部位破壞與討伐掉落稀有「蝕影龍尾 / 星核重甲殼」機率大幅提升，必掉額外素材',
    '關卡與試煉結算微光碎片總獎勵 +40%',
  ],
};

export function resolveTemperedStageStats(
  baseBossHpMult: number,
  baseBossDamageMult: number,
  baseEnemyHpMult: number,
  temperedEnabled: boolean
): {
  bossHpMult: number;
  bossDamageMult: number;
  bossAttackCooldownMult: number;
  enemyHpMult: number;
  rareDropBoost: boolean;
  shardRewardMult: number;
} {
  if (!temperedEnabled) {
    return {
      bossHpMult: baseBossHpMult,
      bossDamageMult: baseBossDamageMult,
      bossAttackCooldownMult: 1.0,
      enemyHpMult: baseEnemyHpMult,
      rareDropBoost: false,
      shardRewardMult: 1.0,
    };
  }

  return {
    bossHpMult: Math.round(baseBossHpMult * TEMPERED_BLOODMOON_CONFIG.bossHpMult * 100) / 100,
    bossDamageMult:
      Math.round(baseBossDamageMult * TEMPERED_BLOODMOON_CONFIG.bossDamageMult * 100) / 100,
    bossAttackCooldownMult: TEMPERED_BLOODMOON_CONFIG.bossAttackCooldownMult,
    enemyHpMult: Math.round(baseEnemyHpMult * TEMPERED_BLOODMOON_CONFIG.enemyHpMult * 100) / 100,
    rareDropBoost: true,
    shardRewardMult: TEMPERED_BLOODMOON_CONFIG.shardRewardMult,
  };
}
