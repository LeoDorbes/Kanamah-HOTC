import test from 'node:test';
import assert from 'node:assert/strict';
import { Colony, type GameOptions } from './game.ts';
import { COLONY_SERVICES, COLONY_WALLS, EQUIPMENT_SLOTS, HEART_POSITION, INVENTORY, ITEMS, MONSTERS, RULES, SURVIVAL, CommandSchema, distance, equipmentSlotFor, maximumHp, monsterLevelAt, monsterSpawnZones, monsterStatsAt, walkable, xpForNextLevel, type ClassId, type Command, type ItemDestination, type ItemLocation, type MonsterType } from '@kanamah/protocol';
import { clearPath, findPath } from './movement.ts';
import { phaseAt, spawnCreditBetween, spawnRatePerMs } from './survival.ts';

let commandSequence=0;
const command=(game:Colony,id:string,value:Record<string,unknown>)=>game.command(id,{...value,commandId:`test-${++commandSequence}`} as Command);
function playing(players: number | readonly ClassId[] = 2, options: GameOptions = { survival: { preparationMs: 0, maxActiveMonsters: 0 } }){
  const game=new Colony('TEST',100_000,options);
  const classes = typeof players === 'number' ? Array.from({ length: players }, () => 'fighter' as const) : players;
  classes.forEach((classId, i) => game.addPlayer(`p${i}`, `Joueur ${i}`, classId));
  for(const p of game.players.values())command(game,p.id,{type:'ready',ready:true});
  assert.equal(command(game,'p0',{type:'start'}).ok,true);
  for(const p of game.players.values())command(game,p.id,{type:'loaded'});
  game.tick(game.now);
  return game;
}
const nearHeart = (dx: number, dy: number) => ({x: HEART_POSITION.x + dx, y: HEART_POSITION.y + dy});
function putMonster(game: Colony, id: string, dx: number, dy: number, xpReward?: number, type: MonsterType = 'rampant') {
  const hp = maximumHp(MONSTERS[type].stats);
  const monster = {
    id, ...nearHeart(dx, dy), type, level: 1, xpReward: xpReward ?? MONSTERS[type].xpReward,
    hp, maxHp: hp, moveAfter: game.now, nextAttackAt: game.now,
  };
  game.monsters.set(id, monster);
  return monster;
}
function encounter(game: Colony, xpReward?: number) {
  const monster = putMonster(game, 'm0', -4.5, 3.5, xpReward);
  for (const p of game.players.values()) Object.assign(p, nearHeart(-4.5, 4.5));
  return game.engage(game.players.get('p0')!,monster);
}
test('64 places de partie, départ commun et refus du 65e joueur',()=>{
  const game=playing(64);assert.equal(game.phase,'playing');assert.equal(game.players.size,64);
  const starts = [...game.players.values()];
  assert.ok(starts.every(p => walkable(p.x, p.y)));
  assert.equal(new Set(starts.map(p => `${p.x},${p.y}`)).size, 64);
  assert.throws(()=>game.addPlayer('extra','Extra','fighter'));
});

test('chaque joueur commence avec un exemplaire des sept types et huit emplacements d’équipement', () => {
  const game = playing();
  const inventory = game.inventoryFor('p0')!;
  assert.equal(inventory.cells.length, INVENTORY.capacity);
  const types = inventory.cells.flatMap(item => item ? [ITEMS[item].type] : []);
  assert.equal(types.length, 7);
  assert.equal(new Set(types).size, 7);
  assert.equal(EQUIPMENT_SLOTS.filter(slot => slot.type === 'ring').length, 2);
  assert.deepEqual(Object.values(inventory.equipment), Array(8).fill(null));
  assert.deepEqual(game.inventoryFor('p1'), inventory);
  assert.equal('inventory' in game.world().players.p0, false);
});

test('on peut ranger, équiper et retirer des objets sans contourner les emplacements ou la capacité', () => {
  const game = playing();
  const inventory = () => game.inventoryFor('p0')!;
  const bag = (index: number) => ({area:'bag', index} as const);
  const gear = (slot: 'ring1' | 'ring2' | 'hat' | 'weapon') => ({area:'equipment', slot} as const);
  const move = (from: ItemLocation, to: ItemDestination, revision = inventory().revision) =>
    command(game, 'p0', {type: 'transferItem', from, to, revision});

  assert.equal(move(bag(1), gear('hat')).ok, false);
  assert.equal(inventory().revision, 0);
  assert.equal(move(bag(1), gear('ring1')).ok, true);
  assert.equal(inventory().equipment.ring1, 'band');
  assert.equal(inventory().cells[1], null);
  assert.equal(move(gear('ring1'), gear('ring2')).ok, true);
  assert.equal(inventory().equipment.ring2, 'band');
  assert.equal(move(gear('ring2'), bag(0)).ok, false);
  assert.equal(move(gear('ring2'), bag(12)).ok, true);
  assert.equal(inventory().cells[12], 'band');
  assert.equal(inventory().equipment.ring2, null);
  assert.equal(move(bag(12), bag(0)).ok, true);
  assert.equal(inventory().cells[0], 'band');
  assert.equal(inventory().cells[12], 'pendant');
  assert.equal(move(bag(0), gear('ring1'), 0).ok, false);
  assert.deepEqual(game.inventoryFor('p1')?.cells.slice(0, 2), ['pendant', 'band']);
  assert.equal(CommandSchema.safeParse({ commandId:'outside', type:'transferItem', from:bag(0), to:bag(INVENTORY.capacity), revision:0 }).success, false);
});

