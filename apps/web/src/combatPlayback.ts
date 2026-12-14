import { ACTIONS, MONSTERS, type ActionKind, type CombatActor, type CombatEvent, type CombatView, type MonsterAction } from '@kanamah/protocol';

type BattleAction = ActionKind | MonsterAction;
export type CombatStep = {
  action: BattleAction;
  source: string;
  target: string;
  events: CombatEvent[];
  amount?: number;
};

export function combatSteps(combat: CombatView): CombatStep[] {
  const steps: CombatStep[] = [];
  const actors = new Map(combat.actors.map(actor => [actor.id, actor]));
  for (const event of combat.events) {
    if (event.kind === 'death') {
      const previous = steps.at(-1);
      if (previous && previous.target === event.target) previous.events.push(event);
      continue;
    }

    const source = event.source && actors.get(event.source);
    if (!source) continue;
    const choice = combat.choices[source.id]?.kind;
    const target = event.target ?? (event.kind === 'guard' ? source.id : undefined);
    if (!target || !actors.has(target)) continue;
    let action: BattleAction;
    if (event.kind === 'guard') action = 'guard';
    else if (event.kind === 'heal') action = 'heal';
    else if (event.kind === 'damage') {
      action = source.side === 'monster' ? MONSTERS[source.monsterType].attack.id
        : choice && ACTIONS[choice].effect === 'damage' ? choice : 'attack';
    } else continue;
    steps.push({ action, source: source.id, target, events: [event], amount: event.amount });
  }
  return steps;
}

export function actorsAfterStep(actors: CombatActor[], final: Map<string, CombatActor>, step: CombatStep): CombatActor[] {
  return actors.map(actor => {
    let hp = actor.hp;
    if (actor.id === step.target) {
      for (const event of step.events) {
        if (event.kind === 'damage') hp = Math.max(0, hp - (event.amount ?? 0));
        if (event.kind === 'heal') hp = Math.min(actor.maxHp, hp + (event.amount ?? 0));
        if (event.kind === 'death') hp = 0;
      }
    }
    const acted = actor.id === step.source;
    const mp = acted ? final.get(actor.id)?.mp ?? actor.mp : actor.mp;
    return { ...actor, hp, mp, guarded: acted ? step.action === 'guard' : actor.guarded };
  });
}

export function combatActionLabel(action: BattleAction) {
  if (action === 'bite') return MONSTERS.rampant.attack.name;
  if (action === 'wail') return MONSTERS.spectre.attack.name;
  return ACTIONS[action].name;
}
export const combatStepMs = (count: number) => count >= 5 ? 420 : count >= 3 ? 530 : 620;

const animation = (file: string, rows: number, frames: number[]) => ({ file, rows, frames });
export const COMBAT_ANIMATIONS: Record<BattleAction, ReturnType<typeof animation>> = {
  attack: animation('006-Weapon01.png', 4, [1, 2, 3, 4]),
  strike: animation('003-Attack01.png', 2, [5, 6, 7, 8, 2]),
  shot: animation('010-Weapon05.png', 3, [0, 2, 3, 4]),
  aimedShot: animation('010-Weapon05.png', 3, [0, 2, 3, 8, 4]),
  spark: animation('017-Thunder01.png', 2, [2, 3, 4, 5]),
  firebolt: animation('015-Fire01.png', 2, [0, 1, 2, 3]),
  smite: animation('021-Light01.png', 3, [11, 12, 13, 14]),
  heal: animation('012-Heal01.png', 1, [1, 2, 3]),
  guard: animation('026-Support03.png', 1, [0, 1, 2, 3]),
  bite: animation('003-Attack01.png', 2, [0, 1, 3, 4]),
  wail: animation('022-Darkness01.png', 3, [0, 1, 2, 3, 4, 5]),
};
