import test from 'node:test';
import assert from 'node:assert/strict';
import { Client, type Room } from '@colyseus/sdk';
import { createGameServer } from '../src/server.ts';
import { BRIDGE, CHUNK_SIZE, COLONY_SERVICES, HEART_POSITION, INVENTORY, SURVIVAL, TILE, WORLD_MAP_PROTOCOL, bundledTerrainCatalog, cellInChunk, chunkAt, chunkKey,
  composeBiomeTerrain, discoveryColors, generateWorldWindow,
  type Ack, type CombatView, type DiscoveredChunk, type InventoryView, type StreamChunk, type StreamManifest,
  type WorldMapArea, type WorldMapPage, type WorldView } from '@kanamah/protocol';
import { Expedition } from '../src/expedition.ts';
import { newTerrainRelease } from '../src/terrain-release.ts';
import { createOrganicRegionGraph, organicRegionKey } from '../../../packages/protocol/src/organic-regions.ts';
import { createOrganicRiverWorld } from '../../../packages/protocol/src/organic-rivers.ts';
import { createRiverRandom } from '../../../packages/protocol/src/river-world.ts';

const wait=async(check:()=>boolean,timeout=5000)=>{const end=Date.now()+timeout;while(!check()){if(Date.now()>end)throw new Error('Délai de test dépassé.');await new Promise(r=>setTimeout(r,25));}};
test('réseau réel : lobby, chargement, limite de combat, action et reconnexion',async()=>{
  const instance = await createGameServer(0, { survival: { preparationMs: 1_000, defenseBetweenInvasionsMs: 1_000, maxActiveMonsters: 0 } });
  const client=new Client(`http://127.0.0.1:${instance.port}`);const joined:Room[]=[];
  const snapshots=new Map<string,WorldView>();const pending=new Map<string,(ack:Ack)=>void>();
  const combats=new Map<string,CombatView|null>();
  const inventories=new Map<string,InventoryView>();
  const manifests=new Map<string,StreamManifest>();
  const terrain=new Map<string,Map<string,StreamChunk>>();
  const discovered=new Map<string,Map<string,DiscoveredChunk>>();
  const worldMapPages=new Map<string,WorldMapPage[]>();
  let mapSequence=0;
  let seq=0;
  function attach(room:Room){
    joined.push(room);room.onStateChange((s:any)=>snapshots.set(room.sessionId,s.toJSON()));
    room.onMessage('ack',(ack:Ack)=>{pending.get(ack.commandId)?.(ack);pending.delete(ack.commandId);});
    room.onMessage('combat',(f:CombatView|null)=>combats.set(room.sessionId,f));
    room.onMessage('inventory',(inventory:InventoryView)=>inventories.set(room.sessionId,inventory));
    room.onMessage('terrain-manifest',(manifest: StreamManifest)=>{
      manifests.set(room.sessionId,manifest);terrain.set(room.sessionId,new Map());discovered.set(room.sessionId,new Map());
      worldMapPages.set(room.sessionId,[]);
    });
    room.onMessage('terrain-chunks',({chunks,remove}:{chunks:StreamChunk[];remove:string[]})=>{
      const current=terrain.get(room.sessionId)!;
      remove.forEach(key=>current.delete(key));chunks.forEach(chunk=>current.set(chunkKey(chunk),chunk));
    });
    room.onMessage('terrain-discovery',({chunks,remove}:{chunks:DiscoveredChunk[];remove:string[]})=>{
      const current=discovered.get(room.sessionId)!;
      remove.forEach(key=>current.delete(key));chunks.forEach(chunk=>current.set(chunkKey(chunk),chunk));
    });
    room.onMessage('world-map-page',(page:WorldMapPage)=>worldMapPages.get(room.sessionId)!.push(page));
    room.send('subscribe');
  }
  function command(room:Room,value:object):Promise<Ack>{const commandId=`integration-${++seq}`;return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(commandId);reject(new Error('Accusé de réception absent.'));},3000);
    pending.set(commandId,ack=>{clearTimeout(timer);resolve(ack);});room.send('command',{...value,commandId});
  });}
  async function consultMap(room: Room, area: WorldMapArea) {
    const id = ++mapSequence;
    room.send('world-map', {type: 'view', id, ...area});
    const pages = () => worldMapPages.get(room.sessionId)!.filter(page => page.id === id);
    await wait(() => pages().some(page => page.done));
    return pages().flatMap(page => page.chunks);
  }
  try{
    const first=await client.create('colony',{name:'Alice',visibility:'private'});attach(first);
    for(let i=1;i<8;i++)attach(await client.joinById(first.roomId,{name:`Allié ${i}`,avatar:'mage',visibility:'private'}));
    await wait(()=>Object.keys(snapshots.get(first.sessionId)?.players??{}).length===8);
    const baseKey = chunkKey(chunkAt(HEART_POSITION.x, HEART_POSITION.y));
    await wait(()=>joined.every(room=>terrain.get(room.sessionId)?.has(baseKey)));
    assert.deepEqual(terrain.get(first.sessionId)?.get(baseKey),terrain.get(joined[1].sessionId)?.get(baseKey));
    assert.equal('seed' in manifests.get(first.sessionId)!, false);
    assert.equal(manifests.get(first.sessionId)?.worldMapProtocol, WORLD_MAP_PROTOCOL);
    assert.equal(discovered.get(first.sessionId)?.size, 0);
    assert.equal(snapshots.get(first.sessionId)?.players[first.sessionId]?.avatar, 'fighter');
    assert.equal((await fetch(`http://127.0.0.1:${instance.port}/api/health`)).status,200);
    for(const room of joined)assert.equal((await command(room,{type:'ready',ready:true})).ok,true);
    assert.equal((await command(first,{type:'chooseClass',classId:'mage'})).ok,true);
    await wait(() => joined.slice(0, 2).every(room => {
      const observed = snapshots.get(room.sessionId)?.players[first.sessionId];
      return observed?.avatar === 'mage' && observed.level === 1 && observed.maxMp === 10 && !observed.ready;
    }));
    assert.equal((await command(first,{type:'start'})).ok,false);
    assert.equal((await command(first,{type:'ready',ready:true})).ok,true);
    assert.equal((await command(first,{type:'start'})).ok,true);
    await wait(()=>snapshots.get(first.sessionId)?.phase==='loading');
    for(const room of joined)await command(room,{type:'loaded'});
    await wait(()=>snapshots.get(first.sessionId)?.phase==='playing');
    const preparation = snapshots.get(first.sessionId)!;
    assert.equal(preparation.survivalPhase, 'preparation');
    assert.equal(preparation.phaseEndsAt - preparation.startedAt, 1_000);
    assert.equal((await command(first,{type:'chooseClass',classId:'hunter'})).ok,false);
    await wait(() => inventories.size === joined.length);
    assert.equal(inventories.get(first.sessionId)?.cells.length, INVENTORY.capacity);
    assert.equal('inventory' in snapshots.get(joined[1].sessionId)!.players[first.sessionId], false);
    const equip = {type:'transferItem', from:{area:'bag',index:1}, to:{area:'equipment',slot:'ring2'}, revision:0};
    assert.equal((await command(first, equip)).ok, true);
    await wait(() => inventories.get(first.sessionId)?.equipment.ring2 === 'band');
    assert.equal(inventories.get(joined[1].sessionId)?.equipment.ring2, null);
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
    const alice = core.players.get(first.sessionId)!;
    const knownStart = {x: alice.x, y: alice.y};
    const knownKey = chunkKey(chunkAt(knownStart.x, knownStart.y));
    const distant = {x: -5 * CHUNK_SIZE + .5, y: 4 * CHUNK_SIZE + .5};
    const distantKey = chunkKey(chunkAt(distant.x, distant.y));
    Object.assign(alice, distant);
    await wait(()=>terrain.get(first.sessionId)?.has(distantKey) === true);
    assert.equal(terrain.get(first.sessionId)?.has(baseKey), false);
    assert.equal(terrain.get(joined[1].sessionId)?.has(distantKey), false);
    assert.ok(discovered.get(first.sessionId)?.get(distantKey)?.colors[cellInChunk(distant.x, distant.y)]);
    const distantColors = [...discovered.get(first.sessionId)!.get(distantKey)!.colors];
    Object.assign(alice, knownStart);
    await wait(()=>terrain.get(first.sessionId)?.has(baseKey) === true);
    assert.deepEqual(terrain.get(first.sessionId)?.get(baseKey),terrain.get(joined[1].sessionId)?.get(baseKey));
    assert.equal(discovered.get(first.sessionId)?.has(distantKey), false);
    const distantArea = {...chunkAt(distant.x, distant.y), columns: 1, rows: 1};
    const history = await consultMap(first, distantArea);
    assert.equal(history.length, 1);
    assert.deepEqual(discoveryColors(history[0].runs), distantColors);
    assert.ok(distantColors.includes(0));
    assert.deepEqual(await consultMap(joined[1], distantArea), []);
    assert.deepEqual(await consultMap(first, {...distantArea, column: 450, row: -450}), []);
    assert.equal(terrain.get(first.sessionId)?.has(distantKey), false);
    const forge = COLONY_SERVICES[0];
    assert.equal((await command(first, {type:'talk', vendorId:forge.id})).ok, false);
    Object.assign(core.players.get(first.sessionId)!, forge.position);
    assert.equal((await command(first, {type:'talk', vendorId:forge.id})).vendorId, forge.id);
    const monster = {id: 'fixture', type: 'rampant' as const, level: 1, xpReward: 100, x: destination.x, y: destination.y, hp: 46, maxHp: 46, moveAfter: core.now, nextAttackAt: core.now};
    for (const p of core.players.values()) Object.assign(p, {x: monster.x, y: monster.y + 1});
    const fight=core.engage(core.players.get(first.sessionId)!,monster);
    const results=await Promise.all(joined.slice(1,7).map(room=>command(room,{type:'join',combatId:fight.id})));
    assert.equal(results.filter(a=>a.ok).length,5);assert.equal(results.filter(a=>!a.ok).length,1);
    assert.equal(fight.actors.filter(a=>a.side==='player').length,6);
    await wait(() => combats.get(first.sessionId)?.actors.find(actor => actor.id === first.sessionId)?.stats.intelligence === 13);
    assert.equal((await command(first,{type:'act',combatId:fight.id,turn:1,kind:'strike',target:monster.id})).ok,false);
    assert.equal((await command(first,{type:'act',combatId:fight.id,turn:1,kind:'firebolt',target:monster.id})).ok,true);
    const outsider=joined[7];assert.equal((await command(outsider,{type:'act',combatId:fight.id,turn:1,kind:'attack',target:monster.id})).ok,false);
    const token=first.reconnectionToken;const id=first.sessionId;
    combats.delete(id);
    inventories.delete(id);
    first.connection.close();
    await wait(()=>core.players.get(id)?.connected===false);
    const restored=await client.reconnect(token);attach(restored);
    assert.equal(restored.sessionId,id);await wait(()=>core.players.get(id)?.connected===true);
    assert.equal(core.players.get(id)?.combatId,fight.id);
    await wait(()=>combats.get(id)?.id===fight.id);
    await wait(()=>inventories.get(id)?.equipment.ring2==='band');
    await wait(()=>!!discovered.get(id)?.get(knownKey)?.colors[cellInChunk(knownStart.x, knownStart.y)]);
    const reinforcements = joined.slice(1, 7).filter(room => fight.actors.some(actor => actor.id === room.sessionId));
    for (const room of reinforcements) {
      assert.equal((await command(room,{type:'act',combatId:fight.id,turn:1,kind:'firebolt',target:monster.id})).ok,true);
    }
    await wait(() => !!combats.get(id)?.rewards?.[id]);
    const rewards = combats.get(id)!.rewards!;
    assert.ok([20.83, 20.84].includes(rewards[id].xp));
    assert.equal(Object.values(rewards).reduce((total, reward) => total + Math.round(reward.xp * 100), 0), 12_500);
    await wait(() => snapshots.get(restored.sessionId)?.players[restored.sessionId]?.xp === rewards[id].xp);
    assert.equal(snapshots.get(restored.sessionId)?.players[outsider.sessionId]?.xp, 0);
    await wait(() => snapshots.get(restored.sessionId)?.players[id]?.context === 'world');
    const restoredHistory = await consultMap(restored, distantArea);
    assert.equal(restoredHistory.length, 1);
    assert.deepEqual(discoveryColors(restoredHistory[0].runs), distantColors);
  }finally{
    for(const room of joined){try{await room.leave();}catch{}}
    await instance.close();
  }
});

