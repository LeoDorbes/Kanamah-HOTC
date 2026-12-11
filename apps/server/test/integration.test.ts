import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, type Room } from '@colyseus/sdk';
import { createGameServer } from '../src/server.ts';
import { COLONY_SERVICES, HEART_POSITION, SURVIVAL, type Ack, type CombatView, type WorldView } from '@kanamah/protocol';

const wait=async(check:()=>boolean,timeout=5000)=>{const end=Date.now()+timeout;while(!check()){if(Date.now()>end)throw new Error('Délai de test dépassé.');await new Promise(r=>setTimeout(r,25));}};
test('réseau réel : lobby, chargement, limite de combat, action et reconnexion',async()=>{
  const instance = await createGameServer(0, { survival: { preparationMs: 1_000, defenseBetweenInvasionsMs: 1_000, maxActiveMonsters: 0 } });
  const client=new Client(`http://127.0.0.1:${instance.port}`);const joined:Room[]=[];
  const snapshots=new Map<string,WorldView>();const pending=new Map<string,(ack:Ack)=>void>();
  const combats=new Map<string,CombatView|null>();
  let seq=0;
  function attach(room:Room){
    joined.push(room);room.onStateChange((s:any)=>snapshots.set(room.sessionId,s.toJSON()));
    room.onMessage('ack',(ack:Ack)=>{pending.get(ack.commandId)?.(ack);pending.delete(ack.commandId);});room.onMessage('combat',(f:CombatView|null)=>combats.set(room.sessionId,f));room.send('subscribe');
  }
  function command(room:Room,value:object):Promise<Ack>{const commandId=`integration-${++seq}`;return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(commandId);reject(new Error('Accusé de réception absent.'));},3000);
    pending.set(commandId,ack=>{clearTimeout(timer);resolve(ack);});room.send('command',{...value,commandId});
  });}
  try{
    const first=await client.create('colony',{name:'Alice',avatar:'fighter',visibility:'private'});attach(first);
    for(let i=1;i<8;i++)attach(await client.joinById(first.roomId,{name:`Allié ${i}`,avatar:'mage',visibility:'private'}));
    await wait(()=>Object.keys(snapshots.get(first.sessionId)?.players??{}).length===8);
    assert.equal((await fetch(`http://127.0.0.1:${instance.port}/api/health`)).status,200);
    for(const room of joined)assert.equal((await command(room,{type:'ready',ready:true})).ok,true);
    assert.equal((await command(first,{type:'start'})).ok,true);
    await wait(()=>snapshots.get(first.sessionId)?.phase==='loading');
    for(const room of joined)await command(room,{type:'loaded'});
    await wait(()=>snapshots.get(first.sessionId)?.phase==='playing');
    const preparation = snapshots.get(first.sessionId)!;
    assert.equal(preparation.survivalPhase, 'preparation');
    assert.equal(preparation.phaseEndsAt - preparation.startedAt, 1_000);
    const destination = {x: HEART_POSITION.x - 4.375, y: HEART_POSITION.y + 1.875};
    assert.equal((await command(first, {type: 'move', ...destination})).ok, true);
    await wait(() => joined.slice(0, 2).every(room => {
      const observed = snapshots.get(room.sessionId)?.players[first.sessionId];
      return observed?.x === destination.x && observed.y === destination.y;
    }));
    await wait(() => joined.every(room => snapshots.get(room.sessionId)?.survivalPhase === 'invasion'));
    const invasion = snapshots.get(first.sessionId)!;
    assert.equal(invasion.invasionNumber, 1);
    assert.equal(invasion.phaseEndsAt - invasion.startedAt, 2_000 + SURVIVAL.invasionMs);
    const core = instance.rooms.get(first.roomId)!.game;
    const forge = COLONY_SERVICES[0];
    assert.equal((await command(first, {type:'talk', vendorId:forge.id})).ok, false);
    Object.assign(core.players.get(first.sessionId)!, forge.position);
    assert.equal((await command(first, {type:'talk', vendorId:forge.id})).vendorId, forge.id);
    const monster = {id: 'fixture', x: destination.x, y: destination.y, hp: 46, maxHp: 46, moveAfter: core.now, nextAttackAt: core.now};
    for (const p of core.players.values()) Object.assign(p, {x: monster.x, y: monster.y + 1});
    const fight=core.engage(core.players.get(first.sessionId)!,monster);
    const results=await Promise.all(joined.slice(1,7).map(room=>command(room,{type:'join',combatId:fight.id})));
    assert.equal(results.filter(a=>a.ok).length,5);assert.equal(results.filter(a=>!a.ok).length,1);
    assert.equal(fight.actors.filter(a=>a.side==='player').length,6);
    const outsider=joined[7];assert.equal((await command(outsider,{type:'act',combatId:fight.id,turn:1,kind:'attack',target:monster.id})).ok,false);
    const token=first.reconnectionToken;const id=first.sessionId;
    combats.delete(id);
    first.connection.close();
    await wait(()=>core.players.get(id)?.connected===false);
    const restored=await client.reconnect(token);attach(restored);
    assert.equal(restored.sessionId,id);await wait(()=>core.players.get(id)?.connected===true);
    assert.equal(core.players.get(id)?.combatId,fight.id);
    await wait(()=>combats.get(id)?.id===fight.id);
  }finally{
    for(const room of joined){try{await room.leave();}catch{}}
    await instance.close();
  }
});