test('équiper un anneau privilégie une case libre puis respecte le choix du joueur', () => {
  const inventory = playing(1).inventoryFor('p0')!;
  assert.equal(equipmentSlotFor(inventory, 'band', 'ring2'), 'ring1');
  inventory.equipment.ring1 = 'band';
  assert.equal(equipmentSlotFor(inventory, 'band', 'ring1'), 'ring2');
  inventory.equipment.ring2 = 'band';
  assert.equal(equipmentSlotFor(inventory, 'band'), 'ring1');
  assert.equal(equipmentSlotFor(inventory, 'band', 'ring2'), 'ring2');
  assert.equal(equipmentSlotFor(inventory, 'sword', 'ring2'), 'weapon');
});

test('équiper depuis un sac plein libère la case où la pièce pourra être rangée', () => {
  const game = playing(1);
  const player = game.players.get('p0')!;
  for (let index = 7; index < INVENTORY.capacity; index++) player.inventory.cells[index] = 'band';
  const inventory = () => game.inventoryFor(player.id)!;
  assert.equal(inventory().cells.indexOf(null), -1);
  const bag = {area: 'bag', index: 6};
  const gear = {area: 'equipment', slot: equipmentSlotFor(inventory(), 'sword')};

  assert.equal(command(game, player.id, {type: 'transferItem', from: bag, to: gear, revision: 0}).ok, true);
  assert.equal(inventory().equipment.weapon, 'sword');
  assert.equal(inventory().cells.indexOf(null), 6);
  assert.equal(command(game, player.id, {type: 'transferItem', from: gear, to: bag, revision: 1}).ok, true);
  assert.equal(inventory().equipment.weapon, null);
  assert.equal(inventory().cells[6], 'sword');
  assert.equal(inventory().cells.indexOf(null), -1);
});

