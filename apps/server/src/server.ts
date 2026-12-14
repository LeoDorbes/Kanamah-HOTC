import { Server, Room, type Client } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { createServer as createHttpServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { Colony, type GameOptions } from '@kanamah/game-core';
import { CommandSchema, GENERATOR_VERSION, JoinOptionsSchema, RULES, worldMapRequestSchema, type TerrainRelease } from '@kanamah/protocol';
import { SharedState, mirror } from './state.ts';
import { Expedition, type SpawnPoint } from './expedition.ts';
import { TerrainStream } from './terrain-stream.ts';
import { readPublication } from './terrain-release.ts';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const rooms=new Map<string,ColonyRoom>();
let roomOptions: GameOptions = {};
function prepareWorld(release: TerrainRelease) {
  return new Promise<{seed: string; spawns: SpawnPoint[]}>((resolve, reject) => {
    const worker = new Worker(new URL('./expedition-worker.ts', import.meta.url), {workerData: release, execArgv: ['--import', 'tsx']});
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => reject(new Error('La préparation du monde s’est interrompue.')));
  });
}
export class ColonyRoom extends Room<{state:SharedState}> {
  maxClients=RULES.maxPlayers; patchRate=RULES.worldPatchMs; maxMessagesPerSecond=45;
  state=new SharedState(); game!: Colony; visibility='private';
  private wall=Date.now(); private mono=performance.now();
  private lastCombat=new Map<string,string>(); private lastPhase='lobby';
  private subscribed=new Set<string>();
  private terrain!: TerrainStream;
  private clockNow() { return this.wall+performance.now()-this.mono; }
  async onCreate(options: unknown) {
    const parsed=JoinOptionsSchema.parse(options); this.visibility=parsed.visibility;
    this.roomId=randomBytes(5).toString('hex').slice(0,8).toUpperCase();
    const {active} = await readPublication();
    if (active.generator !== GENERATOR_VERSION) throw new Error('Cette version du générateur de terrain est indisponible sur le serveur.');
    const {seed, spawns} = await prepareWorld(active);
    const expedition = new Expedition(active, seed, spawns);
    this.terrain = new TerrainStream(expedition);
    this.game=new Colony(this.roomId,this.clockNow(),{...roomOptions, expedition});
    await this.setPrivate(this.visibility==='private');
    rooms.set(this.roomId,this); this.sync();
    this.setSimulationInterval(()=>this.sync(),50);
    this.onMessage('subscribe',client=>{
      this.terrain.subscribe(client);
      this.subscribed.add(client.sessionId);this.lastCombat.delete(client.sessionId);this.sync();
      this.sendInventory(client);
    });
    this.onMessage('world-map', (client, value: unknown) => {
      const request = worldMapRequestSchema.safeParse(value);
      if (!request.success) return;
      const player = this.game.players.get(client.sessionId);
      if (request.data.type === 'close' || (this.game.phase === 'playing' && player?.context === 'world')) {
        this.terrain.requestWorldMap(client, request.data);
      }
    });
    this.onMessage('command',async(client,raw:unknown)=>{
      const parsed=CommandSchema.safeParse(raw);
      if(!parsed.success) { client.send('ack',{commandId:'',ok:false,error:'Commande invalide.'});return; }
      if (parsed.data.type === 'move' || parsed.data.type === 'steer') {
        client.send('ack', this.game.command(client.sessionId, parsed.data));
        return;
      }
      this.game.tick(this.clockNow());
      const ack=this.game.command(client.sessionId,parsed.data);
      if(ack.ok&&parsed.data.type==='start') await this.lock();
      this.sync(); client.send('ack',ack);
      if (ack.ok && parsed.data.type === 'transferItem') this.sendInventory(client);
    });
    this.onMessage('ping',(client,raw:unknown)=>{
      if(typeof raw==='number'&&Number.isFinite(raw)) client.send('pong',{clientNow:raw,serverNow:this.clockNow()});
    });
  }
  onAuth(_client:Client,options:unknown) { return JoinOptionsSchema.parse(options); }
  onJoin(client:Client,_options:unknown,auth:ReturnType<typeof JoinOptionsSchema.parse>) {
    this.game.addPlayer(client.sessionId,auth.name,auth.avatar); this.sync();
  }
  async onDrop(client:Client) {
    this.subscribed.delete(client.sessionId);
    this.terrain.disconnect(client.sessionId);
    this.game.setConnected(client.sessionId,false); this.sync();
    try { await this.allowReconnection(client,RULES.reconnectMs/1000); }
    catch { this.game.leave(client.sessionId); this.terrain.forget(client.sessionId); this.lastCombat.delete(client.sessionId); this.sync(); }
  }
  onReconnect(client:Client) { this.game.setConnected(client.sessionId,true); this.lastCombat.delete(client.sessionId);this.sync(); }
  onLeave(client:Client) { this.subscribed.delete(client.sessionId);this.terrain.forget(client.sessionId);this.game.leave(client.sessionId);this.lastCombat.delete(client.sessionId);this.sync(); }
  onDispose() { rooms.delete(this.roomId); }
  private sendInventory(client: Client) {
    const inventory = this.game.inventoryFor(client.sessionId);
    if (inventory) client.send('inventory', inventory);
  }
  private sync() {
    if(!this.game) return;
    this.game.tick(this.clockNow());
    mirror(this.state,this.game.world());
    if(this.lastPhase!==this.game.phase) {
      if(this.game.phase==='lobby') void this.unlock();
      this.lastPhase=this.game.phase;
    }
    for(const client of this.clients) {
      if(!this.subscribed.has(client.sessionId))continue;
      const player = this.game.players.get(client.sessionId);
      if (player) this.terrain.update(client, player, this.game.phase === 'playing' && player.context === 'world');
      const combat=this.game.combatFor(client.sessionId); const key=combat?`${combat.id}:${combat.revision}`:'none';
      const previous=this.lastCombat.get(client.sessionId);
      if(previous!==key) {
        // A new lobby client has no combat yet; avoid emitting before its SDK listeners attach.
        if(combat || (previous!==undefined && previous!=='none'))client.send('combat',combat,{afterNextPatch:true});
        this.lastCombat.set(client.sessionId,key);
      }
    }
  }
}
export async function createGameServer(port=2567,options:GameOptions={}) {
  roomOptions=options;
  const http=createHttpServer();
  const server=new Server({greet:false,gracefullyShutdown:false,
    transport:new WebSocketTransport({server:http,maxPayload:16*1024}),
    express:app=>{
      app.use(cors());
      app.get('/api/health',(_req,res)=>res.json({ok:true,version:'0.1.0',maxPlayers:64,maxCombatPlayers:6}));
      app.get('/api/rooms',(_req,res)=>res.json([...rooms.values()].filter(r=>r.visibility==='public'&&r.game.phase==='lobby').map(r=>({code:r.roomId,players:r.game.players.size,maxPlayers:64,host:r.game.players.get(r.game.hostId)?.name??'Colonie'}))));
      app.use('/graphics',express.static(path.join(root,'Graphics'),{maxAge:'1d'}));
      const dist=path.join(root,'apps/web/dist');
      if(existsSync(path.join(dist,'index.html'))) {app.use(express.static(dist)); app.get('/{*path}',(_req,res)=>res.sendFile(path.join(dist,'index.html')));}
    }});
  server.define('colony',ColonyRoom).filterBy(['visibility']);
  await server.listen(port,'0.0.0.0');
  const address=http.address(); const actualPort=typeof address==='object'&&address?address.port:port;
  return {server,port:actualPort,rooms,close:()=>server.gracefullyShutdown(false)};
}
