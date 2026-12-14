export const STAT_LABELS = {
  robustness: 'Robustesse',
  willpower: 'Volonté',
  strength: 'Force',
  intelligence: 'Intelligence',
  precision: 'Précision',
  defense: 'Défense',
  concentration: 'Concentration',
} as const;

export type Stat = keyof typeof STAT_LABELS;
export type Stats = Record<Stat, number>;
export const STAT_KEYS = Object.keys(STAT_LABELS) as Stat[];

export const maximumHp = (stats: Stats) => 16 + 5 * stats.robustness;
export const maximumMp = (stats: Stats) => 2 + stats.willpower;
