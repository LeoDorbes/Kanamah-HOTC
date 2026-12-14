import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';

import {
  ACTIONS, CLASSES, COLONY_SERVICES, HEART_POSITION, MONSTERS, RULES, SURVIVAL,
  combatDamage, distance, getClass, healingPower, xpForNextLevel,
  type ActionKind, type ClassId, type CombatActor, type CombatView, type Point, type VendorId, type WorldView,
} from '@kanamah/protocol';
import { closeVendorDialogue, connect, gameStore, leave, notify, resume, send, serverNow } from './network.ts';
import InventoryPanel from './InventoryPanel.tsx';
import Minimap from './Minimap.tsx';
import WorldMap from './WorldMap.tsx';
import { CombatEffect, preloadCombatEffects, useCombatPlayback, type CombatAnimation } from './CombatEffects.tsx';
import { combatActionLabel } from './combatPlayback.ts';
import { formatXp } from './experience.ts';
const LazyWorldCanvas = lazy(() => import('./WorldCanvas.tsx'));
const centerWorld = () => { void import('./world.ts').then(world => world.centerWorld()); };


const graphics=(folder:string,file:string)=>`/graphics/${folder}/${file}`;
function HeartIcon(){return <svg viewBox="0 0 32 36" aria-hidden="true"><path d="M16 3 28 11 25 25 16 33 7 25 4 11Z" fill="none" stroke="currentColor" strokeWidth="1.5"/><path d="m16 8 7 6-7 12-7-12Z" fill="currentColor"/><path d="M16 3v5M4 11l5 3m19-3-5 3M7 25l9 1 9-1" fill="none" stroke="currentColor"/></svg>}
function Portrait({avatar}:{avatar:ClassId}){
  return <span className="portrait" aria-hidden="true">
    <span style={{backgroundImage: `url("${graphics('Characters', getClass(avatar).file)}")`}}/>
  </span>;
}
function Meter({value,max,label,kind='hp'}:{value:number;max:number;label?:string;kind?:string}){
  const format = kind === 'xp' ? formatXp : String;
  return <div className={`meter-wrap ${kind}`}>{label&&<div className="meter-label"><span>{label}</span><b>{format(value)}<small> / {format(max)}</small></b></div>}<div className="meter" role="meter" aria-label={label??'Points de vie'} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{width:`${Math.max(0,value/max*100)}%`}}/></div></div>;
}
function WorldCanvas(){return <Suspense fallback={<div className="world-canvas"/>}><LazyWorldCanvas/></Suspense>;}
function useClock(){const [now,setNow]=useState(serverNow());useEffect(()=>{const timer=setInterval(()=>setNow(serverNow()),100);return()=>clearInterval(timer);},[]);return now;}
function Entry(){
  const s=useSyncExternalStore(gameStore.subscribe,gameStore.get);
  const [name,setName]=useState(localStorage.getItem('hoc:name')??'');
  const [mode,setMode]=useState<'create'|'join'|'quick'>('create');const [code,setCode]=useState('');
  const [rooms,setRooms]=useState<{code:string;players:number;host:string}[]>([]);const [available,setAvailable]=useState(false);
  useEffect(()=>{let active=true;async function refresh(){try{const [health,r]=await Promise.all([fetch('/api/health'),fetch('/api/rooms')]);if(active){setAvailable(health.ok);if(r.ok)setRooms(await r.json());}}catch{if(active)setAvailable(false);}}void refresh();const t=setInterval(refresh,5000);return()=>{active=false;clearInterval(t);};},[]);
  return <div className="entry-overlay"><section className="entry panel">
    <div className="entry-story"><span className="eyebrow">UNE COLONIE. UN DESTIN COMMUN.</span><h1>Le cœur de la cité<br/><em>ne doit pas tomber.</em></h1><p>Les hordes approchent. Rassemblez vos alliés, interceptez les monstres et défendez le Heart of the City.</p><div className="entry-facts"><span><b>64</b> défenseurs</span><span><b>6</b> par combat</span><span><b>20 s</b> pour agir</span></div><div className="entry-note"><img src={graphics('Icons','001-Weapon01.png')} alt=""/><span>Une épée sur la carte ? Un allié est en combat. Approchez-vous pour le rejoindre.</span></div><div className="build-label">PROTOTYPE · SURVIE COOPÉRATIVE</div></div>
    <form className="entry-form" onSubmit={e=>{e.preventDefault();void connect(mode,name,code);}}>
      <h2>Rejoindre la défense</h2><label htmlFor="name">Votre nom</label><input id="name" autoComplete="nickname" maxLength={18} placeholder="Comment vous appelle-t-on ?" value={name} onChange={e=>setName(e.target.value)} required minLength={1}/>
      <div className="tabs" role="group" aria-label="Mode de connexion">{([['create','Créer'],['join','Code'],['quick','Partie rapide']]as const).map(([m,title])=><button type="button" className={m===mode?'active':''} onClick={()=>setMode(m)} key={m}>{title}</button>)}</div>
      {mode==='join'?<><label htmlFor="code">Code du salon</label><input id="code" className="code-input" placeholder="Ex. A7B2C9D1" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} maxLength={8} required/></>:<p className="form-hint">{mode==='create'?'Créez un salon privé et partagez son code avec vos amis. Vous pouvez aussi démarrer seul pour essayer.':'Retrouvez les joueurs disponibles dans un salon public.'}</p>}
      <button className="primary wide" disabled={s.busy||!available||!name.trim()}>{s.busy?'Connexion en cours…':mode==='create'?'Créer une colonie':mode==='join'?'Rejoindre le salon':'Trouver une colonie'}</button>
      <p className={`server-status ${available?'online':''}`}>{available?'Serveur disponible':'Connexion au serveur…'}</p>
      {rooms.length>0&&<div className="public-rooms"><span className="eyebrow">COLONIES OUVERTES</span>{rooms.slice(0,3).map(r=><button type="button" key={r.code} disabled={!name.trim()||s.busy} onClick={()=>void connect('join',name,r.code)}><span>{r.host}</span><small>{r.players}/64</small></button>)}</div>}
    </form>
  </section></div>;
}
function Lobby({ world, me }: { world: WorldView; me: string }) {
  const players = Object.values(world.players);
  const ready = players.filter(player => player.ready).length;
  const mine = world.players[me];
  return <div className="lobby-overlay"><section className="lobby panel">
    <h1>La colonie vous attend.</h1>
    <button className="invite-code" onClick={() => void navigator.clipboard.writeText(world.code)
      .then(() => notify('Code du salon copié.')).catch(() => notify(`Code du salon : ${world.code}`))}>
      <span>CODE DU SALON</span><b>{world.code}</b><small>Copier</small>
    </button>
    {mine && <section className="lobby-class" aria-labelledby="lobby-class-title">
      <h3 id="lobby-class-title">Votre classe</h3>
      <div className="avatar-options class-options" role="group" aria-labelledby="lobby-class-title">
        {CLASSES.map(profile => <button key={profile.id} type="button"
          className={profile.id === mine.avatar ? 'selected' : ''} aria-pressed={profile.id === mine.avatar}
          onClick={() => send({ type: 'chooseClass', classId: profile.id })}>
          <Portrait avatar={profile.id}/>
          <span>{profile.name}</span>
        </button>)}
      </div>
      <p className="small muted">{getClass(mine.avatar).role} · {mine.maxHp} PV · {mine.maxMp} PM</p>
    </section>}
    <div className="lobby-people">{players.map(player => <div className="lobby-player" key={player.id}>
      <Portrait avatar={player.avatar}/>
      <span><b>{player.name}{player.id === me ? ' · vous' : ''}</b>
        <small>{getClass(player.avatar).name}{player.id === world.hostId ? ' · Organisateur' : ''}</small>
      </span>
      <i className={player.ready ? 'ready' : ''}>{player.ready ? 'Prêt' : 'En attente'}</i>
    </div>)}</div>
    <div className="lobby-progress"><span>{players.length} / {RULES.maxPlayers} défenseurs</span><span>{ready} prêt{ready > 1 ? 's' : ''}</span></div>
    <div className="lobby-buttons">
      <button className={mine?.ready ? 'secondary' : 'primary'} onClick={() => send({ type: 'ready', ready: !mine?.ready })}>
        {mine?.ready ? 'Je ne suis plus prêt' : 'Je suis prêt'}
      </button>
      {me === world.hostId && <button className="primary" disabled={ready !== players.length} onClick={() => send({ type: 'start' })}>Défendre la cité</button>}
    </div>
  </section></div>;
}
function Sidebar({world,me,now}:{world:WorldView;me:string;now:number}){
  const mine=world.players[me],players=Object.values(world.players),fights=Object.values(world.fights);
  const nextLevelXp = mine ? xpForNextLevel(mine.level) : null;
  return <aside className="sidebar"><section className="heart-card"><div className="section-label">OBJECTIF COMMUN</div><div className="heart-title"><HeartIcon/><h2>Heart of the City</h2></div><Meter value={world.heartHp} max={world.heartMaxHp} label="Intégrité de la cité" kind="heart"/><p className="muted small">Interceptez les monstres avant qu’ils n’atteignent le cœur.</p></section><section className="side-section"><div className="side-heading"><h3>La colonie</h3><span>{players.filter(p=>p.connected).length} en ligne</span></div><Minimap world={world} me={me}/><div className="map-legend"><span>Alliés</span><span>Monstres</span><span>Combats</span></div></section><section className="side-section fights-section"><div className="side-heading"><h3>Combats en cours</h3><b>{fights.length}</b></div>{fights.length?fights.slice(0,6).map(f=><button className="fight-row" key={f.id} disabled={f.count>=6||mine?.context!=='world'} onClick={()=>send({type:'join',combatId:f.id})}><img src={graphics('Icons','001-Weapon01.png')} alt=""/><span><b>Affrontement {f.id.slice(1)}</b><small>Tour {f.turn} · {f.phase==='planning'?'Renfort possible':'Résolution'}</small></span><em>{f.count}/6</em></button>):<p className="empty-note">Aucun affrontement.<br/>Gardez un œil sur les frontières.</p>}{fights.length>6&&<p className="small muted">Et {fights.length-6} autres sur la carte.</p>}</section>{mine&&<section className="your-player"><div className="your-title"><Portrait avatar={mine.avatar}/><div><h3>{mine.name}</h3><span>{getClass(mine.avatar).name} · Niv. {mine.level}</span><span>{mine.context==='combat'?'En combat':mine.context==='respawning'?'Retour à la base':'Sur la carte'} · {mine.deaths} mort{mine.deaths>1?'s':''}</span></div></div><Meter value={mine.hp} max={mine.maxHp} label="PV"/><Meter value={mine.mp} max={mine.maxMp} label="PM" kind="mp"/>{world.phase === 'playing' && nextLevelXp !== null && <Meter value={mine.xp} max={nextLevelXp} label="XP" kind="xp"/>}{mine.context==='world'&&<button className="secondary wide" disabled={world.phase!=='playing'||distance(mine,HEART_POSITION)>RULES.repairRadius||world.heartHp===world.heartMaxHp} onClick={()=>send({type:'repair'})}>Réparer le cœur · +{RULES.repairHp} PV</button>}</section>}</aside>;
}
function ActorTarget({actor,selected,onClick,disabled,mine,active}:{
  actor: CombatActor; selected: boolean; onClick: () => void; disabled: boolean; mine: boolean; active?: CombatAnimation;
}){
  const profile = actor.side === 'player' ? getClass(actor.avatar) : null;
  const battler = actor.side === 'monster' ? MONSTERS[actor.monsterType].battler : getClass(actor.avatar).file;
  const acting = active?.step.source === actor.id;
  const impacted = active?.step.target === actor.id;
  return <button className={`actor-target ${actor.side} ${selected ? 'targeted' : ''} ${actor.hp <= 0 && !impacted ? 'fallen' : ''} ${acting ? 'battle-acting' : ''} ${impacted ? 'battle-impacted' : ''}`}
    disabled={disabled || actor.hp <= 0} onClick={onClick} aria-label={`Cibler ${actor.name}`} aria-pressed={selected}>
    <span className="battle-figure">
      <img key={acting ? active.key : 'idle'} className={`battler ${acting && active.step.action !== 'guard' ? 'battle-acting-sprite' : ''}`}
        style={acting ? { '--effect-duration': `${active.duration}ms` } as CSSProperties : undefined}
        src={graphics('Battlers', battler)} alt=""/>
      {impacted && <CombatEffect key={active.key} active={active}/>}
    </span>
    <span className="actor-name">{actor.name}{mine ? ' · vous' : ''}</span>
    <span className="actor-level">{profile && `${profile.name} · `}Niv. {actor.level}</span>
    <Meter value={actor.hp} max={actor.maxHp}/>
    <span className="actor-hp">{actor.hp} / {actor.maxHp} PV</span>
    {mine && <span className="actor-hp actor-mp">{actor.mp} / {actor.maxMp} PM</span>}
  </button>;
}

