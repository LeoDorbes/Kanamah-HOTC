import test from 'node:test';
import assert from 'node:assert/strict';
import { Colony } from './game.ts';
import { RULES, CommandSchema, type Command } from '@kanamah/protocol';

let commandSequence=0;
const command=(game:Colony,id:string,value:Record<string,unknown>)=>game.command(id,{...value,commandId:`test-${++commandSequence}`} as Command);
function playing(count=2){
  const game=new Colony('TEST',100_000,{waveIntervalMs:1_000_000});
  for(let i=0;i<count;i++)game.addPlayer(`p${i}`,`Joueur ${i}`,'fighter');
  for(const p of game.players.values())command(game,p.id,{type:'ready',ready:true});
  assert.equal(command(game,'p0',{type:'start'}).ok,true);
  for(const p of game.players.values())command(game,p.id,{type:'loaded'});
  return game;
}
function encounter(game:Colony){
  game.spawnWave();const monster=[...game.monsters.values()][0];monster.x=20;monster.y=20;
  for(const p of game.players.values()){p.x=20;p.y=21;}
  return game.engage(game.players.get('p0')!,monster);
}
test('64 places de partie, départ commun et refus du 65e joueur',()=>{
  const game=playing(64);assert.equal(game.phase,'playing');assert.equal(game.players.size,64);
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
  const g=playing(2),a=encounter(g);g.now+=4000;const m=[...g.monsters.values()][0];m.x=30;m.y=20;const b=g.engage(g.players.get('p1')!,m);
  g.tick(a.deadline);assert.equal(a.phase,'resolving');assert.equal(b.phase,'planning');
});
test('les monstres libres marchent vers le cœur et lui infligent des dégâts',()=>{
  const g=playing();for(const p of g.players.values()){p.x=3;p.y=3;}
  g.spawnWave();g.monsters.clear();g.monsters.set('near',{id:'near',x:24,y:20,hp:40,maxHp:40,wave:1,nextStep:g.now});
  g.tick(g.now+1);assert.ok(g.heartHp<RULES.heartHp);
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
  const g=playing(64);g.spawnWave();
  for(const p of g.players.values())g.engage(p,[...g.monsters.values()][0]);
  g.monsters.clear();assert.equal(g.combats.size,64);g.tick(g.now+20_000);
  assert.ok([...g.combats.values()].every(f=>f.phase==='resolving'));
});