test('jeter un objet ne retire que la source choisie et l’inventaire survit à la réapparition', () => {
  const game = playing();
  const player = game.players.get('p0')!;
  const from = {area:'bag', index:0} as const;
  const c: Command = {commandId:'discard-once', type:'transferItem', from, to:{area:'discard'}, revision:0};
  assert.equal(game.command(player.id, c).ok, true);
  assert.equal(game.command(player.id, c).ok, true);
  const after = game.inventoryFor(player.id)!;
  assert.equal(after.revision, 1);
  assert.deepEqual(after.cells.slice(0, 2), [null, 'band']);
  encounter(game);
  assert.equal(command(game, player.id, {type:'transferItem', from:{area:'bag', index:1}, to:{area:'discard'}, revision:1}).ok, false);
  game.die(player);
  game.tick(player.respawnAt);
  assert.deepEqual(game.inventoryFor(player.id), after);
});
test('le lancement attend le chargement de chaque participant',()=>{
  const g=new Colony('TEST',0);g.addPlayer('a','Alice','fighter');g.addPlayer('b','Bob','mage');
  command(g,'a',{type:'ready',ready:true});command(g,'b',{type:'ready',ready:true});command(g,'a',{type:'start'});
  command(g,'a',{type:'loaded'});assert.equal(g.phase,'loading');command(g,'b',{type:'loaded'});assert.equal(g.phase,'playing');
});
test('six places de combat et refus d’un septième sans transfert',()=>{
  const g=playing(8),f=encounter(g);
  for(let i=1;i<=5;i++)assert.equal(command(g,`p${i}`,{type:'join',combatId:f.id}).ok,true);
  assert.equal(command(g,'p6',{type:'join',combatId:f.id}).ok,false);
  assert.equal(g.players.get('p6')!.context,'world');assert.equal(f.actors.filter(a=>a.side==='player').length,6);
});
test('la proximité et l’appartenance au combat sont contrôlées',()=>{
  const g=playing(2),f=encounter(g);g.players.get('p1')!.x=1;
  assert.equal(command(g,'p1',{type:'join',combatId:f.id}).ok,false);
  assert.equal(command(g,'p1',{type:'act',combatId:f.id,turn:1,kind:'attack',target:f.actors[0].id}).ok,false);
});
test('20 secondes, clôture unique et refus d’une action expirée',()=>{
  const g=playing(),f=encounter(g);assert.equal(f.deadline-g.now,20_000);
  g.tick(f.deadline);assert.equal(f.phase,'resolving');const events=structuredClone(f.events);
  assert.equal(command(g,'p0',{type:'act',combatId:f.id,turn:1,kind:'attack',target:'m0'}).ok,false);
  g.tick(g.now+1);assert.deepEqual(f.events,events);
});
test('une retransmission n’exécute pas deux fois l’action',()=>{
  const g=playing(),f=encounter(g);const target=f.actors.find(a=>a.side==='monster')!;
  const c={type:'act',combatId:f.id,turn:1,kind:'strike',target:target.id,commandId:'same-command'} as Command;
  const first=g.command('p0',c),hp=target.hp;assert.equal(first.ok,true);
  assert.deepEqual(g.command('p0',c),first);assert.equal(target.hp,hp);
});
test('initiative : un acteur vaincu avant son action n’agit pas',()=>{
  const g=playing(),f=encounter(g),enemy=f.actors.find(a=>a.side==='monster')!;
  enemy.hp=1;f.actors.sort((a,b)=>a.side==='player'?-1:1);
  const hp=g.players.get('p0')!.hp;command(g,'p0',{type:'act',combatId:f.id,turn:1,kind:'attack',target:enemy.id});
  assert.equal(g.players.get('p0')!.hp,hp);assert.equal(f.outcome,'victory');
});
test('respawn : 15, 30, 45 secondes, sans double comptage',()=>{
  const g=playing(),p=g.players.get('p0')!;
  for(let death=1;death<=3;death++){
    const now=g.now;g.die(p);g.die(p);assert.equal(p.deaths,death);assert.equal(p.respawnAt,now+death*15_000);
    g.tick(p.respawnAt-1);assert.equal(p.context,'respawning');g.tick(p.respawnAt);assert.equal(p.context,'world');assert.equal(p.hp,p.maxHp);
    assert.equal(p.mp,p.maxMp);
  }
});
test('une fin collective empêche le respawn tardif',()=>{
  const g=playing(),p=g.players.get('p0')!;g.die(p);const deadline=p.respawnAt;g.heartHp=0;g.tick(g.now);g.tick(deadline+1);assert.equal(g.phase,'defeat');assert.equal(p.hp,0);
});
test('les combats ont des échéances indépendantes',()=>{
  const g=playing(2),a=encounter(g);g.tick(g.now+4000);
  const b=g.engage(g.players.get('p1')!,putMonster(g,'m1',5.5,3.5));
  g.tick(a.deadline);assert.equal(a.phase,'resolving');assert.equal(b.phase,'planning');
});
test('les monstres libres marchent vers le cœur et lui infligent des dégâts',()=>{
  const g=playing();for(const p of g.players.values()){p.x=3;p.y=3;}
  putMonster(g,'near',0,3.5);
  g.tick(g.now+1);const afterHit=g.heartHp;
  assert.equal(afterHit,RULES.heartHp-SURVIVAL.monsterHeartDamage);
  g.tick(g.now+100);assert.equal(g.heartHp,afterHit);
});
test('les messages non conformes sont refusés à l’exécution',()=>{
  assert.equal(CommandSchema.safeParse({type:'move',commandId:'x',x:NaN,y:0}).success,false);
  assert.equal(CommandSchema.safeParse({type:'act',commandId:'x',turn:-1,combatId:'c',kind:'kill',target:'p0'}).success,false);
});
test('six joueurs résolvent le même tour et reviennent sur la carte après victoire',()=>{
  const g=playing(6),f=encounter(g),enemy=f.actors.find(a=>a.side==='monster')!;
  for(let i=1;i<6;i++)command(g,`p${i}`,{type:'join',combatId:f.id});
  for(let i=0;i<6;i++)assert.equal(command(g,`p${i}`,{type:'act',combatId:f.id,turn:1,kind:'attack',target:enemy.id}).ok,true);
  assert.equal(f.outcome,'victory');
  const rewards = Object.values(f.rewards ?? {});
  assert.deepEqual(rewards.map(reward => reward.xp), [20.84, 20.84, 20.83, 20.83, 20.83, 20.83]);
  assert.equal(rewards.reduce((total, reward) => total + Math.round(reward.bonusXp * 100), 0), 2_500);
  g.tick(g.now+4000);
  assert.equal(g.combats.has(f.id),false);assert.ok([...g.players.values()].every(p=>p.context==='world'));
  assert.equal([...g.players.values()].reduce((total, player) => total + Math.round(player.xp * 100), 0), 12_500);
});
test('un personnage réapparu peut rejoindre son ancien combat sans acteur dupliqué',()=>{
  const g=playing(2),f=encounter(g);g.monsters.clear();command(g,'p1',{type:'join',combatId:f.id});
  for(const a of f.actors.filter(a=>a.side==='player'))a.hp=1;
  f.actors.sort((a,b)=>a.side==='monster'?-1:b.side==='monster'?1:0);
  command(g,'p0',{type:'act',combatId:f.id,turn:1,kind:'guard',target:'p0'});
  command(g,'p1',{type:'act',combatId:f.id,turn:1,kind:'guard',target:'p1'});
  const dead=[...g.players.values()].find(p=>p.context==='respawning')!;assert.ok(dead);
  g.tick(dead.respawnAt);dead.x=f.x;dead.y=f.y+1;
  assert.equal(command(g,dead.id,{type:'join',combatId:f.id}).ok,true);
  assert.equal(f.actors.filter(a=>a.id===dead.id).length,1);
});

test('un joueur tombé reçoit le bilan du tour fatal et uniquement celui-ci', () => {
  const game = playing(2);
  const fight = encounter(game);
  assert.equal(command(game, 'p1', {type: 'join', combatId: fight.id}).ok, true);
  for (const actor of fight.actors) {
    if (actor.side === 'player') actor.hp = 1;
  }
  game.tick(fight.deadline);
  const dead = [...game.players.values()].find(player => player.context === 'respawning')!;
  assert.ok(dead);
  const result = game.combatFor(dead.id);
  assert.equal(result?.phase, 'resolving');
  assert.ok(result?.events.some(event => event.kind === 'death' && event.target === dead.id));
  assert.equal(result?.outcome, '');

  game.tick(game.now + 4_000);
  assert.equal(game.combatFor(dead.id), null);
  game.tick(fight.deadline);
  assert.equal(fight.turn, 2);
  assert.equal(fight.phase, 'resolving');
  assert.equal(game.combatFor(dead.id), null);
});

