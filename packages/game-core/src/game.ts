import { ACTIONS, RULES, distance, walkable, type Ack, type Avatar, type Choice, type CombatActor, type CombatView, type Command, type MonsterView, type PlayerView, type Point, type WorldView } from '@kanamah/protocol';

interface Player extends PlayerView { path: Point[]; nextStep: number; repairAt: number; disconnectedAt: number }
interface Monster extends MonsterView { nextStep: number }
interface Combat extends CombatView { x: number; y: number; resolveAt: number }
export interface GameOptions { turnMs?: number; waveIntervalMs?: number; totalWaves?: number; monsterStepMs?: number; waveSize?: number }
const hash = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const heart = { x: RULES.heartX, y: RULES.heartY };
const neighbors = ({ x, y }: Point): Point[] => [{x:x+1,y},{x:x-1,y},{x,y:y+1},{x,y:y-1}].filter(p => walkable(p.x, p.y));

export class Colony {
  phase: WorldView['phase'] = 'lobby';
  players = new Map<string, Player>();
  monsters = new Map<string, Monster>();
  combats = new Map<string, Combat>();
  hostId = ''; heartHp: number = RULES.heartHp; wave = 0; nextWaveAt = 0; endsAt = 0;
  now: number; sequence = 0; private options: Required<GameOptions>;
  private commands = new Map<string, Map<string, Ack>>();
  constructor(public code: string, now: number, options: GameOptions = {}) {
    this.now = now;
    this.options = { turnMs: options.turnMs ?? RULES.turnMs, waveIntervalMs: options.waveIntervalMs ?? RULES.waveIntervalMs,
      totalWaves: options.totalWaves ?? RULES.totalWaves, monsterStepMs: options.monsterStepMs ?? RULES.monsterStepMs, waveSize: options.waveSize ?? 0 };
  }
  addPlayer(id: string, name: string, avatar: Avatar) {
    if (this.phase !== 'lobby' || this.players.size >= RULES.maxPlayers) throw new Error('Cette partie ne peut plus accueillir de joueur.');
    if (this.players.has(id)) throw new Error('Ce personnage existe déjà.');
    const order = ++this.sequence; const spawn = this.spawn(order);
    this.players.set(id, { id, name, avatar, ...spawn, hp: RULES.playerHp, maxHp: RULES.playerHp, mp: 6,
      context:'world', combatId:'', deaths:0, respawnAt:0, connected:true, ready:false, loaded:false,
      order, path:[], nextStep:0, repairAt:0, disconnectedAt:0 });
    if (!this.hostId) this.hostId = id;
    for (const p of this.players.values()) p.ready = false;
  }
  setConnected(id: string, connected: boolean) {
    const p = this.players.get(id); if (!p) return;
    p.connected = connected; p.disconnectedAt = connected ? 0 : this.now;
    for (const f of this.combats.values()) { const actor = f.actors.find(a => a.id === id); if (actor) {actor.connected = connected; f.revision++;} }
  }
  leave(id: string) {
    const p = this.players.get(id); if (!p) return;
    if (this.phase === 'lobby' || this.phase === 'loading') {
      this.players.delete(id); this.commands.delete(id);
      if (this.phase === 'loading') this.phase = 'lobby';
      for (const other of this.players.values()) other.ready = false;
      if (this.hostId === id) this.hostId = this.players.keys().next().value ?? '';
    } else this.setConnected(id, false);
  }
  command(id: string, command: Command): Ack {
    let seen = this.commands.get(id); if (!seen) this.commands.set(id, seen = new Map());
    const previous = seen.get(command.commandId); if (previous) return previous;
    let ack: Ack;
    try { this.apply(id, command); ack = {commandId:command.commandId,ok:true}; }
    catch (error) { ack = {commandId:command.commandId,ok:false,error:error instanceof Error ? error.message : 'Action refusée.'}; }
    seen.set(command.commandId, ack); if (seen.size > 256) seen.delete(seen.keys().next().value!);
    return ack;
  }
  private apply(id: string, c: Command) {
    const p = this.players.get(id); if (!p || !p.connected) throw new Error('Personnage indisponible.');
    if (c.type === 'ready') { if (this.phase !== 'lobby') throw new Error('La partie a déjà commencé.'); p.ready = c.ready; return; }
    if (c.type === 'start') {
      if (id !== this.hostId || this.phase !== 'lobby') throw new Error('Seul l’organisateur peut lancer.');
      if (![...this.players.values()].every(p => p.ready && p.connected)) throw new Error('Tous les joueurs doivent être prêts.');
      this.phase = 'loading'; this.endsAt = this.now + 30_000;
      for (const player of this.players.values()) player.loaded = false;
      return;
    }
    if (c.type === 'loaded') {
      if (this.phase !== 'loading') return;
      p.loaded = true;
      if ([...this.players.values()].every(p => p.loaded && p.connected)) { this.phase = 'playing'; this.nextWaveAt = this.now + 5_000; this.endsAt = 0; }
      return;
    }
    if (this.phase !== 'playing') throw new Error('La partie n’est pas en cours.');
    if (c.type === 'move') {
      if (p.context !== 'world') throw new Error('Vous ne pouvez pas vous déplacer maintenant.');
      if (!walkable(c.x,c.y)) throw new Error('Cette case n’est pas accessible.');
      p.path = this.path(p, c); return;
    }
    if (c.type === 'join') {
      const f = this.combats.get(c.combatId);
      if (!f || f.outcome) throw new Error('Ce combat est terminé.');
      if (p.context !== 'world') throw new Error('Vous êtes déjà occupé.');
      if (distance(p,f) > RULES.joinRadius) throw new Error('Approchez-vous de l’épée pour rejoindre.');
      if (f.phase !== 'planning') throw new Error('Résolution en cours. Réessayez au prochain tour.');
      if (f.actors.filter(a => a.side === 'player' && a.hp > 0).length >= RULES.maxCombatPlayers) throw new Error('Ce combat est complet (6/6).');
      this.enter(p,f); return;
    }
    if (c.type === 'repair') {
      if (p.context !== 'world' || distance(p,heart) > 5) throw new Error('Approchez-vous du Heart of the City.');
      if (this.now < p.repairAt) throw new Error('Vous pourrez réparer de nouveau dans quelques secondes.');
      if (this.heartHp >= RULES.heartHp) throw new Error('Le bâtiment est déjà intact.');
      this.heartHp = Math.min(RULES.heartHp,this.heartHp+15); p.repairAt = this.now + 8_000; return;
    }
    const f = this.combats.get(c.combatId);
    if (!f || p.combatId !== f.id || p.context !== 'combat') throw new Error('Vous ne participez pas à ce combat.');
    if (f.phase !== 'planning' || this.now >= f.deadline || f.turn !== c.turn) throw new Error('Ce tour est clos.');
    if (f.choices[id]) throw new Error('Votre action est déjà confirmée.');
    if (p.mp < ACTIONS[c.kind].cost) throw new Error('Pas assez de points de magie.');
    const target = f.actors.find(a => a.id === c.target && a.hp > 0);
    if (c.kind !== 'guard' && (!target || target.side !== (c.kind === 'heal' ? 'player' : 'monster'))) throw new Error('Cible invalide.');
    f.choices[id] = {kind:c.kind,target:c.kind === 'guard' ? id : c.target}; f.revision++;
    const live = f.actors.filter(a => a.side === 'player' && a.hp > 0);
    if (live.every(a => f.choices[a.id])) this.resolve(f);
  }
  tick(now: number) {
    this.now = Math.max(this.now, now);
    if (this.phase === 'loading' && now >= this.endsAt) { this.phase='lobby'; for (const p of this.players.values()) p.ready=false; }
    if (this.phase !== 'playing') return;
    const allAbsent = [...this.players.values()].every(p => !p.connected && now-p.disconnectedAt >= RULES.reconnectMs);
    if (allAbsent) { this.finish('abandoned'); return; }
    for (const p of this.players.values()) {
      if (p.context === 'respawning' && now >= p.respawnAt) {
        Object.assign(p,this.spawn(p.order),{context:'world',hp:p.maxHp,mp:6,respawnAt:0,combatId:''});
      }
      if (p.context === 'world' && p.connected && p.path.length && now >= p.nextStep) {
        Object.assign(p,p.path.shift()); p.nextStep=now+RULES.playerStepMs;
      }
    }
    for (const f of [...this.combats.values()]) {
      if (f.phase === 'planning' && now >= f.deadline) this.resolve(f);
      else if (f.phase === 'resolving' && now >= f.resolveAt) {
        if (f.outcome) this.endCombat(f);
        else {f.phase='planning'; f.turn++; f.deadline=now+this.options.turnMs; f.choices={}; f.revision++;}
      }
    }
    if (this.wave < this.options.totalWaves && now >= this.nextWaveAt) this.spawnWave();
    for (const m of [...this.monsters.values()]) {
      const intercept = [...this.players.values()].find(p => p.connected && p.context === 'world' && distance(p,m)<=1);
      if (intercept) { this.engage(intercept,m); continue; }
      if (now < m.nextStep) continue;
      m.nextStep = now + this.options.monsterStepMs;
      if (distance(m,heart)<=4) { this.heartHp = Math.max(0,this.heartHp - (4+m.wave)); }
      else {
        const step = this.path(m, {x:24,y:18})[0]; if (step) Object.assign(m,step);
      }
    }
    if (this.heartHp<=0) this.finish('defeat');
    else if (this.wave === this.options.totalWaves && !this.monsters.size && !this.combats.size) this.finish('victory');
  }
  spawnWave() {
    this.wave++; this.nextWaveAt=this.now+this.options.waveIntervalMs;
    const budget = RULES.maxMonsters-this.monsters.size-[...this.combats.values()].reduce((s,f)=>s+f.actors.filter(a=>a.side==='monster'&&a.hp>0).length,0);
    const count = Math.min(budget, this.options.waveSize || (3+this.wave*2)*Math.max(1,Math.ceil(this.players.size/4)));
    for (let i=0;i<count;i++) {
      const id=`m${++this.sequence}`; const side=i%4, t=2+(hash(id)%(side<2?RULES.height-4:RULES.width-4));
      const x=side===0?1:side===1?RULES.width-2:t, y=side===2?1:side===3?RULES.height-2:t;
      const hp=38+this.wave*8;
      this.monsters.set(id,{id,x,y,hp,maxHp:hp,wave:this.wave,nextStep:this.now+this.options.monsterStepMs+(i%5)*150});
    }
  }
  engage(p: Player, m: Monster): Combat {
    const id=`c${++this.sequence}`;
    const f: Combat = {id,x:m.x,y:m.y,turn:1,phase:'planning',deadline:this.now+this.options.turnMs,
      actors:[{id:m.id,name:`Rampant · vague ${m.wave}`,side:'monster',hp:m.hp,maxHp:m.maxHp,mp:0,avatar:'snake',initiative:hash(m.id)%100,guarded:false,connected:true}],
      choices:{},events:[],outcome:'',revision:1,resolveAt:0};
    this.monsters.delete(m.id); this.combats.set(id,f); this.enter(p,f); return f;
  }
  private enter(p: Player,f: Combat) {
    p.context='combat'; p.combatId=f.id; p.path=[];
    f.actors=f.actors.filter(a=>a.id!==p.id); delete f.choices[p.id];
    f.actors.push({id:p.id,name:p.name,side:'player',hp:p.hp,maxHp:p.maxHp,mp:p.mp,avatar:p.avatar,initiative:hash(p.id)%100,guarded:false,connected:p.connected});
    f.actors.sort((a,b)=>b.initiative-a.initiative||a.id.localeCompare(b.id)); f.revision++;
  }
  private resolve(f: Combat) {
    if (f.phase !== 'planning') return;
    f.phase='resolving'; f.events=[];
    for (const actor of f.actors) {
      if (actor.hp<=0) continue;
      actor.guarded=false;
      if (actor.side==='monster') {
        const targets=f.actors.filter(a=>a.side==='player'&&a.hp>0); if (!targets.length) break;
        const target=targets[(hash(actor.id)+f.turn)%targets.length];
        const damage=Math.ceil((11+this.wave*2)*(target.guarded ? .5 : 1)); this.damage(f,actor,target,damage);
      } else {
        const choice: Choice=f.choices[actor.id]??{kind:'guard',target:actor.id};
        const target=f.actors.find(a=>a.id===choice.target&&a.hp>0);
        if (choice.kind==='guard' || !target || actor.mp<ACTIONS[choice.kind].cost) {
          actor.guarded=true; f.events.push({kind:'guard',source:actor.id,text:`${actor.name} se défend.`});
        } else {
          actor.mp-=ACTIONS[choice.kind].cost;
          if (choice.kind==='heal') {
            const amount=Math.min(30,target.maxHp-target.hp); target.hp+=amount;
            f.events.push({kind:'heal',source:actor.id,target:target.id,amount,text:`${actor.name} rend ${amount} PV à ${target.name}.`});
          } else this.damage(f,actor,target,choice.kind==='strike'?32:18);
        }
        actor.mp=Math.min(6,actor.mp+1);
      }
    }
    for (const a of f.actors.filter(a=>a.side==='player')) {
      const p=this.players.get(a.id); if (!p) continue;
      p.hp=a.hp; p.mp=a.mp;
      if (a.hp<=0 && p.context==='combat') this.die(p);
    }
    const enemyAlive=f.actors.some(a=>a.side==='monster'&&a.hp>0), playerAlive=f.actors.some(a=>a.side==='player'&&a.hp>0);
    f.outcome=!playerAlive?'defeat':!enemyAlive?'victory':'';
    f.resolveAt=this.now+Math.min(3500,1000+f.events.length*350); f.revision++;
  }
  private damage(f: Combat,source: CombatActor,target: CombatActor,amount: number) {
    target.hp=Math.max(0,target.hp-amount);
    f.events.push({kind:'damage',source:source.id,target:target.id,amount,text:`${source.name} inflige ${amount} dégâts à ${target.name}.`});
    if (!target.hp) f.events.push({kind:'death',target:target.id,text:`${target.name} est hors combat.`});
  }
  die(p: Player) {
    if (p.context==='respawning') return;
    p.deaths++; p.hp=0; p.context='respawning'; p.respawnAt=this.now+RULES.respawnStepMs*p.deaths; p.combatId=''; p.path=[];
  }
  private endCombat(f: Combat) {
    for (const a of f.actors) {
      if (a.side==='player'&&a.hp>0) {
        const p=this.players.get(a.id); if (p) Object.assign(p,{context:'world',combatId:'',x:f.x,y:f.y,nextStep:this.now+500});
      } else if (a.side==='monster'&&a.hp>0) this.monsters.set(a.id,{id:a.id,x:f.x,y:f.y,hp:a.hp,maxHp:a.maxHp,wave:this.wave,nextStep:this.now+1000});
    }
    this.combats.delete(f.id);
  }
  private finish(phase: 'victory'|'defeat'|'abandoned') {
    this.phase=phase; this.combats.clear();
    for (const p of this.players.values()) { p.path=[]; p.respawnAt=0; p.combatId=''; if(p.hp>0)p.context='world'; }
  }
  private spawn(order: number): Point {
    const candidates: Point[]=[];
    for(let y=17;y<=21;y++) for(let x=19;x<=29;x++) if(walkable(x,y)) candidates.push({x,y});
    return candidates[(order-1)%candidates.length];
  }
  path(from: Point,to: Point): Point[] {
    if (from.x===to.x&&from.y===to.y) return [];
    const key=(p:Point)=>p.y*RULES.width+p.x;
    const queue=[{x:from.x,y:from.y}], visited=new Map<number,Point|null>([[key(from),null]]);
    for(let head=0;head<queue.length;head++) {
      const cur=queue[head];
      if(cur.x===to.x&&cur.y===to.y) {
        const result:Point[]=[]; let p:Point|null=cur;
        while(p && key(p)!==key(from)) {result.push(p);p=visited.get(key(p))??null;}
        return result.reverse();
      }
      for(const n of neighbors(cur)) if(!visited.has(key(n))) {visited.set(key(n),cur);queue.push(n);}
    }
    return [];
  }
  world(): WorldView {
    return {code:this.code,phase:this.phase,hostId:this.hostId,heartHp:this.heartHp,heartMaxHp:RULES.heartHp,
      wave:this.wave,nextWaveAt:this.nextWaveAt,serverNow:this.now,endsAt:this.endsAt,
      players:Object.fromEntries([...this.players].map(([id,{path,nextStep,repairAt,disconnectedAt,...p}])=>[id,p])),
      monsters:Object.fromEntries([...this.monsters].map(([id,{nextStep,...m}])=>[id,m])),
      fights:Object.fromEntries([...this.combats].map(([id,f])=>[id,{id,x:f.x,y:f.y,count:f.actors.filter(a=>a.side==='player'&&a.hp>0).length,turn:f.turn,phase:f.phase}]))};
  }
  combatFor(id: string): CombatView|null {
    const p=this.players.get(id); const f=p?.combatId?this.combats.get(p.combatId):undefined;
    if(!f) return null;
    const {x,y,resolveAt,...view}=f; return structuredClone(view);
  }
}
