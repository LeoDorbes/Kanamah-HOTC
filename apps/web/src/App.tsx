import React, { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';

import { ACTIONS, AVATARS, COLONY_SERVICES, COLONY_WALLS, HEART_FOOTPRINT, HEART_POSITION, RULES, SURVIVAL, distance, walkable, type ActionKind, type Avatar, type CombatActor, type CombatView, type Point, type VendorId, type WorldView } from '@kanamah/protocol';
import { closeVendorDialogue, connect, gameStore, leave, notify, resume, send, serverNow } from './network.ts';
const LazyWorldCanvas = lazy(() => import('./WorldCanvas.tsx'));
const centerWorld = () => { void import('./world.ts').then(world => world.centerWorld()); };


const graphics=(folder:string,file:string)=>`/graphics/${folder}/${file}`;
function HeartIcon(){return <svg viewBox="0 0 32 36" aria-hidden="true"><path d="M16 3 28 11 25 25 16 33 7 25 4 11Z" fill="none" stroke="currentColor" strokeWidth="1.5"/><path d="m16 8 7 6-7 12-7-12Z" fill="currentColor"/><path d="M16 3v5M4 11l5 3m19-3-5 3M7 25l9 1 9-1" fill="none" stroke="currentColor"/></svg>}
function Portrait({avatar='fighter',name='',large=false}:{avatar?:string;name?:string;large?:boolean}){
  const asset=AVATARS.find(a=>a.id===avatar)??AVATARS[0];
  return <span className={`portrait ${large?'large':''}`} role="img" aria-label={name||asset.name}><span style={{backgroundImage:`url("${graphics('Characters',asset.file)}")`}}/></span>;
}
function Meter({value,max,label,kind='hp'}:{value:number;max:number;label?:string;kind?:string}){
  return <div className={`meter-wrap ${kind}`}>{label&&<div className="meter-label"><span>{label}</span><b>{value}<small> / {max}</small></b></div>}<div className="meter" role="meter" aria-label={label??'Points de vie'} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{width:`${Math.max(0,value/max*100)}%`}}/></div></div>;
}
function WorldCanvas(){return <Suspense fallback={<div className="world-canvas"/>}><LazyWorldCanvas/></Suspense>;}
function useClock(){const [now,setNow]=useState(serverNow());useEffect(()=>{const timer=setInterval(()=>setNow(serverNow()),100);return()=>clearInterval(timer);},[]);return now;}
function Entry(){
  const s=useSyncExternalStore(gameStore.subscribe,gameStore.get);
  const [name,setName]=useState(localStorage.getItem('hoc:name')??'');const [avatar,setAvatar]=useState<Avatar>('fighter');
  const [mode,setMode]=useState<'create'|'join'|'quick'>('create');const [code,setCode]=useState('');
  const [rooms,setRooms]=useState<{code:string;players:number;host:string}[]>([]);const [available,setAvailable]=useState(false);
  useEffect(()=>{let active=true;async function refresh(){try{const [health,r]=await Promise.all([fetch('/api/health'),fetch('/api/rooms')]);if(active){setAvailable(health.ok);if(r.ok)setRooms(await r.json());}}catch{if(active)setAvailable(false);}}void refresh();const t=setInterval(refresh,5000);return()=>{active=false;clearInterval(t);};},[]);
  return <div className="entry-overlay"><section className="entry panel">
    <div className="entry-story"><span className="eyebrow">UNE COLONIE. UN DESTIN COMMUN.</span><h1>Le cœur de la cité<br/><em>ne doit pas tomber.</em></h1><p>Les hordes approchent. Rassemblez vos alliés, interceptez les monstres et défendez le Heart of the City.</p><div className="entry-facts"><span><b>64</b> défenseurs</span><span><b>6</b> par combat</span><span><b>20 s</b> pour agir</span></div><div className="entry-note"><img src={graphics('Icons','001-Weapon01.png')} alt=""/><span>Une épée sur la carte ? Un allié est en combat. Approchez-vous pour le rejoindre.</span></div><div className="build-label">PROTOTYPE · SURVIE COOPÉRATIVE</div></div>
    <form className="entry-form" onSubmit={e=>{e.preventDefault();void connect(mode,name,avatar,code);}}>
      <h2>Rejoindre la défense</h2><label htmlFor="name">Votre nom</label><input id="name" autoComplete="nickname" maxLength={18} placeholder="Comment vous appelle-t-on ?" value={name} onChange={e=>setName(e.target.value)} required minLength={1}/>
      <label>Votre apparence</label><div className="avatar-options">{AVATARS.map(a=><button type="button" className={avatar===a.id?'selected':''} key={a.id} onClick={()=>setAvatar(a.id)} aria-label={a.name} aria-pressed={avatar===a.id}><Portrait avatar={a.id}/></button>)}</div>
      <div className="tabs" role="group" aria-label="Mode de connexion">{([['create','Créer'],['join','Code'],['quick','Partie rapide']]as const).map(([m,title])=><button type="button" className={m===mode?'active':''} onClick={()=>setMode(m)} key={m}>{title}</button>)}</div>
      {mode==='join'?<><label htmlFor="code">Code du salon</label><input id="code" className="code-input" placeholder="Ex. A7B2C9D1" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} maxLength={8} required/></>:<p className="form-hint">{mode==='create'?'Créez un salon privé et partagez son code avec vos amis. Vous pouvez aussi démarrer seul pour essayer.':'Retrouvez les joueurs disponibles dans un salon public.'}</p>}
      <button className="primary wide" disabled={s.busy||!available||!name.trim()}>{s.busy?'Connexion en cours…':mode==='create'?'Créer une colonie':mode==='join'?'Rejoindre le salon':'Trouver une colonie'}</button>
      <p className={`server-status ${available?'online':''}`}>{available?'Serveur disponible':'Connexion au serveur…'}</p>
      {rooms.length>0&&<div className="public-rooms"><span className="eyebrow">COLONIES OUVERTES</span>{rooms.slice(0,3).map(r=><button type="button" key={r.code} disabled={!name.trim()||s.busy} onClick={()=>void connect('join',name,avatar,r.code)}><span>{r.host}</span><small>{r.players}/64</small></button>)}</div>}
    </form>
  </section></div>;
}
function Lobby({world,me}:{world:WorldView;me:string}){
  const players=Object.values(world.players);const ready=players.filter(p=>p.ready).length;const mine=world.players[me];
  return <div className="lobby-overlay"><section className="lobby panel"><span className="eyebrow">LE RASSEMBLEMENT</span><h1>La colonie vous attend.</h1><p>Invitez vos alliés avant que les hordes n’arrivent.</p><button className="invite-code" onClick={()=>void navigator.clipboard.writeText(world.code).then(()=>notify('Code du salon copié.')).catch(()=>notify(`Code du salon : ${world.code}`))}><span>CODE DU SALON</span><b>{world.code}</b><small>Copier</small></button><div className="lobby-people">{players.map(p=><div className="lobby-player" key={p.id}><Portrait avatar={p.avatar}/><span><b>{p.name}{p.id===me?' · vous':''}</b><small>{p.id===world.hostId?'Organisateur':'Défenseur'}</small></span><i className={p.ready?'ready':''}>{p.ready?'Prêt':'En attente'}</i></div>)}</div><div className="lobby-progress"><span>{players.length} / 64 défenseurs</span><span>{ready} prêt{ready>1?'s':''}</span></div><div className="lobby-buttons"><button className={mine?.ready?'secondary':'primary'} onClick={()=>send({type:'ready',ready:!mine?.ready})}>{mine?.ready?'Je ne suis plus prêt':'Je suis prêt'}</button>{me===world.hostId&&<button className="primary" disabled={ready!==players.length} onClick={()=>send({type:'start'})}>Défendre la cité</button>}</div><p className="small muted">Le départ est commun. Le salon n’a pas besoin d’être complet.</p></section></div>;
}
function Minimap({world,me}:{world:WorldView;me:string}){
  const scale = 10;
  const width = RULES.width * scale, height = RULES.height * scale;
  function moveToPoint(event: React.MouseEvent<SVGSVGElement>) {
    if (world.phase !== 'playing' || world.players[me]?.context !== 'world') return;
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const x = point.x / scale, y = point.y / scale;
    if (walkable(x, y)) send({type: 'move', x, y});
  }
  return (
    <svg className="minimap" viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label="Vue d’ensemble : alliés en vert, monstres en rouge, combats en doré" onClick={moveToPoint}>
      <rect width={width} height={height} fill="#273d31"/>
      <path d={`M${HEART_POSITION.x * scale} 0v${height}M0 ${HEART_FOOTPRINT.bottom * scale}h${width}`}
        stroke="#766b46" strokeWidth={2 * scale}/>
      <rect x={HEART_FOOTPRINT.left * scale} y={HEART_FOOTPRINT.top * scale}
        width={(HEART_FOOTPRINT.right - HEART_FOOTPRINT.left) * scale}
        height={(HEART_FOOTPRINT.bottom - HEART_FOOTPRINT.top) * scale} fill="#f1d08b"/>
      {COLONY_SERVICES.filter(service => service.id !== 'walls').map(({id, footprint}) => (
        <rect key={id} x={footprint.left * scale} y={footprint.top * scale}
          width={(footprint.right - footprint.left) * scale} height={(footprint.bottom - footprint.top) * scale} fill="#aa9a73"/>
      ))}
      {COLONY_WALLS.map(wall => (
        <path key={`${wall.left}/${wall.top}`} d={`M${wall.left * scale} ${wall.bottom * scale}H${wall.right * scale}`}
          stroke="#aa9a73" strokeWidth={scale}/>
      ))}
      {Object.values(world.monsters).map(monster => (
        <circle key={monster.id} cx={monster.x * scale} cy={monster.y * scale} r="7" fill="#ee8370"/>
      ))}
      {Object.values(world.fights).map(fight => (
        <path key={fight.id} d={`M${fight.x * scale - 8} ${fight.y * scale - 8}l16 16m-16 0 16-16`} stroke="#ffcf70" strokeWidth="5"/>
      ))}
      {Object.values(world.players).filter(player => player.context === 'world').map(player => (
        <circle key={player.id} cx={player.x * scale} cy={player.y * scale} r={player.id === me ? 11 : 7}
          fill={player.id === me ? '#ffffff' : '#78d2b5'}/>
      ))}
    </svg>
  );
}
function Sidebar({world,me,now}:{world:WorldView;me:string;now:number}){
  const mine=world.players[me],players=Object.values(world.players),fights=Object.values(world.fights);
  return <aside className="sidebar"><section className="heart-card"><div className="section-label">OBJECTIF COMMUN</div><div className="heart-title"><HeartIcon/><h2>Heart of the City</h2></div><Meter value={world.heartHp} max={world.heartMaxHp} label="Intégrité de la cité" kind="heart"/><p className="muted small">Interceptez les monstres avant qu’ils n’atteignent le cœur.</p></section><section className="side-section"><div className="side-heading"><h3>La colonie</h3><span>{players.filter(p=>p.connected).length} en ligne</span></div><Minimap world={world} me={me}/><div className="map-legend"><span>Alliés</span><span>Monstres</span><span>Combats</span></div></section><section className="side-section fights-section"><div className="side-heading"><h3>Combats en cours</h3><b>{fights.length}</b></div>{fights.length?fights.slice(0,6).map(f=><button className="fight-row" key={f.id} disabled={f.count>=6||mine?.context!=='world'} onClick={()=>send({type:'join',combatId:f.id})}><img src={graphics('Icons','001-Weapon01.png')} alt=""/><span><b>Affrontement {f.id.slice(1)}</b><small>Tour {f.turn} · {f.phase==='planning'?'Renfort possible':'Résolution'}</small></span><em>{f.count}/6</em></button>):<p className="empty-note">Aucun affrontement.<br/>Gardez un œil sur les frontières.</p>}{fights.length>6&&<p className="small muted">Et {fights.length-6} autres sur la carte.</p>}</section>{mine&&<section className="your-player"><div className="your-title"><Portrait avatar={mine.avatar}/><div><h3>{mine.name}</h3><span>{mine.context==='combat'?'En combat':mine.context==='respawning'?'Retour à la base':'Sur la carte'} · {mine.deaths} mort{mine.deaths>1?'s':''}</span></div></div><Meter value={mine.hp} max={mine.maxHp} label="PV"/><Meter value={mine.mp} max={6} label="PM" kind="mp"/>{mine.context==='world'&&<button className="secondary wide" disabled={world.phase!=='playing'||distance(mine,HEART_POSITION)>RULES.repairRadius||world.heartHp===world.heartMaxHp} onClick={()=>send({type:'repair'})}>Réparer le cœur · +{RULES.repairHp} PV</button>}</section>}</aside>;
}
function ActorTarget({actor,selected,onClick,disabled,mine}:{actor:CombatActor;selected:boolean;onClick:()=>void;disabled:boolean;mine:boolean}){
  const avatar=AVATARS.find(a=>a.id===actor.avatar);
  return <button className={`actor-target ${actor.side} ${selected?'targeted':''} ${actor.hp<=0?'fallen':''}`} disabled={disabled||actor.hp<=0} onClick={onClick} aria-label={`Cibler ${actor.name}`} aria-pressed={selected}><img className="battler" src={graphics('Battlers',actor.side==='monster'?'055-Snake01.png':avatar?.battler??AVATARS[0].battler)} alt=""/><span className="actor-name">{actor.name}{mine?' · vous':''}</span><Meter value={actor.hp} max={actor.maxHp}/><span className="actor-hp">{actor.hp} / {actor.maxHp} PV</span></button>;
}
function CombatPanel({combat:f,me,now}:{combat:CombatView;me:string;now:number}){
  const [kind,setKind]=useState<ActionKind>('attack'),[target,setTarget]=useState(''),[pending,setPending]=useState(false);
  const notice=useSyncExternalStore(gameStore.subscribe,gameStore.get).notice;
  useEffect(()=>{setKind('attack');setTarget('');setPending(false);},[f.id,f.turn]);
  useEffect(()=>{setPending(false);},[notice]);
  const mine=f.actors.find(a=>a.id===me)!;const choice=f.choices[me];const locked=!!choice||f.phase!=='planning'||pending;
  const validTargets=f.actors.filter(a=>a.hp>0&&a.side===(kind==='heal'||kind==='guard'?'player':'monster'));
  const effective=kind==='guard'?me:validTargets.some(a=>a.id===target)?target:kind==='heal'?me:validTargets[0]?.id??'';
  const seconds=Math.max(0,Math.ceil((f.deadline-now)/1000));
  return <section className="combat-overlay" aria-label="Combat au tour par tour"><div className="combat-heading"><div><span className="eyebrow">DÉFENSE DE LA COLONIE</span><h2>{f.outcome==='victory'?'Victoire !':f.outcome==='defeat'?'Combat perdu':f.phase==='resolving'?'Les actions se résolvent…':'Choisissez votre action'}</h2></div><div className={`turn-clock ${seconds<=5&&f.phase==='planning'?'urgent':''}`}><span>TOUR {f.turn}</span><b>{f.phase==='planning'?`${seconds}s`:'—'}</b></div></div><div className="turn-progress"><i style={{width:`${f.phase==='planning'?Math.max(0,(f.deadline-now)/RULES.turnMs*100):0}%`}}/></div><div className="initiative"><span>INITIATIVE</span>{f.actors.filter(a=>a.hp>0).map((a,i)=><span className={a.id===me?'you':''} key={a.id}><b>{i+1}</b>{a.name.split(' · ')[0]}</span>)}</div><div className="battle-stage"><div className="battle-sky"/><div className="party">{f.actors.filter(a=>a.side==='player').map(a=><ActorTarget key={a.id} actor={a} selected={effective===a.id&&kind==='heal'} mine={a.id===me} disabled={locked||kind!=='heal'} onClick={()=>setTarget(a.id)}/>)}</div><div className="enemy-party">{f.actors.filter(a=>a.side==='monster').map(a=><ActorTarget key={a.id} actor={a} selected={effective===a.id&&(kind==='attack'||kind==='strike')} mine={false} disabled={locked||kind==='heal'||kind==='guard'} onClick={()=>setTarget(a.id)}/>)}</div><div className="battle-caption">{f.actors.filter(a=>a.side==='player'&&a.hp>0).length}/6 défenseurs · Les autres combats continuent</div></div><div className="combat-bottom"><div className="combat-actions">{(Object.entries(ACTIONS)as[ActionKind,typeof ACTIONS.attack][]).map(([action,a])=><button className={kind===action?'selected':''} disabled={locked||mine.mp<a.cost} onClick={()=>{setKind(action);setTarget('');}} key={action}><img src={graphics('Icons',a.icon)} alt=""/><span>{a.name}<small>{a.cost?`${a.cost} PM`:'Sans coût'}</small></span></button>)}</div><div className="combat-decision">{f.phase==='resolving'?<div className="battle-log" aria-live="polite">{f.events.map((e,i)=><p key={`${f.turn}:${i}`} className={e.kind}>{e.text}</p>)}</div>:choice?<div className="confirmed"><span>✓</span><h3>Action confirmée</h3><p>{ACTIONS[choice.kind].name} · En attente des autres défenseurs.</p></div>:<><span className="eyebrow">{ACTIONS[kind].name}</span><p>{ACTIONS[kind].description}</p><small>Cible : {f.actors.find(a=>a.id===effective)?.name??'Aucune'}</small><button className="primary wide" disabled={locked||!effective} onClick={()=>{setPending(true);send({type:'act',combatId:f.id,turn:f.turn,kind,target:effective});}}>Confirmer mon action</button></>}</div></div></section>;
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
  const finished = w?.phase === 'defeat' || w?.phase === 'abandoned';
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
            <span>Clic pour marcher · ZQSD / WASD / flèches · Molette pour zoomer</span>
          </div>
        </>}
        {!w && <Entry/>}
        {w?.phase === 'lobby' && <Lobby world={w} me={s.me}/>}
        {w?.phase === 'loading' && <div className="center-overlay">
          <div className="panel loading"><HeartIcon/><h2>La colonie se prépare…</h2><p>Chargement commun des défenseurs.</p></div>
        </div>}
        {w?.phase === 'playing' && mine?.context === 'combat' && (s.combat
          ? <CombatPanel combat={s.combat} me={s.me} now={now}/>
          : <div className="center-overlay"><div className="panel loading">Entrée en combat…</div></div>)}
        {w?.phase === 'playing' && mine?.context === 'respawning' && <div className="respawn-overlay">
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
    {s.notice && <div className="toast" role="status">{s.notice}<button onClick={() => notify('')} aria-label="Fermer la notification">×</button></div>}
  </div>;
}

