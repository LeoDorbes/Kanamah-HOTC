import test from 'node:test';
import assert from 'node:assert/strict';
import { Colony, type GameOptions } from './game.ts';
import { COLONY_SERVICES, COLONY_WALLS, HEART_POSITION, RULES, SURVIVAL, CommandSchema, distance, monsterSpawnZones, walkable, type Command } from '@kanamah/protocol';
import { clearPath, findPath } from './movement.ts';
import { phaseAt, spawnCreditBetween, spawnRatePerMs } from './survival.ts';

let commandSequence=0;
const command=(game:Colony,id:string,value:Record<string,unknown>)=>game.command(id,{...value,commandId:`test-${++commandSequence}`} as Command);
function playing(count=2, options: GameOptions = { survival: { preparationMs: 0, maxActiveMonsters: 0 } }){
  const game=new Colony('TEST',100_000,options);
  for(let i=0;i<count;i++)game.addPlayer(`p${i}`,`Joueur ${i}`,'fighter');
  for(const p of game.players.values())command(game,p.id,{type:'ready',ready:true});
  assert.equal(command(game,'p0',{type:'start'}).ok,true);
  for(const p of game.players.values())command(game,p.id,{type:'loaded'});
  game.tick(game.now);
  return game;
}
const nearHeart = (dx: number, dy: number) => ({x: HEART_POSITION.x + dx, y: HEART_POSITION.y + dy});
function putMonster(game: Colony, id: string, dx: number, dy: number) {
  const monster = {id, ...nearHeart(dx, dy), hp: SURVIVAL.monsterHp, maxHp: SURVIVAL.monsterHp, moveAfter: game.now, nextAttackAt: game.now};
  game.monsters.set(id, monster);
  return monster;
}
function encounter(game:Colony){
  const monster = putMonster(game, 'm0', -4.5, 3.5);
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
    g.tick(p.respawnAt-1);assert.equal(p.context,'respawning');g.tick(p.respawnAt);assert.equal(p.context,'world');assert.equal(p.hp,RULES.playerHp);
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
  assert.equal(f.outcome,'victory');g.tick(g.now+4000);
  assert.equal(g.combats.has(f.id),false);assert.ok([...g.players.values()].every(p=>p.context==='world'));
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
  const monster = putMonster(game, 'diagonal', -12, 3.75);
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
  const destination = {x: 132.25, y: 84.625};
  assert.equal(game.phaseEndsAt, game.startedAt + 90_000);
  assert.equal(CommandSchema.safeParse({type: 'move', commandId: 'limit', x: 145, y: 85}).success, false);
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
    Object.assign(player, {x: 10, y: 10});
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