test('les quatre départs sont à trois régions du cœur et les chunks concordent avec l’atelier', () => {
  const seed = 'lisiere-de-kanamah';
  const expedition = new Expedition(newTerrainRelease(bundledTerrainCatalog), seed);
  assert.deepEqual(expedition.spawns.map(point => point.direction), ['north','east','west','south']);
  const river = createOrganicRiverWorld(seed, true);
  const graph = createOrganicRegionGraph(createRiverRandom(seed), true);
  const origin = river(0, 0);
  let frontier = [{west: origin.regionWest!, band: origin.regionBand!}];
  const found = new Set(frontier.map(organicRegionKey));
  for (let distance = 0; distance < 3; distance++) {
    frontier = frontier.flatMap(region => graph.neighbours(region)).filter(region => {
      const key = organicRegionKey(region);
      if (found.has(key)) return false;
      found.add(key);
      return true;
    });
  }
  const expected = new Set(frontier.map(organicRegionKey));
  for (const {point, region, path} of expedition.spawns) {
    assert.ok(expected.has(region));
    const start = river(Math.floor(point.x - HEART_POSITION.x), Math.floor(point.y - HEART_POSITION.y));
    assert.equal(region, organicRegionKey({west: start.regionWest!, band: start.regionBand!}));
    assert.deepEqual(path.at(-1), {x: HEART_POSITION.x, y: HEART_POSITION.y + 2});
    for (const [index, step] of path.entries()) assert.ok(expedition.navigation.clearPath(path[index - 1] ?? point, step));
  }
  const column = -2, row = 10;
  const chunk = expedition.chunk({column, row});
  const source = generateWorldWindow(column - Math.floor(HEART_POSITION.x / CHUNK_SIZE),
    row - Math.floor(HEART_POSITION.y / CHUNK_SIZE), 1, 1, seed, {riverProfile:'organic'});
  const expectedComposition = composeBiomeTerrain(source, bundledTerrainCatalog);
  assert.deepEqual(chunk.halo, Array.from(source.halo));
  assert.deepEqual(chunk.bridgeHalo, Array.from(source.bridgeHalo));
  assert.deepEqual(chunk.patches, Array.from(expectedComposition.patches));
  assert.deepEqual(chunk.patchMasks, Array.from(expectedComposition.patchMasks));
  assert.deepEqual(chunk.water, Array.from(expectedComposition.water));

  const crossing = generateWorldWindow(-5, -4, 10, 8, seed, {riverProfile:'organic'});
  const worldX = crossing.originColumn * CHUNK_SIZE + Math.floor(HEART_POSITION.x);
  const worldY = crossing.originRow * CHUNK_SIZE + Math.floor(HEART_POSITION.y);
  let crossed = false;
  for (let y = 1; y < crossing.height - 1 && !crossed; y++) for (let x = 1; x < crossing.width - 1 && !crossed; x++) {
    const index = y * crossing.width + x, bridge = crossing.bridges[index];
    if (!bridge) continue;
    const step = bridge === BRIDGE.eastWest ? 1 : crossing.width;
    if (crossing.tiles[index - step] !== TILE.grass) continue;
    let end = index + step;
    while (crossing.bridges[end] === bridge) end += step;
    if (crossing.tiles[end] !== TILE.grass) continue;
    const point = (i: number) => ({x: worldX + i % crossing.width + .5, y: worldY + Math.floor(i / crossing.width) + .5});
    const from = point(index - step), to = point(end);
    if (bridge === BRIDGE.eastWest && from.y !== to.y) continue;
    crossed = expedition.navigation.clearPath(from, to);
  }
  assert.ok(crossed, 'un pont généré doit être traversable de rive à rive');
});
