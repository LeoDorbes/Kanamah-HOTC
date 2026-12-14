import {
  ACTIONS, COLONY_SERVICES, COOP_XP_PERCENT_PER_ALLY, HEART_POSITION, MAX_PLAYER_LEVEL, MONSTERS, MONSTER_PROGRESSION,
  PLAYER_RALLY, RULES, SURVIVAL, characterStats, combatDamage, distance, gameNavigation, getClass, healingPower, maximumHp, maximumMp,
  monsterLevelAt, monsterSpawnZones, monsterStatsAt, walkable, WORLD_MOVE_RANGE, xpForNextLevel,
  type Ack, type ClassId, type Choice, type CombatActor, type CombatView, type Command,
  type InventoryView, type MonsterType, type MonsterView, type PlayerView, type Point, type Stats, type SurvivalPhase, type WorldView,
} from '@kanamah/protocol';
import { createInventory, transferItem } from './inventory.ts';
import { followPath, steer } from './movement.ts';
import { phaseAt, spawnCreditBetween, type SurvivalSettings } from './survival.ts';

interface Player extends PlayerView {
  inventory: InventoryView;
  stats: Stats;
  lastCombatResult?: { id: string; turn: number };
  path: Point[]; steering: { direction: Point; expiresAt: number } | null;
  repairAt: number; disconnectedAt: number;
}
interface Monster extends MonsterView { xpReward: number; path?: Point[]; moveAfter: number; nextAttackAt: number }
interface Combat extends CombatView { x: number; y: number; resolveAt: number; xpBudget: number }
export interface GameOptions {
  turnMs?: number;
  survival?: Partial<SurvivalSettings>;
  random?: () => number;
  debug?: boolean;
  debugStartMinute?: number;
  expedition?: {
    navigation: Pick<typeof gameNavigation, 'walkable' | 'clearPath' | 'findPath'>;
    spawns: readonly {point: Point}[];
    routeToHeart(point: Point): Point[];
  };
}
const hash = (id: string) => [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const heartApproach = { x: RULES.heartX, y: RULES.heartY + 2 };
const pathToHeart = gameNavigation.toward(heartApproach);
const xpUnits = 100;

function playerProfile(avatar: ClassId, level: number, inventory: InventoryView) {
  const stats = characterStats(avatar, level, inventory.equipment);
  return { stats, maxHp: maximumHp(stats), maxMp: maximumMp(stats) };
}

const startSide = Math.ceil(Math.sqrt(RULES.maxPlayers));
const startPositions = Array.from({ length: startSide ** 2 }, (_, index) => {
  const center = (startSide - 1) / 2;
  return {
    x: PLAYER_RALLY.x + (index % startSide - center) * RULES.playerStartSpacing,
    y: PLAYER_RALLY.y + (Math.floor(index / startSide) - center) * RULES.playerStartSpacing,
  };
}).filter(point => walkable(point.x, point.y)).sort((a, b) => distance(a, PLAYER_RALLY) - distance(b, PLAYER_RALLY));

export class Colony {
  phase: WorldView['phase'] = 'lobby';
  players = new Map<string, Player>();
  monsters = new Map<string, Monster>();
  combats = new Map<string, Combat>();
  hostId = ''; heartHp: number = RULES.heartHp; endsAt = 0;
  startedAt = 0; survivalPhase: SurvivalPhase = 'preparation'; phaseEndsAt = 0; invasionNumber = 0;
  now: number; sequence = 0;
  private readonly turnMs: number;
  private readonly debug: boolean;
  private readonly debugOffsetMs: number;
  private readonly survival: SurvivalSettings;
  private readonly spawnZones: ReturnType<typeof monsterSpawnZones>;
  private readonly expedition: GameOptions['expedition'];
  private readonly navigation: Pick<typeof gameNavigation, 'walkable' | 'clearPath' | 'findPath'>;
  private readonly random: () => number;
  private spawnCredit = 0;
  private nextSpawnCost: number;
  private commands = new Map<string, Map<string, Ack>>();
  constructor(public code: string, now: number, options: GameOptions = {}) {
    this.now = now;
    this.turnMs = options.turnMs ?? RULES.turnMs;
    this.debug = options.debug ?? false;
    const debugMinute = options.debugStartMinute ?? 0;
    this.debugOffsetMs = this.debug && Number.isInteger(debugMinute) && debugMinute >= 0 && debugMinute <= 1_440
      ? debugMinute * 60_000 : 0;
    this.survival = { ...SURVIVAL, ...options.survival };
    if (this.debug) this.survival.preparationMs = 10_000;
    this.spawnZones = monsterSpawnZones(this.survival.spawnCornerInset, this.survival.spawnCornerSize);
    this.expedition = options.expedition;
    this.navigation = this.expedition?.navigation ?? gameNavigation;
    this.random = options.random ?? Math.random;
    this.nextSpawnCost = this.rollSpawnCost() * this.survival.firstSpawnIntervalFraction;
  }
  addPlayer(id: string, name: string, avatar: ClassId) {
    if (this.phase !== 'lobby' || this.players.size >= RULES.maxPlayers) throw new Error('Cette partie ne peut plus accueillir de joueur.');
    if (this.players.has(id)) throw new Error('Ce personnage existe déjà.');
    const order = ++this.sequence; const spawn = this.spawn(order);
    const inventory = createInventory();
    const level = Math.min(MAX_PLAYER_LEVEL, monsterLevelAt(this.debugOffsetMs));
    const profile = playerProfile(avatar, level, inventory);
    this.players.set(id, { id, name, avatar, level, xp: 0, skillPoints: level - 1, ...spawn, ...profile, hp: profile.maxHp, mp: profile.maxMp,
      context:'world', combatId:'', deaths:0, respawnAt:0, connected:true, ready:false, loaded:false,
      order, path:[], steering:null, repairAt:0, disconnectedAt:0, inventory });
    if (!this.hostId) this.hostId = id;
    for (const p of this.players.values()) p.ready = false;
  }
  setConnected(id: string, connected: boolean) {
    const p = this.players.get(id); if (!p) return;
    p.connected = connected; p.disconnectedAt = connected ? 0 : this.now;
    if (!connected) { p.path = []; p.steering = null; }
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
    try { ack = {commandId:command.commandId,ok:true,...this.apply(id, command)}; }
    catch (error) { ack = {commandId:command.commandId,ok:false,error:error instanceof Error ? error.message : 'Action refusée.'}; }
    seen.set(command.commandId, ack); if (seen.size > 256) seen.delete(seen.keys().next().value!);
    return ack;
  }
  private apply(id: string, c: Command) {
    const p = this.players.get(id); if (!p || !p.connected) throw new Error('Personnage indisponible.');
    if (c.type === 'chooseClass') {
      if (this.phase !== 'lobby') throw new Error('La classe se choisit dans le salon.');
      if (p.avatar !== c.classId) {
        const profile = playerProfile(c.classId, p.level, p.inventory);
        Object.assign(p, profile, { avatar: c.classId, hp: profile.maxHp, mp: profile.maxMp, ready: false });
      }
      return;
    }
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
      if ([...this.players.values()].every(p => p.loaded && p.connected)) {
        this.phase = 'playing';
        this.startedAt = this.now;
        this.phaseEndsAt = this.now + this.survival.preparationMs;
        this.endsAt = 0;
        if (this.debug) {
          this.addMonster({ x: PLAYER_RALLY.x + 4.5, y: PLAYER_RALLY.y }, 'rampant');
          if (this.debugOffsetMs >= MONSTER_PROGRESSION.spectreAfterMs) {
            this.addMonster({ x: PLAYER_RALLY.x - 4.5, y: PLAYER_RALLY.y }, 'spectre');
          }
        }
      }
      return;
    }
    if (this.phase !== 'playing') throw new Error('La partie n’est pas en cours.');
    if (c.type === 'transferItem') {
      if (p.context !== 'world') throw new Error('L’inventaire est accessible sur la carte.');
      transferItem(p.inventory, c);
      Object.assign(p, playerProfile(p.avatar, p.level, p.inventory));
      p.hp = Math.min(p.hp, p.maxHp);
      p.mp = Math.min(p.mp, p.maxMp);
      return;
    }
    if (c.type === 'move') {
      if (p.context !== 'world') throw new Error('Vous ne pouvez pas vous déplacer maintenant.');
      if (this.expedition && distance(p, c) > WORLD_MOVE_RANGE) throw new Error('Choisissez une destination plus proche.');
      if (!this.navigation.walkable(c.x, c.y)) throw new Error('Cet endroit n’est pas accessible.');
      const path = this.navigation.findPath(p, { x: c.x, y: c.y });
      if (!path.length) throw new Error('Aucun chemin vers cet endroit.');
      p.steering = null;
      p.path = path;
      return;
    }
    if (c.type === 'steer') {
      if (p.context !== 'world') throw new Error('Vous ne pouvez pas vous déplacer maintenant.');
      if (c.dx === 0 && c.dy === 0) p.steering = null;
      else {
        p.path = [];
        p.steering = { direction: { x: c.dx, y: c.dy }, expiresAt: this.now + RULES.steeringTimeoutMs };
      }
      return;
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
    if (c.type === 'talk') {
      const vendor = COLONY_SERVICES.find(service => service.id === c.vendorId);
      if (!vendor || p.context !== 'world' || distance(p, vendor.position) > RULES.vendorTalkRadius || !this.navigation.clearPath(p, vendor.position)) {
        throw new Error('Approchez-vous du vendeur pour lui parler.');
      }
      return { vendorId: vendor.id };
    }
    if (c.type === 'repair') {
      if (p.context !== 'world' || distance(p, HEART_POSITION) > RULES.repairRadius) throw new Error('Approchez-vous du Heart of the City.');
      if (this.now < p.repairAt) throw new Error('Vous pourrez réparer de nouveau dans quelques secondes.');
      if (this.heartHp >= RULES.heartHp) throw new Error('Le bâtiment est déjà intact.');
      this.heartHp = Math.min(RULES.heartHp,this.heartHp+RULES.repairHp); p.repairAt = this.now + RULES.repairCooldownMs; return;
    }
    const f = this.combats.get(c.combatId);
    if (!f || p.combatId !== f.id || p.context !== 'combat') throw new Error('Vous ne participez pas à ce combat.');
    if (f.phase !== 'planning' || this.now >= f.deadline || f.turn !== c.turn) throw new Error('Ce tour est clos.');
    if (f.choices[id]) throw new Error('Votre action est déjà confirmée.');
    if (!getClass(p.avatar).actions.some(kind => kind === c.kind)) throw new Error('Cette action n’est pas disponible pour votre classe.');
    const action = ACTIONS[c.kind];
    if (p.mp < action.cost) throw new Error('Pas assez de points de magie.');
    const target = f.actors.find(a => a.id === c.target && a.hp > 0);
    if (action.target !== 'self' && target?.side !== action.target) throw new Error('Cible invalide.');
    f.choices[id] = { kind: c.kind, target: action.target === 'self' ? id : c.target };
    f.revision++;
    const live = f.actors.filter(a => a.side === 'player' && a.hp > 0);
    if (live.every(a => f.choices[a.id])) this.resolve(f);
  }
  tick(now: number) {
    const previous = this.now;
    this.now = Math.max(this.now, now);
    const movementFrom = Math.max(previous, this.now - 150);
    if (this.phase === 'loading' && now >= this.endsAt) { this.phase='lobby'; for (const p of this.players.values()) p.ready=false; }
    if (this.phase !== 'playing') return;
    const allAbsent = [...this.players.values()].every(p => !p.connected && now-p.disconnectedAt >= RULES.reconnectMs);
    if (allAbsent) { this.finish('abandoned'); return; }
    for (const p of this.players.values()) {
      if (p.context === 'respawning' && now >= p.respawnAt) {
        Object.assign(p,this.spawn(p.order),{context:'world',hp:p.maxHp,mp:p.maxMp,respawnAt:0,combatId:''});
      }
      if (p.context !== 'world' || !p.connected) continue;
      if (p.steering) {
        const milliseconds = Math.max(0, Math.min(this.now, p.steering.expiresAt) - movementFrom);
        steer(p, p.steering.direction, RULES.playerSpeed * milliseconds / 1000, this.navigation.clearPath);
        if (this.now >= p.steering.expiresAt) p.steering = null;
      } else {
        followPath(p, p.path, RULES.playerSpeed * (this.now - movementFrom) / 1000);
      }
    }
    for (const f of [...this.combats.values()]) {
      if (f.phase === 'planning' && now >= f.deadline) this.resolve(f);
      else if (f.phase === 'resolving' && now >= f.resolveAt) {
        if (f.outcome) this.endCombat(f);
        else {f.phase='planning'; f.turn++; f.deadline=now+this.turnMs; f.choices={}; f.revision++;}
      }
    }
    const connectedPlayers = [...this.players.values()].filter(player => player.connected);
    const activePlayers = connectedPlayers.filter(player => player.context === 'world');
    this.updateSurvival(previous, connectedPlayers.length, activePlayers);
    if (this.survivalPhase === 'preparation' && !this.debug) return;
    for (const monster of this.monsters.values()) {
      const atHeart = distance(monster, HEART_POSITION) <= this.survival.monsterHeartAttackRadius;
      const milliseconds = this.now - Math.max(movementFrom, monster.moveAfter);
      if (!atHeart && milliseconds > 0) {
        monster.path ??= this.expedition?.routeToHeart(monster) ?? pathToHeart(monster);
        followPath(monster, monster.path, RULES.monsterSpeed * milliseconds / 1000);
        monster.nextAttackAt = this.now + RULES.monsterAttackMs;
      }

      const intercept = activePlayers.find(p => p.context === 'world' && distance(p, monster) <= RULES.interceptRadius && this.navigation.clearPath(p, monster));
      if (intercept) { this.engage(intercept, monster); continue; }
      if (atHeart && now >= monster.nextAttackAt) {
        this.heartHp = Math.max(0, this.heartHp - this.survival.monsterHeartDamage);
        monster.nextAttackAt = this.now + RULES.monsterAttackMs;
      }
    }
    if (this.heartHp<=0) this.finish('defeat');
  }

  private updateSurvival(previous: number, playerCount: number, activePlayers: Player[]) {
    const elapsed = this.now - this.startedAt;
    const current = phaseAt(elapsed, this.survival);
    this.survivalPhase = current.phase;
    this.phaseEndsAt = this.startedAt + current.untilMs;
    this.invasionNumber = current.invasionNumber;
    if (current.phase === 'preparation') return;

    // Each encounter removes one monster from the map and holds it until resolution.
    let remaining = this.survival.maxActiveMonsters - this.monsters.size - this.combats.size;
    const from = Math.max(0, previous - this.startedAt, elapsed - this.survival.maxSpawnCatchupMs);
    this.spawnCredit += spawnCreditBetween(from, elapsed, playerCount, this.survival);
    while (this.spawnCredit >= this.nextSpawnCost && remaining > 0) {
      this.spawnCredit -= this.nextSpawnCost;
      this.nextSpawnCost = this.rollSpawnCost();
      if (this.spawnMonster(activePlayers)) remaining--;
    }
    if (remaining <= 0) this.spawnCredit = 0;
  }

  private rollSpawnCost(): number {
    return Math.max(0.01, 1 + (2 * this.random() - 1) * this.survival.spawnJitter);
  }

  private spawnMonster(activePlayers: Player[]): boolean {
    const { spawnLocationAttempts, spawnClearanceFromPlayer } = this.survival;
    if (this.expedition) {
      const available = this.expedition.spawns.filter(({point}) =>
        activePlayers.every(player => distance(player, point) >= spawnClearanceFromPlayer));
      const spawn = available[Math.floor(this.random() * available.length)];
      if (!spawn) return false;
      this.spawnTypeAt(spawn.point);
      return true;
    }
    for (let i = 0; i < spawnLocationAttempts; i++) {
      const zone = this.spawnZones[Math.floor(this.random() * this.spawnZones.length)];
      const point = {
        x: zone.left + this.random() * (zone.right - zone.left),
        y: zone.top + this.random() * (zone.bottom - zone.top),
      };
      if (!this.navigation.walkable(point.x, point.y) || activePlayers.some(player => distance(player, point) < spawnClearanceFromPlayer)) continue;
      this.spawnTypeAt(point);
      return true;
    }
    return false;
  }

  private spawnTypeAt(point: Point) {
    const spectreAvailable = this.monsterAge() >= MONSTER_PROGRESSION.spectreAfterMs;
    this.addMonster(point, spectreAvailable && this.random() < MONSTER_PROGRESSION.spectreChance ? 'spectre' : 'rampant');
  }

  private monsterAge() {
    return this.now - this.startedAt + this.debugOffsetMs;
  }

  private addMonster(point: Point, type: MonsterType) {
    const id = `m${++this.sequence}`;
    const level = monsterLevelAt(this.monsterAge());
    const hp = maximumHp(monsterStatsAt(type, level));
    this.monsters.set(id, {
      id, ...point, type, level, xpReward: MONSTERS[type].xpReward, hp, maxHp: hp,
      moveAfter: this.now, nextAttackAt: 0,
    });
  }
  engage(p: Player, m: Monster): Combat {
    const id=`c${++this.sequence}`;
    const profile = MONSTERS[m.type];
    const enemy: CombatActor = {
      id: m.id, name: profile.name, side: 'monster', level: m.level, monsterType: m.type,
      hp: m.hp, maxHp: m.maxHp, mp: 0, maxMp: 0, stats: monsterStatsAt(m.type, m.level),
      initiative: profile.initiative, guarded: false, connected: true,
    };
    const f: Combat = {id,x:m.x,y:m.y,turn:1,phase:'planning',deadline:this.now+this.turnMs,
      actors:[enemy], xpBudget: m.xpReward,
      choices:{},events:[],outcome:'',revision:1,resolveAt:0};
    this.monsters.delete(m.id); this.combats.set(id,f); this.enter(p,f); return f;
  }
  private enter(p: Player,f: Combat) {
    p.context='combat'; p.combatId=f.id; p.path=[]; p.steering=null;
    f.actors=f.actors.filter(a=>a.id!==p.id); delete f.choices[p.id];
    f.actors.push({
      id: p.id, name: p.name, side: 'player', avatar: p.avatar, level: p.level,
      hp: p.hp, maxHp: p.maxHp, mp: p.mp, maxMp: p.maxMp, stats: { ...p.stats },
      initiative: getClass(p.avatar).initiative, guarded: false, connected: p.connected,
    });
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
        const attack = MONSTERS[actor.monsterType].attack;
        this.damage(f, actor, target, combatDamage(actor.stats, target.stats, attack, target.guarded));
      } else {
        const choice: Choice=f.choices[actor.id]??{kind:'guard',target:actor.id};
        const action = ACTIONS[choice.kind];
        const target=f.actors.find(a=>a.id===choice.target&&a.hp>0);
        if (action.effect === 'guard' || !target || actor.mp < action.cost) {
          actor.guarded=true; f.events.push({kind:'guard',source:actor.id,text:`${actor.name} se défend.`});
        } else {
          actor.mp -= action.cost;
          if (action.effect === 'heal') {
            const amount = Math.min(healingPower(actor.stats, action.power), target.maxHp - target.hp);
            target.hp += amount;
            f.events.push({kind:'heal',source:actor.id,target:target.id,amount,text:`${actor.name} rend ${amount} PV à ${target.name}.`});
          } else {
            this.damage(f, actor, target, combatDamage(actor.stats, target.stats, action, target.guarded));
          }
        }
        actor.mp = Math.min(actor.maxMp, actor.mp + 1);
      }
    }
    for (const a of f.actors.filter(a=>a.side==='player')) {
      const p=this.players.get(a.id); if (p?.combatId !== f.id) continue;
      p.hp=a.hp; p.mp=a.mp;
      if (a.hp <= 0 && p.context === 'combat') {
        p.lastCombatResult = { id: f.id, turn: f.turn };
        this.die(p);
      }
    }
    const enemyAlive=f.actors.some(a=>a.side==='monster'&&a.hp>0), playerAlive=f.actors.some(a=>a.side==='player'&&a.hp>0);
    f.outcome=!playerAlive?'defeat':!enemyAlive?'victory':'';
    if (f.outcome === 'victory') this.rewardVictory(f);
    f.resolveAt=this.now+Math.min(3500,1000+f.events.length*350); f.revision++;
  }

  private rewardVictory(fight: Combat) {
    const members = fight.actors.flatMap(actor => {
      if (actor.side !== 'player' || actor.hp <= 0) return [];
      const player = this.players.get(actor.id);
      return player?.connected && player.combatId === fight.id ? [{ actor, player }] : [];
    });
    if (members.length === 0) return;
    const baseBudget = Math.round(fight.xpBudget * xpUnits);
    const bonusPercent = COOP_XP_PERCENT_PER_ALLY * (members.length - 1);
    const teamBudget = baseBudget + Math.round(baseBudget * bonusPercent / 100);
    // Split in hundredths and distribute the remainder to keep the total fixed.
    const share = (budget: number, index: number) =>
      Math.floor(budget / members.length) + Number(index < budget % members.length);
    const rewards: NonNullable<CombatView['rewards']> = {};

    for (const [index, { actor, player }] of members.entries()) {
      if (player.level >= MAX_PLAYER_LEVEL) continue;
      const previousLevel = player.level;
      const earned = share(teamBudget, index);
      let xpProgress = Math.round(player.xp * xpUnits) + earned;
      for (let threshold = xpForNextLevel(player.level); threshold !== null && xpProgress >= threshold * xpUnits;
        threshold = xpForNextLevel(player.level)) {
        xpProgress -= threshold * xpUnits;
        player.level++;
        player.skillPoints++;
      }

      const xp = player.level === MAX_PLAYER_LEVEL ? earned - xpProgress : earned;
      player.xp = player.level === MAX_PLAYER_LEVEL ? 0 : xpProgress / xpUnits;
      rewards[player.id] = { xp: xp / xpUnits, bonusXp: Math.max(0, xp - share(baseBudget, index)) / xpUnits };
      if (player.level !== previousLevel) {
        rewards[player.id].newLevel = player.level;
        const profile = playerProfile(player.avatar, player.level, player.inventory);
        Object.assign(player, profile);
        Object.assign(actor, profile, { level: player.level });
      }
    }

    fight.rewards = rewards;
  }
  private damage(f: Combat,source: CombatActor,target: CombatActor,amount: number) {
    target.hp=Math.max(0,target.hp-amount);
    f.events.push({kind:'damage',source:source.id,target:target.id,amount,text:`${source.name} inflige ${amount} dégâts à ${target.name}.`});
    if (!target.hp) f.events.push({kind:'death',target:target.id,text:`${target.name} est hors combat.`});
  }
  die(p: Player) {
    if (p.context==='respawning') return;
    p.deaths++; p.hp=0; p.context='respawning'; p.respawnAt=this.now+RULES.respawnStepMs*p.deaths; p.combatId=''; p.path=[]; p.steering=null;
  }
  private endCombat(f: Combat) {
    for (const a of f.actors) {
      if (a.side==='player'&&a.hp>0) {
        const p=this.players.get(a.id); if (p) Object.assign(p,{context:'world',combatId:'',x:f.x,y:f.y});
      } else if (a.side === 'monster' && a.hp > 0) {
        this.monsters.set(a.id, {
          id: a.id, type: a.monsterType, level: a.level, xpReward: f.xpBudget, x: f.x, y: f.y, hp: a.hp, maxHp: a.maxHp,
          moveAfter: this.now + 1_000, nextAttackAt: this.now + 1_000,
        });
      }
    }
    this.combats.delete(f.id);
  }
  private finish(phase: 'defeat'|'abandoned') {
    this.phase=phase; this.endsAt=this.now; this.combats.clear();
    for (const p of this.players.values()) { p.path=[]; p.steering=null; p.respawnAt=0; p.combatId=''; if(p.hp>0)p.context='world'; }
  }
  private spawn(order: number): Point {
    return startPositions[(order - 1) % startPositions.length];
  }
  world(): WorldView {
    return {code:this.code,phase:this.phase,hostId:this.hostId,heartHp:this.heartHp,heartMaxHp:RULES.heartHp,
      survivalPhase:this.survivalPhase,phaseEndsAt:this.phaseEndsAt,invasionNumber:this.invasionNumber,
      startedAt:this.startedAt,serverNow:this.now,endsAt:this.endsAt,
      players:Object.fromEntries([...this.players].map(([id,{path,steering,repairAt,disconnectedAt,inventory,stats,lastCombatResult,...p}])=>[id,p])),
      monsters:Object.fromEntries([...this.monsters].map(([id,{path,moveAfter,nextAttackAt,xpReward,...m}])=>[id,m])),
      fights:Object.fromEntries([...this.combats].map(([id,f])=>[id,{id,x:f.x,y:f.y,count:f.actors.filter(a=>a.side==='player'&&a.hp>0).length,turn:f.turn,phase:f.phase}]))};
  }
  inventoryFor(id: string): InventoryView | null {
    const inventory = this.players.get(id)?.inventory;
    return inventory ? { revision: inventory.revision, cells: [...inventory.cells], equipment: { ...inventory.equipment } } : null;
  }
  combatFor(id: string): CombatView|null {
    const player = this.players.get(id);
    if (!player) return null;
    const last = player.context === 'respawning' ? player.lastCombatResult : undefined;
    const combatId = player.combatId || last?.id;
    const f = combatId ? this.combats.get(combatId) : undefined;
    if (!f || last && (f.phase !== 'resolving' || f.turn !== last.turn)) return null;
    const {x,y,resolveAt,xpBudget,...view}=f; return structuredClone(view);
  }
}