function describeAction(kind: ActionKind, actor: CombatActor, target: CombatActor | undefined) {
  const action = ACTIONS[kind];
  if (action.effect === 'guard') return 'Divise les dégâts reçus par deux jusqu’à votre prochaine action.';
  if (action.effect === 'heal') return `Rend jusqu’à ${healingPower(actor.stats, action.power)} PV.`;
  const type = action.damageType === 'ranged' ? 'physiques à distance'
    : action.damageType === 'magic' ? 'magiques' : 'physiques';
  return target
    ? `Environ ${combatDamage(actor.stats, target.stats, action, target.guarded)} dégâts ${type}.`
    : `Inflige des dégâts ${type}.`;
}
function CombatPanel({combat:f,me,now}:{combat:CombatView;me:string;now:number}){
  const [selectedKind, setSelectedKind] = useState<ActionKind | null>(null);
  const [target, setTarget] = useState('');
  const [pending, setPending] = useState(false);
  const notice=useSyncExternalStore(gameStore.subscribe,gameStore.get).notice;
  const playback = useCombatPlayback(f);
  const active = playback?.active ?? undefined;
  const actors = playback?.actors ?? f.actors;
  const visibleEvents = playback?.events;
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { setSelectedKind(null); setTarget(''); setPending(false); }, [f.id, f.turn]);
  useEffect(()=>{setPending(false);},[notice]);
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [visibleEvents]);
  const mine = f.actors.find(actor => actor.id === me);
  if (mine?.side !== 'player') return null;
  const actions = getClass(mine.avatar).actions;
  const kind = selectedKind ?? actions[0];
  const action = ACTIONS[kind];
  const choice = f.choices[me];
  const replayDone = playback && !active;
  const reward = replayDone ? f.rewards?.[me] : undefined;
  const locked = !!choice || f.phase !== 'planning' || pending;
  const validTargets = f.actors.filter(actor => actor.hp > 0 && actor.side === action.target);
  const effective = action.target === 'self' ? mine : validTargets.find(actor => actor.id === target)
    ?? (action.target === 'player' && mine.hp > 0 ? mine : validTargets[0]);
  const planning = f.phase === 'planning';
  const remainingMs = Math.max(0, f.deadline - now);
  const seconds = Math.ceil(remainingMs / 1000);
  const title = replayDone && f.outcome === 'victory' ? 'Victoire !'
    : replayDone && f.outcome === 'defeat' ? 'Combat perdu'
    : planning ? 'Choisissez votre action' : 'Les actions se résolvent…';
  const source = active && actors.find(actor => actor.id === active.step.source);

  return <section className="combat-overlay" aria-label="Combat au tour par tour">
    <div className="battle-stage">
      <header className="combat-heading">
        <h2>{title}</h2>
        <div className={`turn-clock ${planning && seconds <= 5 ? 'urgent' : ''}`}>
          <span>Tour {f.turn}</span>
          {active ? <b className="battle-action-count">Action {active.index + 1}/{active.total}</b>
            : <b>{planning ? `${seconds} s` : '—'}</b>}
          <div className="turn-progress" aria-hidden="true">
            <i style={{width: `${planning ? Math.min(1, remainingMs / RULES.turnMs) * 100 : 0}%`}}/>
          </div>
        </div>
      </header>
      <div className="initiative">
        <span>Initiative</span>
        {actors.filter(a => !planning || a.hp > 0).map((a, i) => <span
          className={`${a.id === me ? 'you' : ''} ${a.id === active?.step.source ? 'battle-initiative-current' : ''} ${a.hp <= 0 ? 'battle-initiative-out' : ''}`} key={a.id}>
          <b>{i + 1}</b>{a.name}
        </span>)}
      </div>
      <div className="battle-actors">
        {(['player', 'monster'] as const).map(side => <div className={side === 'player' ? 'party' : 'enemy-party'} key={side}>
          {actors.filter(actor => actor.side === side).map(actor => <ActorTarget key={actor.id} actor={actor}
            selected={planning && effective?.id === actor.id && action.target === side} mine={actor.id === me}
            disabled={locked || action.target !== side} onClick={() => setTarget(actor.id)} active={active}/>)}
        </div>)}
      </div>
      <div className="battle-caption">{actors.filter(a=>a.side==='player'&&a.hp>0).length}/6 défenseurs · Les autres combats continuent</div>
    </div>
    <div className="combat-bottom">
      <div className="combat-actions">{actions.map(id => {
        const option = ACTIONS[id];
        return <button key={id} type="button" className={kind === id ? 'selected' : ''} aria-pressed={kind === id}
          disabled={locked || mine.mp < option.cost} onClick={() => { setSelectedKind(id); setTarget(''); }}>
          <img src={graphics('Icons', option.icon)} alt=""/>
          <span>{option.name}<small>{option.cost ? `${option.cost} PM` : 'Sans coût'}</small></span>
        </button>;
      })}</div>
      <div className="combat-decision">{f.phase === 'resolving' ? <div aria-live="polite">
        {active && source && <p className="battle-narration"><strong>{source.name}</strong> · {combatActionLabel(active.step.action)}</p>}
        {reward && <div className="battle-reward">
          <strong>+{formatXp(reward.xp)} XP</strong>
          {reward.bonusXp > 0 && <span>dont +{formatXp(reward.bonusXp)} en équipe</span>}
          {reward.newLevel && <span className="battle-level-up">Niveau {reward.newLevel} atteint · +1 point de compétence</span>}
        </div>}
        <div className="battle-log" ref={log}>
          {visibleEvents?.map((event, index) => <p key={`${f.turn}:${index}`}
            className={`${event.kind} ${active?.step.events.includes(event) ? 'current-event' : ''}`}>{event.text}</p>)}
        </div>
      </div> : choice ? <div className="confirmed">
        <h3>Action confirmée</h3><p>{ACTIONS[choice.kind].name} · En attente des autres défenseurs.</p>
      </div> : <>
        <span className="eyebrow">{action.name}</span>
        <p>{describeAction(kind, mine, effective)}</p>
        <small>Cible : {effective?.name ?? 'Aucune'}{action.cost > 0 && ` · ${action.cost} PM`}</small>
        <button className="primary wide" disabled={locked || !effective || mine.mp < action.cost} onClick={() => {
          if (!effective) return;
          setPending(true);
          send({ type: 'act', combatId: f.id, turn: f.turn, kind, target: effective.id });
        }}>Confirmer mon action</button>
      </>}</div>
    </div>
  </section>;
}
const phaseLabels = {
  preparation: { label: 'Préparation', timer: 'Début de la défense', objective: 'Prenez position.' },
  defense: { label: 'Défense', timer: 'Prochaine invasion', objective: 'Interceptez les monstres.' },
  invasion: { label: 'Invasion', timer: 'Fin de l’invasion', objective: `Arrivées de monstres ×${SURVIVAL.invasionMultiplier}` },
};

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  if (minutes < 60) return `${minutes}:${remainder}`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${remainder}`;
}

function SurvivalClock({ world, now }: { world: WorldView; now: number }) {
  const { label, timer } = phaseLabels[world.survivalPhase];
  const remaining = formatTime(Math.max(0, Math.ceil((world.phaseEndsAt - now) / 1_000)));
  return <div className={`survival-clock ${world.survivalPhase}`}>
    <div><strong aria-live="polite">{label}</strong><small>{timer}</small></div>
    <b role="timer" aria-label={timer}>{remaining}</b>
  </div>;
}

function VendorInteraction({ player, dialogue }: { player: Point; dialogue: VendorId | null }) {
  const vendor = COLONY_SERVICES.find(service => distance(player, service.position) <= RULES.vendorTalkRadius);
  if (!vendor) return null;
  return <div className="vendor-interaction">
    {dialogue === vendor.id ? <section className="vendor-dialogue panel" role="dialog" aria-labelledby="vendor-title">
      <div>
        <h3 id="vendor-title">{vendor.vendor} <small>· {vendor.name}</small></h3>
        <p>{vendor.dialogue}</p>
      </div>
      <button className="text-button" onClick={closeVendorDialogue} aria-label="Fermer le dialogue">×</button>
    </section> : <button className="secondary" onClick={() => send({ type: 'talk', vendorId: vendor.id })}>
      Parler · {vendor.name}
    </button>}
  </div>;
}

export function App(){
  const s=useSyncExternalStore(gameStore.subscribe,gameStore.get),w=s.world,now=useClock(),mine=w?.players[s.me];
  useEffect(()=>{void resume();},[]);
  useEffect(() => {
    if (w?.phase === 'loading' || w?.phase === 'playing') preloadCombatEffects();
  }, [w?.phase]);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const canShowMap = w?.phase === 'playing' && mine?.context === 'world';
  const openMap = useCallback(() => {
    send({type: 'steer', dx: 0, dy: 0});
    closeVendorDialogue();
    setInventoryOpen(false);
    setMapOpen(true);
  }, []);
  useEffect(() => {
    if (!canShowMap) { setMapOpen(false); return; }
    function toggle(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'm' || event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey
        || document.activeElement?.closest('input, textarea, select, [contenteditable]:not([contenteditable=false])')) return;
      event.preventDefault();
      if (mapOpen) setMapOpen(false);
      else if (s.connection === 'online') openMap();
    }
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, [canShowMap, mapOpen, openMap, s.connection]);
  const canOpenInventory = w?.phase === 'playing' && mine?.context === 'world' && s.connection === 'online' && !!s.inventory;
  useEffect(() => {
    if (!canOpenInventory) {
      setInventoryOpen(false);
      return;
    }
    function toggle(event: KeyboardEvent) {
      if (mapOpen || event.code !== 'KeyI' || event.repeat || event.ctrlKey || event.metaKey || event.altKey
        || document.activeElement?.matches('input, textarea, select, [contenteditable=true]')) return;
      event.preventDefault();
      setInventoryOpen(open => !open);
    }
    window.addEventListener('keydown', toggle);
    return () => window.removeEventListener('keydown', toggle);
  }, [canOpenInventory, mapOpen]);
  const finished = w?.phase === 'defeat' || w?.phase === 'abandoned';
  const showCombat = w?.phase === 'playing' && (mine?.context === 'combat' || mine?.context === 'respawning' && !!s.combat);
  return <div className="game-shell">
    <header className="topbar">
      <div className="brand"><HeartIcon/><div>HEART <span>OF THE</span> CITY<small>SURVIE COOPÉRATIVE</small></div></div>
      {w?.phase === 'playing' ? <SurvivalClock world={w} now={now}/>
        : <div className="top-center"><span className="muted">Rassemblez-vous. Résistez ensemble.</span></div>}
      <div className="top-right">{w ? <>
        <span className="room-code">{w.code}</span>
        <span className={`connection ${s.connection}`}>{s.connection === 'online' ? 'Connecté' : 'Reconnexion…'}</span>
        <button className="text-button" onClick={() => void leave()}>Quitter</button>
      </> : <span className="prototype">VERSION 0.1</span>}</div>
    </header>
    <main className={w ? 'play-layout' : 'play-layout welcome'}>
      <div className="scene-wrap">
        <WorldCanvas/>
        {w?.phase === 'playing' && mine?.context === 'world' && <>
          <div className="world-label"><h2>{phaseLabels[w.survivalPhase].objective}</h2></div>
          <VendorInteraction player={mine} dialogue={s.vendorDialogue}/>
          <div className="world-tools">
            <button onClick={centerWorld} aria-label="Centrer la caméra sur mon personnage">◎ Recentrer</button>
            <button type="button" disabled={s.connection !== 'online'} onClick={openMap}
              aria-keyshortcuts="M" aria-haspopup="dialog">Carte <kbd>M</kbd></button>
            <button type="button" disabled={!canOpenInventory} onClick={() => { notify(''); setInventoryOpen(true); }}
              aria-keyshortcuts="I" aria-haspopup="dialog">Inventaire <kbd>I</kbd></button>
            <span>Clic pour marcher · ZQSD / WASD / flèches · Molette pour zoomer</span>
          </div>
        </>}
        {!w && <Entry/>}
        {w?.phase === 'lobby' && <Lobby world={w} me={s.me}/>}
        {w?.phase === 'loading' && <div className="center-overlay">
          <div className="panel loading"><HeartIcon/><h2>La colonie se prépare…</h2><p>Chargement commun des défenseurs.</p></div>
        </div>}
        {showCombat && (s.combat
          ? <CombatPanel combat={s.combat} me={s.me} now={now}/>
          : <div className="center-overlay"><div className="panel loading">Entrée en combat…</div></div>)}
        {w?.phase === 'playing' && mine?.context === 'respawning' && !showCombat && <div className="respawn-overlay">
          <div className="respawn-symbol"><HeartIcon/></div>
          <span className="eyebrow">VOUS ÊTES TOMBÉ AU COMBAT</span>
          <h2>La cité a encore besoin de vous.</h2>
          <div className="respawn-time">{Math.max(0, Math.ceil((mine.respawnAt - now) / 1_000))}<small>secondes</small></div>
          <p>Retour à la base · Mort n° {mine.deaths}</p><span className="muted">Vos alliés poursuivent la défense.</span>
        </div>}
        {finished && <div className="center-overlay results">
          <div className="panel result-card">
            <HeartIcon/>
            <span className="eyebrow">{w.phase === 'defeat' ? 'LA COLONIE EST TOMBÉE' : 'PARTIE INTERROMPUE'}</span>
            <h1>{w.phase === 'defeat' ? 'Le cœur s’est éteint.' : 'La colonie est déserte.'}</h1>
            <p>{formatTime(Math.floor((w.endsAt - w.startedAt) / 1_000))} de survie · {w.invasionNumber} invasion{w.invasionNumber > 1 ? 's' : ''}
              {' · '}{mine?.deaths ?? 0} mort{(mine?.deaths ?? 0) > 1 ? 's' : ''} pour vous</p>
            <button className="primary" onClick={() => void leave()}>Revenir à l’accueil</button>
          </div>
        </div>}
      </div>
      {w && <Sidebar world={w} me={s.me} now={now}/>}
    </main>
    <footer className="bottom-bar">
      <span>LE CŒUR BAT TANT QUE NOUS TENONS.</span>
      <span>{w ? `${Object.keys(w.players).length} / ${RULES.maxPlayers} défenseurs · ${Object.keys(w.fights).length} combats actifs`
        : 'Tour par tour · Décisions simultanées · Destin partagé'}</span>
    </footer>
    {canOpenInventory && inventoryOpen && s.inventory && mine &&
      <InventoryPanel inventory={s.inventory} player={mine} notice={s.notice} onClose={() => setInventoryOpen(false)}/>}
    {canShowMap && mapOpen && w &&
      <WorldMap world={w} me={s.me} connection={s.connection} worldMapAvailable={s.worldMapAvailable} onClose={() => setMapOpen(false)}/>}
    {s.notice && <div className="toast" role="status">{s.notice}<button onClick={() => notify('')} aria-label="Fermer la notification">×</button></div>}
  </div>;
}

