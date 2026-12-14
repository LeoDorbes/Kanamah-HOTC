import { ITEMS, type InventoryView } from './items.ts';
import { STAT_KEYS, type Stats } from './stats.ts';

type DamageType = 'physical' | 'ranged' | 'magic';
export type DamageEffect = { damageType: DamageType; power: number };
type Action = { name: string; cost: number; icon: string } & (
  | ({ effect: 'damage'; target: 'monster' } & DamageEffect)
  | { effect: 'heal'; target: 'player'; power: number }
  | { effect: 'guard'; target: 'self' }
);

export const ACTIONS = {
  attack: { name: 'Attaquer', cost: 0, icon: '001-Weapon01.png', effect: 'damage', target: 'monster', damageType: 'physical', power: 8 },
  strike: { name: 'Frappe héroïque', cost: 2, icon: '044-Skill01.png', effect: 'damage', target: 'monster', damageType: 'physical', power: 22 },
  shot: { name: 'Tir', cost: 0, icon: '005-Weapon05.png', effect: 'damage', target: 'monster', damageType: 'ranged', power: 8 },
  aimedShot: { name: 'Tir précis', cost: 2, icon: '045-Skill02.png', effect: 'damage', target: 'monster', damageType: 'ranged', power: 22 },
  spark: { name: 'Étincelle', cost: 0, icon: '047-Skill04.png', effect: 'damage', target: 'monster', damageType: 'magic', power: 8 },
  firebolt: { name: 'Trait de feu', cost: 2, icon: '048-Skill05.png', effect: 'damage', target: 'monster', damageType: 'magic', power: 22 },
  smite: { name: 'Châtiment', cost: 0, icon: '050-Skill07.png', effect: 'damage', target: 'monster', damageType: 'magic', power: 17 },
  heal: { name: 'Soin', cost: 2, icon: '021-Potion01.png', effect: 'heal', target: 'player', power: 12 },
  guard: { name: 'Défendre', cost: 0, icon: '009-Shield01.png', effect: 'guard', target: 'self' },
} as const satisfies Record<string, Action>;
export type ActionKind = keyof typeof ACTIONS;
export const ACTION_IDS = Object.keys(ACTIONS) as ActionKind[];

export const CLASSES = [
  { id: 'fighter', name: 'Guerrier', role: 'Mêlée et défense', file: '001-Fighter01.png', initiative: 7,
    stats: { robustness: 18, willpower: 4, strength: 10, intelligence: 3, precision: 4, defense: 5, concentration: 2 },
    levelStats: { robustness: 1, strength: 1 },
    actions: ['attack', 'strike', 'guard'] },
  { id: 'hunter', name: 'Archer', role: 'Tirs et initiative', file: '021-Hunter02.png', initiative: 14,
    stats: { robustness: 16, willpower: 5, strength: 5, intelligence: 3, precision: 10, defense: 3, concentration: 3 },
    levelStats: { precision: 1, willpower: 1 },
    actions: ['shot', 'aimedShot', 'guard'] },
  { id: 'mage', name: 'Mage', role: 'Dégâts magiques', file: '036-Mage04.png', initiative: 9,
    stats: { robustness: 14, willpower: 8, strength: 3, intelligence: 11, precision: 4, defense: 1, concentration: 5 },
    levelStats: { intelligence: 1, willpower: 1 },
    actions: ['spark', 'firebolt', 'guard'] },
  { id: 'cleric', name: 'Prêtre', role: 'Soins et soutien', file: '030-Cleric06.png', initiative: 11,
    stats: { robustness: 16, willpower: 7, strength: 4, intelligence: 8, precision: 3, defense: 2, concentration: 6 },
    levelStats: { intelligence: 1, concentration: 1 },
    actions: ['smite', 'heal', 'guard'] },
] as const satisfies readonly {
  id: string; name: string; role: string; file: string; initiative: number; stats: Stats;
  levelStats: Partial<Stats>;
  actions: readonly [ActionKind, ActionKind, 'guard'];
}[];
export type ClassId = typeof CLASSES[number]['id'];
export const CLASS_IDS = CLASSES.map(profile => profile.id);
export const getClass = (id: ClassId) => CLASSES.find(profile => profile.id === id)!;

export function characterStats(id: ClassId, level: number, equipment: InventoryView['equipment']): Stats {
  const profile = getClass(id);
  const stats: Stats = { ...profile.stats };
  const levelStats: Partial<Stats> = profile.levelStats;
  for (const stat of STAT_KEYS) stats[stat] += (levelStats[stat] ?? 0) * (level - 1);
  for (const item of Object.values(equipment)) {
    if (!item) continue;
    const bonuses: Partial<Stats> = ITEMS[item].bonuses;
    for (const stat of STAT_KEYS) stats[stat] += bonuses[stat] ?? 0;
  }
  return stats;
}

const attackStat = { physical: 'strength', ranged: 'precision', magic: 'intelligence' } as const;
export function combatDamage(source: Stats, target: Stats, {damageType, power}: DamageEffect, guarded: boolean): number {
  const resistance = damageType === 'magic' ? target.concentration : target.defense;
  const damage = Math.max(1, power + source[attackStat[damageType]] - resistance);
  return guarded ? Math.ceil(damage / 2) : damage;
}

export const healingPower = (source: Stats, power: number) => power + source.intelligence * 2;