for (const [level, turns] of [[1, 2], [60, 5]] as const) {
  for (const type of ['rampant', 'spectre'] as const) {
    test(`${MONSTERS[type].name} de niveau ${level} vaincu en ${turns} tours par chaque classe en solo`, () => {
      for (const [classId, kind] of [
        ['fighter', 'strike'], ['hunter', 'aimedShot'], ['mage', 'firebolt'], ['cleric', 'smite'],
      ] as const) {
        for (const equipped of [false, true]) {
          const game = level === 1 ? playing([classId]) : playing([classId], {
            debug: true, debugStartMinute: 120, survival: { maxActiveMonsters: 0 },
          });
          const player = game.players.get('p0')!;
          const monster = level === 1 ? putMonster(game, 'enemy', -4.5, 3.5, undefined, type)
            : [...game.monsters.values()].find(monster => monster.type === type)!;
          const scenario = `${classId} ${equipped ? 'avec' : 'sans'} équipement`;
          assert.equal(player.level, level, scenario);
          assert.equal(monster.level, level, scenario);
          if (equipped) {
            const inventory = game.inventoryFor(player.id)!;
            inventory.cells.forEach((item, index) => {
              if (!item) return;
              const slot = equipmentSlotFor(inventory, item);
              assert.equal(command(game, player.id, {
                type: 'transferItem', from: {area: 'bag', index}, to: {area: 'equipment', slot},
                revision: player.inventory.revision,
              }).ok, true, scenario);
            });
            player.hp = player.maxHp;
            player.mp = player.maxMp;
          }

          const fight = game.engage(player, monster);
          for (let turn = 1; turn <= turns; turn++) {
            assert.equal(command(game, player.id, {type: 'act', combatId: fight.id, turn, kind, target: monster.id}).ok, true, scenario);
            assert.equal(fight.outcome, turn === turns ? 'victory' : '', `${scenario}, tour ${turn}`);
            if (turn < turns) game.tick(fight.resolveAt);
          }
        }
      }
    });
  }
}

test('les apparitions gardent leur niveau et le Spectre entre dans la rotation à 15 minutes', () => {
  const halfHour = 30 * 60_000;
  assert.deepEqual([0, halfHour / 2, halfHour, 120 * 60_000 - 1, 120 * 60_000, 150 * 60_000].map(monsterLevelAt),
    [1, 8, 15, 59, 60, 74]);
  const settings = { preparationMs: 0, baseSpawnIntervalPerPlayerMs: 1_000, firstSpawnIntervalFraction: 1, spawnJitter: 0 };
  const game = playing(1, { survival: settings, random: () => .1 });
  game.tick(game.startedAt + 15 * 60_000 - 1);
  const first = [...game.monsters.values()][0];
  assert.equal(first?.type, 'rampant');
  assert.equal(first?.level, 8);

  game.tick(game.startedAt + halfHour);
  assert.equal(game.monsters.get(first.id)?.level, 8);
  const spectre = [...game.monsters.values()].find(monster => monster.type === 'spectre')!;
  assert.equal(spectre?.level, 15);
  assert.ok(spectre.maxHp > maximumHp(MONSTERS.spectre.stats));

  const rampantRoll = playing(1, { survival: settings, random: () => .5 });
  rampantRoll.tick(rampantRoll.startedAt + halfHour);
  assert.equal([...rampantRoll.monsters.values()][0]?.type, 'rampant');
});

test('les paliers debug rapprochent les deux monstres et plafonnent le niveau du joueur', () => {
  for (const [minute, level] of [[15, 8], [30, 15], [120, 60], [150, 74]]) {
    const game = playing(1, { debug: true, debugStartMinute: minute, survival: { maxActiveMonsters: 0 } });
    const monsters = Object.values(game.world().monsters);
    assert.deepEqual(monsters.map(monster => monster.type), ['rampant', 'spectre']);
    assert.ok(monsters.every(monster => monster.level === level && walkable(monster.x, monster.y)));
    assert.equal(game.players.get('p0')?.level, Math.min(60, level));
    assert.equal(game.phaseEndsAt - game.startedAt, 10_000);
  }
  const normal = playing(1, { debugStartMinute: 120 });
  assert.equal(normal.players.get('p0')?.level, 1);
  assert.equal(normal.monsters.size, 0);
  assert.equal(normal.phaseEndsAt - normal.startedAt, 90_000);

  const late = playing(1, { debug: true, debugStartMinute: 30, survival: { maxActiveMonsters: 0 } });
  const spectre = [...late.monsters.values()].find(monster => monster.type === 'spectre')!;
  const player = late.players.get('p0')!;
  player.hp = 1;
  const fight = late.engage(player, spectre);
  assert.deepEqual(fight.actors.find(actor => actor.side === 'monster')?.stats, monsterStatsAt('spectre', 15));
  late.tick(fight.deadline);
  assert.equal(fight.outcome, 'defeat');
  late.tick(late.now + 4_000);
  const returned = late.monsters.get(spectre.id);
  assert.deepEqual([returned?.type, returned?.level, returned?.hp, returned?.xpReward],
    [spectre.type, spectre.level, spectre.hp, spectre.xpReward]);
});

