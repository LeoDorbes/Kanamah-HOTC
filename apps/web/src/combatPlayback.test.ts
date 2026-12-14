import test from 'node:test';
import assert from 'node:assert/strict';
import { getClass, MONSTERS, type CombatActor, type CombatView, type MonsterType } from '@kanamah/protocol';
import { actorsAfterStep, combatSteps } from './combatPlayback.ts';

function player(hp: number, mp: number): CombatActor {
  return {
    id: 'mage', side: 'player', avatar: 'mage', name: 'Sélène', level: 1, hp, maxHp: 86, mp, maxMp: 10,
    stats: getClass('mage').stats, initiative: 9, guarded: false, connected: true,
  };
}

function monster(hp: number, monsterType: MonsterType = 'rampant'): CombatActor {
  const profile = MONSTERS[monsterType];
  return {
    id: 'snake', side: 'monster', monsterType, name: profile.name, level: 1, hp, maxHp: 46, mp: 0, maxMp: 0,
    stats: profile.stats, initiative: profile.initiative, guarded: false, connected: true,
  };
}

test('le client rejoue les actions dans l’ordre du bilan et associe la chute au coup fatal', () => {
  const combat: CombatView = {
    id: 'fight', turn: 1, phase: 'resolving', deadline: 0, outcome: 'defeat', revision: 1,
    actors: [player(0, 9), monster(14)],
    choices: { mage: { kind: 'firebolt', target: 'snake' } },
    events: [
      { kind: 'damage', source: 'mage', target: 'snake', amount: 32, text: 'Sélène attaque.' },
      { kind: 'damage', source: 'snake', target: 'mage', amount: 14, text: 'Rampant attaque.' },
      { kind: 'death', source: 'snake', target: 'mage', text: 'Sélène tombe.' },
    ],
  };
  const [fire, bite] = combatSteps(combat);
  assert.equal(fire.action, 'firebolt');
  assert.equal(bite.action, 'bite');
  assert.deepEqual(bite.events.map(event => event.kind), ['damage', 'death']);
  const final = new Map(combat.actors.map(actor => [actor.id, actor]));
  const afterFire = actorsAfterStep([player(3, 10), monster(46)], final, fire);
  assert.deepEqual(afterFire.map(actor => [actor.hp, actor.mp]), [[3, 9], [14, 0]]);
  const afterBite = actorsAfterStep(afterFire, final, bite);
  assert.deepEqual(afterBite.map(actor => actor.hp), [0, 14]);
});

test('une défense automatique reste une défense même si une action avait été choisie', () => {
  const combat: CombatView = {
    id: 'fight', turn: 1, phase: 'resolving', deadline: 0, outcome: '', revision: 1,
    actors: [player(86, 10), monster(46)],
    choices: { mage: { kind: 'firebolt', target: 'snake' } },
    events: [{ kind: 'guard', source: 'mage', text: 'Sélène se défend.' }],
  };
  const [step] = combatSteps(combat);
  assert.deepEqual([step.action, step.source, step.target], ['guard', 'mage', 'mage']);
});

test('le bilan d’un Spectre déclenche son effet magique propre', () => {
  const combat: CombatView = {
    id: 'fight', turn: 1, phase: 'resolving', deadline: 0, outcome: '', revision: 1,
    actors: [player(86, 10), monster(41, 'spectre')], choices: {},
    events: [{ kind: 'damage', source: 'snake', target: 'mage', amount: 10, text: 'Le Spectre attaque.' }],
  };
  assert.equal(combatSteps(combat)[0]?.action, 'wail');
});
