import type { DamageEffect } from './combat.ts';
import { MAX_PLAYER_LEVEL } from './progression.ts';
import { STAT_KEYS, type Stats } from './stats.ts';

type MonsterProfile = {
  name: string;
  battler: string;
  worldSheet: { frameWidth: number; frameHeight: number } | null;
  mapScale: number;
  xpReward: number;
  initiative: number;
  stats: Stats;
  growth: Partial<Stats>;
  lateGrowth: Partial<Stats>;
  attack: DamageEffect & { id: string; name: string };
};

export const MONSTERS = {
  rampant: {
    name: 'Rampant', battler: '055-Snake01.png', worldSheet: { frameWidth: 64, frameHeight: 48 }, mapScale: .7,
    xpReward: 100, initiative: 8,
    stats: { robustness: 6, willpower: 0, strength: 5, intelligence: 0, precision: 0, defense: 2, concentration: 1 },
    growth: { robustness: 1.15, strength: .11, defense: .15, concentration: .06 },
    lateGrowth: { strength: .4 },
    attack: { id: 'bite', name: 'Morsure', damageType: 'physical', power: 10 },
  },
  spectre: {
    name: 'Spectre', battler: '051-Undead01.png', worldSheet: null, mapScale: .35,
    xpReward: 100, initiative: 11,
    stats: { robustness: 5, willpower: 0, strength: 1, intelligence: 9, precision: 0, defense: 1, concentration: 3 },
    growth: { robustness: 1.07, intelligence: .11, defense: .10, concentration: .16 },
    lateGrowth: { intelligence: .45 },
    attack: { id: 'wail', name: 'Gémissement spectral', damageType: 'magic', power: 6 },
  },
} as const satisfies Record<string, MonsterProfile>;

export type MonsterType = keyof typeof MONSTERS;
export type MonsterAction = typeof MONSTERS[MonsterType]['attack']['id'];

const minute = 60_000;
export const MONSTER_PROGRESSION = {
  level60AtMs: 120 * minute,
  spectreAfterMs: 15 * minute,
  spectreChance: .25,
} as const;

export function monsterLevelAt(elapsedMs: number): number {
  return 1 + Math.floor(Math.max(0, elapsedMs) * 59 / MONSTER_PROGRESSION.level60AtMs);
}

export function monsterStatsAt(type: MonsterType, level: number): Stats {
  const profile: MonsterProfile = MONSTERS[type];
  const levelsBeforeCap = Math.min(level, MAX_PLAYER_LEVEL) - 1;
  const levelsAfterCap = Math.max(0, level - MAX_PLAYER_LEVEL);
  const scaled: Stats = { ...profile.stats };
  for (const stat of STAT_KEYS) {
    const growth = profile.growth[stat] ?? 0;
    const lateGrowth = profile.lateGrowth[stat] ?? growth;
    scaled[stat] += Math.floor(growth * levelsBeforeCap + lateGrowth * levelsAfterCap);
  }
  return scaled;
}