test('la Concentration protège du Spectre et la Défense protège de la morsure', () => {
  function damageTaken(type: MonsterType, gear?: 'hat' | 'armor') {
    const game = playing(1);
    const player = game.players.get('p0')!;
    if (gear) assert.equal(command(game, player.id, {
      type: 'transferItem',
      from: { area: 'bag', index: gear === 'hat' ? 2 : 3 },
      to: { area: 'equipment', slot: gear },
      revision: 0,
    }).ok, true);
    const monster = putMonster(game, 'enemy', -4.5, 3.5, undefined, type);
    const fight = game.engage(player, monster);
    assert.equal(command(game, player.id, {type: 'act', combatId: fight.id, turn: 1, kind: 'attack', target: monster.id}).ok, true);
    return fight.events.find(event => event.kind === 'damage' && event.source === monster.id)?.amount;
  }
  const spectre = damageTaken('spectre')!;
  const rampant = damageTaken('rampant')!;
  assert.equal(damageTaken('spectre', 'hat'), spectre - 2);
  assert.equal(damageTaken('spectre', 'armor'), spectre);
  assert.equal(damageTaken('rampant', 'armor'), rampant - 2);
  assert.equal(damageTaken('rampant', 'hat'), rampant);
});

test('équiper une arme et une armure change les dégâts calculés par le serveur', () => {
  function run(armed: boolean) {
    const game = playing(1);
    const player = game.players.get('p0')!;
    if (armed) {
      assert.equal(command(game, player.id, {
        type: 'transferItem', from: {area: 'bag', index: 6}, to: {area: 'equipment', slot: 'weapon'}, revision: 0,
      }).ok, true);
      assert.equal(command(game, player.id, {
        type: 'transferItem', from: {area: 'bag', index: 3}, to: {area: 'equipment', slot: 'armor'}, revision: 1,
      }).ok, true);
    }
    const fight = encounter(game);
    const enemy = fight.actors.find(actor => actor.side === 'monster')!;
    const hpBefore = player.hp;
    assert.equal(command(game, player.id, {type: 'act', combatId: fight.id, turn: 1, kind: 'attack', target: enemy.id}).ok, true);
    return { dealt: enemy.maxHp - enemy.hp, taken: hpBefore - player.hp, maxHp: player.maxHp, hpBefore };
  }
  const base = run(false);
  const equipped = run(true);
  assert.equal(equipped.dealt, base.dealt + 3);
  assert.equal(equipped.taken, base.taken - 2);
  assert.equal(equipped.maxHp, base.maxHp + 10);
  assert.equal(equipped.hpBefore, base.hpBefore);
});

test('un Prêtre en renfort peut soigner le Guerrier durant le même tour', () => {
  const game = playing(['fighter', 'cleric']);
  const warrior = game.players.get('p0')!;
  warrior.hp = 35;
  const fight = encounter(game);
  const enemy = fight.actors.find(actor => actor.side === 'monster')!;
  assert.equal(command(game, 'p1', {type: 'join', combatId: fight.id}).ok, true);
  assert.deepEqual(fight.actors.map(actor => actor.id), ['p1', enemy.id, 'p0']);
  assert.equal(command(game, 'p0', {type: 'act', combatId: fight.id, turn: 1, kind: 'heal', target: warrior.id}).ok, false);
  assert.equal(command(game, 'p1', {type: 'act', combatId: fight.id, turn: 1, kind: 'heal', target: enemy.id}).ok, false);
  assert.equal(command(game, 'p1', {type: 'act', combatId: fight.id, turn: 1, kind: 'heal', target: warrior.id}).ok, true);
  assert.equal(fight.phase, 'planning');
  assert.equal(command(game, 'p0', {type: 'act', combatId: fight.id, turn: 1, kind: 'attack', target: enemy.id}).ok, true);
  assert.equal(fight.events[0]?.kind, 'heal');
  assert.equal(fight.events[0]?.target, warrior.id);
  assert.ok(warrior.hp > 35);
});

test('trois victoires solo donnent le niveau 2, ses statistiques de classe et un point de compétence', () => {
  const game = playing(1);
  const player = game.players.get('p0')!;
  const initialHp = player.maxHp;
  const initialStrength = player.stats.strength;
  assert.equal(command(game, player.id, {
    type: 'transferItem', from: {area: 'bag', index: 6}, to: {area: 'equipment', slot: 'weapon'}, revision: 0,
  }).ok, true);

  for (let wins = 1; wins <= 3; wins++) {
    const fight = encounter(game);
    const enemy = fight.actors.find(actor => actor.side === 'monster')!;
    let lastAction!: Command;
    for (let turn = 1; turn <= 3; turn++) {
      lastAction = {type: 'act', combatId: fight.id, turn, kind: 'attack', target: enemy.id, commandId: `victory-${wins}-${turn}`};
      assert.equal(game.command(player.id, lastAction).ok, true);
      if (turn < 3) game.tick(game.now + 4_000);
    }
    assert.equal(fight.outcome, 'victory');
    assert.equal(fight.rewards?.[player.id]?.xp, 100);
    assert.equal(fight.rewards?.[player.id]?.newLevel, wins === 3 ? 2 : undefined);
    assert.equal(game.command(player.id, lastAction).ok, true);
    game.tick(game.now + 4_000);

    assert.equal(player.level, wins === 3 ? 2 : 1);
    assert.equal(player.xp, wins === 3 ? 0 : wins * 100);
    assert.equal(player.skillPoints, wins === 3 ? 1 : 0);
  }
  assert.equal(player.stats.strength, initialStrength + 4);
  assert.equal(player.maxHp, initialHp + 5);
  assert.equal(xpForNextLevel(player.level), 400);
});

test('le bonus de victoire compte les renforts présents et exclut les absents', () => {
  const game = playing(['mage', 'fighter', 'cleric', 'hunter', 'fighter']);
  const fight = encounter(game);
  for (const id of ['p1', 'p2', 'p3']) {
    assert.equal(command(game, id, {type: 'join', combatId: fight.id}).ok, true);
  }

  const enemy = fight.actors.find(actor => actor.side === 'monster')!;
  enemy.hp = 1;
  fight.actors.find(actor => actor.id === 'p2')!.hp = 0;
  game.die(game.players.get('p2')!);
  game.setConnected('p3', false);
  assert.equal(command(game, 'p0', {type: 'act', combatId: fight.id, turn: 1, kind: 'spark', target: enemy.id}).ok, true);
  assert.equal(command(game, 'p1', {type: 'act', combatId: fight.id, turn: 1, kind: 'guard', target: 'p1'}).ok, true);
  game.tick(fight.deadline);

  assert.equal(fight.outcome, 'victory');
  assert.deepEqual(fight.rewards, {p0: {xp: 52.5, bonusXp: 2.5}, p1: {xp: 52.5, bonusXp: 2.5}});
  assert.deepEqual([...game.players.values()].map(player => player.xp), [52.5, 52.5, 0, 0, 0]);

  const winner = game.players.get('p0')!;
  game.tick(game.now + 4_000);
  game.setConnected(winner.id, false);
  game.setConnected(winner.id, true);
  game.die(winner);
  game.tick(winner.respawnAt);
  assert.equal(winner.xp, 52.5);
  assert.equal(playing(1).players.get('p0')?.xp, 0);
});

test('le budget propre au monstre détermine l’XP partagée', () => {
  const game = playing(2);
  const fight = encounter(game, 160);
  const enemy = fight.actors.find(actor => actor.side === 'monster')!;
  enemy.hp = 1;
  assert.equal(command(game, 'p1', {type: 'join', combatId: fight.id}).ok, true);
  assert.equal(command(game, 'p0', {type: 'act', combatId: fight.id, turn: 1, kind: 'attack', target: enemy.id}).ok, true);
  assert.equal(command(game, 'p1', {type: 'act', combatId: fight.id, turn: 1, kind: 'guard', target: 'p1'}).ok, true);
  assert.deepEqual(fight.rewards, {p0: {xp: 84, bonusXp: 4}, p1: {xp: 84, bonusXp: 4}});
});

test('une défaite ne donne pas d’XP et les gains s’arrêtent au niveau 60', () => {
  const game = playing(1);
  const player = game.players.get('p0')!;
  player.hp = 1;
  const loss = encounter(game);
  game.tick(loss.deadline);
  assert.equal(loss.outcome, 'defeat');
  assert.equal(loss.rewards, undefined);
  assert.equal(player.xp, 0);
  game.tick(loss.deadline + 4_000);
  game.monsters.clear();
  game.tick(player.respawnAt);

  player.level = 59;
  player.xp = xpForNextLevel(59)! - 40;
  player.skillPoints = 58;
  for (const levelUp of [true, false]) {
    const fight = encounter(game);
    const enemy = fight.actors.find(actor => actor.side === 'monster')!;
    enemy.hp = 1;
    assert.equal(command(game, player.id, {type: 'act', combatId: fight.id, turn: 1, kind: 'attack', target: enemy.id}).ok, true);
    assert.deepEqual(fight.rewards?.[player.id], levelUp ? {xp: 40, bonusXp: 0, newLevel: 60} : undefined);
    assert.equal(player.level, 60);
    assert.equal(player.xp, 0);
    assert.equal(player.skillPoints, 59);
    game.tick(game.now + 4_000);
  }
});
test('64 combats solos peuvent clôturer leurs tours sans dépendance globale',()=>{
  const g=playing(64);
  for(const p of g.players.values())g.engage(p,putMonster(g,`m${p.order}`,-5,4));
  g.monsters.clear();assert.equal(g.combats.size,64);g.tick(g.now+20_000);
  assert.ok([...g.combats.values()].every(f=>f.phase==='resolving'));
});

test('le clic atteint exactement un point décimal en contournant le bâtiment', () => {
  const game = playing(1);
  const player = game.players.get('p0')!;
  Object.assign(player, nearHeart(-2.75, -1));
  const destination = nearHeart(3.125, -1.375);
  assert.equal(clearPath(player, destination), false);
  assert.equal(command(game, player.id, {type: 'move', ...nearHeart(0, -1)}).ok, false);
  assert.equal(command(game, player.id, {type: 'move', ...destination}).ok, true);
  for (let i = 0; i < 80; i++) {
    game.tick(game.now + 50);
    assert.ok(walkable(player.x, player.y));
  }
  assert.deepEqual({x: player.x, y: player.y}, destination);
});

test('le clavier avance à vitesse égale en diagonale et s’arrête au relâchement', () => {
  const game = playing(2);
  const straight = game.players.get('p0')!, diagonal = game.players.get('p1')!;
  const start = {x: 12.5, y: 14.5};
  Object.assign(straight, start); Object.assign(diagonal, start);
  assert.equal(command(game, straight.id, {type: 'steer', dx: 1, dy: 0}).ok, true);
  assert.equal(command(game, diagonal.id, {type: 'steer', dx: 1, dy: 1}).ok, true);
  game.tick(game.now + 100);
  assert.ok(diagonal.x > start.x && diagonal.y > start.y);
  assert.ok(Math.abs(distance(straight, start) - distance(diagonal, start)) < 1e-10);
  command(game, diagonal.id, {type: 'steer', dx: 0, dy: 0});
  const released = {x: diagonal.x, y: diagonal.y};
  game.tick(game.now + 100);
  assert.equal(distance(diagonal, released), 0);
  for (let i = 0; i < 4; i++) game.tick(game.now + 100);
  assert.ok(Math.abs(distance(straight, start) - RULES.steeringTimeoutMs * RULES.playerSpeed / 1000) < 1e-10);
});

test('un monstre progresse en diagonale à chaque mise à jour et conserve sa position en combat', () => {
  const game = playing(1);
  const monster = putMonster(game, 'diagonal', -5, 5);
  for (let i = 0; i < 3; i++) {
    const before = {...monster};
    game.tick(game.now + 50);
    assert.ok(monster.x > before.x && monster.y < before.y);
    assert.ok(Math.abs(distance(monster, before) - RULES.monsterSpeed * 0.05) < 1e-10);
  }
  const player = game.players.get('p0')!;
  Object.assign(player, {x: monster.x - 0.25, y: monster.y + 0.25});
  game.tick(game.now + 50);
  assert.equal(game.monsters.has(monster.id), false);
  assert.equal(game.world().fights[player.combatId]?.x, monster.x);
  assert.equal(game.world().fights[player.combatId]?.y, monster.y);
});

test('la préparation dure 90 secondes et permet de traverser les nouvelles limites de la carte', () => {
  assert.deepEqual([RULES.width, RULES.height], [144, 96]);
  const game = playing(1, {});
  const player = game.players.get('p0')!;
  const destination = {x: 132.25, y: 92.625};
  assert.equal(game.phaseEndsAt, game.startedAt + 90_000);
  assert.ok(CommandSchema.safeParse({type: 'move', commandId: 'signed', x: -145, y: 85}).success);
  assert.equal(command(game, player.id, {type: 'move', x: 145, y: 85}).ok, false);
  assert.equal(command(game, player.id, {type: 'move', ...destination}).ok, true);
  for (let elapsed = 100; elapsed < 90_000; elapsed += 100) {
    game.tick(game.startedAt + elapsed);
    assert.equal(game.survivalPhase, 'preparation');
    assert.equal(game.monsters.size, 0);
    assert.equal(game.combats.size, 0);
  }
  assert.deepEqual({x: player.x, y: player.y}, destination);
  game.tick(game.startedAt + 90_000);
  assert.equal(game.survivalPhase, 'defense');
  for (let elapsed = 90_100; elapsed <= 96_000; elapsed += 100) game.tick(game.startedAt + elapsed);
  assert.equal(game.monsters.size, 1);
});

test('le mode debug donne 10 secondes de préparation et un monstre à intercepter près du cœur', () => {
  const game = playing(1, { debug: true });
  const player = game.players.get('p0')!;
  const [monster] = game.monsters.values();
  assert.ok(monster);
  assert.equal(game.monsters.size, 1);
  assert.equal(game.survivalPhase, 'preparation');
  assert.equal(game.phaseEndsAt, game.startedAt + 10_000);
  assert.ok(walkable(monster.x, monster.y));
  assert.ok(distance(monster, HEART_POSITION) <= 8);

  command(game, player.id, { type: 'loaded' });
  assert.equal(game.monsters.size, 1);
  assert.equal(command(game, player.id, { type: 'move', x: monster.x, y: monster.y }).ok, true);
  for (let elapsed = 50; elapsed <= 2_000 && player.context === 'world'; elapsed += 50) {
    game.tick(game.startedAt + elapsed);
  }
  assert.ok(game.combats.get(player.combatId)?.actors.some(actor => actor.id === monster.id));
  assert.equal(game.survivalPhase, 'preparation');

  game.tick(game.startedAt + 9_999);
  assert.equal(game.survivalPhase, 'preparation');
  game.tick(game.startedAt + 10_000);
  assert.equal(game.survivalPhase, 'defense');
});

test('le compte à rebours alterne cinq minutes de défense et 90 secondes d’invasion', () => {
  const game = playing(1, { survival: { maxActiveMonsters: 0 } });
  for (const [elapsed, phase, until, invasion] of [
    [89_999, 'preparation', 90_000, 0],
    [90_000, 'defense', 390_000, 0],
    [389_999, 'defense', 390_000, 0],
    [390_000, 'invasion', 480_000, 1],
    [479_999, 'invasion', 480_000, 1],
    [480_000, 'defense', 780_000, 1],
    [780_000, 'invasion', 870_000, 2],
  ] as const) {
    game.tick(game.startedAt + elapsed);
    assert.equal(game.world().survivalPhase, phase);
    assert.equal(game.world().phaseEndsAt - game.startedAt, until);
    assert.equal(game.world().invasionNumber, invasion);
  }
  game.tick(game.startedAt + 2 * 60 * 60_000);
  assert.equal(game.phase, 'playing');
  assert.equal(game.invasionNumber, 18);
});

test('la cadence croît dans le temps, dépend de l’effectif et est multipliée par cinq pendant l’invasion', () => {
  const rates = [10, 40, 120].map(minutes => spawnRatePerMs(minutes * 60_000, 1, 'defense', SURVIVAL));
  assert.ok(rates[0] < rates[1] && rates[1] < rates[2]);
  const { untilMs: invasionStart } = phaseAt(SURVIVAL.preparationMs, SURVIVAL);
  assert.equal(spawnRatePerMs(invasionStart, 1, 'invasion', SURVIVAL),
    5 * spawnRatePerMs(invasionStart, 1, 'defense', SURVIVAL));
  const from = invasionStart - 30_000, to = invasionStart + 30_000;
  const solo = spawnCreditBetween(from, to, 1, SURVIVAL);
  for (const players of [4, 64]) assert.equal(spawnCreditBetween(from, to, players, SURVIVAL), solo * players);
  assert.equal(solo, spawnCreditBetween(from, invasionStart, 1, SURVIVAL)
    + spawnCreditBetween(invasionStart, to, 1, SURVIVAL));
});

test('les apparitions suivent la cadence et se répartissent dans les quatre coins praticables', () => {
  const zones = monsterSpawnZones(SURVIVAL.spawnCornerInset, SURVIVAL.spawnCornerSize);
  function simulate(players: number, connected = players) {
    let seed = 42;
    const random = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const settings = { ...SURVIVAL, firstSpawnIntervalFraction: 1, spawnJitter: 0 };
    const game = playing(players, {survival: settings, random});
    for (let i = connected; i < players; i++) game.leave(`p${i}`);
    const positions = new Set<string>();
    const visited = new Set<number>();
    let total = 0;
    const end = settings.preparationMs + settings.defenseBetweenInvasionsMs + settings.invasionMs;
    for (let elapsed = 500; elapsed <= end; elapsed += 500) {
      game.tick(game.startedAt + elapsed);
      for (const monster of game.monsters.values()) {
        assert.ok(walkable(monster.x, monster.y));
        const corner = zones.findIndex(zone => monster.x >= zone.left && monster.x <= zone.right
          && monster.y >= zone.top && monster.y <= zone.bottom);
        assert.ok(corner !== -1);
        assert.ok(distance(monster, HEART_POSITION) > 75);
        visited.add(corner);
        positions.add(`${monster.x},${monster.y}`);
        total++;
      }
      game.monsters.clear();
    }
    assert.equal(total, Math.floor(spawnCreditBetween(0, end, connected, settings)));
    assert.equal(positions.size, total);
    if (connected === 64) assert.equal(visited.size, 4);
  }
  simulate(1);
  simulate(64);
  simulate(4, 1);
});

test('chaque vendeur répond uniquement à proximité et les bâtiments restent fermés', () => {
  const game = playing(1);
  const player = game.players.get('p0')!;
  for (const service of COLONY_SERVICES) {
    Object.assign(player, {x: 4, y: 4});
    assert.equal(command(game, player.id, {type: 'talk', vendorId: service.id}).ok, false);
    assert.ok(walkable(service.position.x, service.position.y));
    assert.ok(findPath(player, service.position).length > 0);
    Object.assign(player, service.position);
    assert.equal(command(game, player.id, {type: 'talk', vendorId: service.id}).vendorId, service.id);
    const { left, right, top, bottom } = service.footprint;
    assert.equal(command(game, player.id, {type: 'move', x: (left + right) / 2, y: (top + bottom) / 2}).ok, false);
  }
  assert.equal(CommandSchema.safeParse({type: 'talk', commandId: 'unknown', vendorId: 'unknown'}).success, false);
  const fight = encounter(game);
  assert.equal(player.combatId, fight.id);
  assert.equal(command(game, player.id, {type: 'talk', vendorId: 'forge'}).ok, false);
});

test('les remparts laissent un chemin praticable de chaque coin vers le cœur', () => {
  const target = nearHeart(0, 2);
  for (const wall of COLONY_WALLS) assert.equal(walkable((wall.left + wall.right) / 2, (wall.top + wall.bottom) / 2), false);
  for (const zone of monsterSpawnZones(SURVIVAL.spawnCornerInset, SURVIVAL.spawnCornerSize)) {
    const start = {x: (zone.left + zone.right) / 2, y: (zone.top + zone.bottom) / 2};
    const path = findPath(start, target);
    assert.deepEqual(path.at(-1), target);
    let previous = start;
    for (const step of path) {
      assert.equal(clearPath(previous, step), true);
      previous = step;
    }
  }
});
