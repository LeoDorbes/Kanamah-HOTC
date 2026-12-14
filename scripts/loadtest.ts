import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import { cpus, platform, arch } from 'node:os';
import { Client, type Room } from '@colyseus/sdk';
import { ACTIONS, HEART_POSITION, RULES, SURVIVAL, distance, getClass, type Ack, type CombatView, type WorldView } from '@kanamah/protocol';

const endpoint=process.env.LOAD_URL??'http://127.0.0.1:2567';
const duration=Number(process.env.LOAD_SECONDS??(SURVIVAL.preparationMs/1000+90))*1000;
const count=Number(process.env.LOAD_CLIENTS??64);
const client=new Client(endpoint);
type Bot={room:Room;state:any;combat:CombatView|null;lastAction:string;sent:number;acks:number};
const bots:Bot[]=[],pending=new Map<string,number>(),latencies:number[]=[];
let seq=0,commands=0,actions=0,rejections=0,states=0,peakCombats=0,peakCombatPlayers=0,reconnects=0;
const rejectionReasons:Record<string,number>={};
const failures:string[]=[];
let running=true;
const wait=async(check:()=>boolean,timeout=10000)=>{const end=Date.now()+timeout;while(!check()){if(Date.now()>end)throw new Error('Délai dépassé pendant le test de charge.');await new Promise(r=>setTimeout(r,25));}};
function send(bot:Bot,value:object){const commandId=`load-${++seq}`;pending.set(commandId,performance.now());commands++;bot.sent++;bot.room.send('command',{...value,commandId});}
function act(bot:Bot){
  const f=bot.combat;if(!f||f.phase!=='planning'||f.choices[bot.room.sessionId])return;
  const key=`${f.id}:${f.turn}`;if(key===bot.lastAction)return;
  const me=f.actors.find(a=>a.id===bot.room.sessionId),enemy=f.actors.find(a=>a.side==='monster'&&a.hp>0);
  if(me?.side!=='player'||!enemy||me.hp<=0)return;bot.lastAction=key;
  // Leave a short rally window so nearby bots actually join six-player encounters.
  setTimeout(()=>{
    const current=bot.combat;
    if(!running||current?.id!==f.id||current.turn!==f.turn||current.phase!=='planning'||current.choices[me.id])return;
    const [basic, skill] = getClass(me.avatar).actions;
    const heal = ACTIONS[skill].effect === 'heal';
    const useSkill = me.mp >= ACTIONS[skill].cost && (!heal || me.hp < 45);
    actions++;
    send(bot,{type:'act',combatId:f.id,turn:f.turn,kind:useSkill ? skill : basic,target:useSkill && heal ? me.id : enemy.id});
  },1200);
}
function attach(room:Room){
  const bot:Bot={room,state:null,combat:null,lastAction:'',sent:0,acks:0};bots.push(bot);
  room.onStateChange((state:any)=>{bot.state=state;states++;});
  room.onMessage('combat',(f:CombatView|null)=>{bot.combat=f;act(bot);});
  room.onMessage('ack',(ack:Ack)=>{const began=pending.get(ack.commandId);if(began!==undefined){latencies.push(performance.now()-began);pending.delete(ack.commandId);}bot.acks++;if(!ack.ok){rejections++;const reason=ack.error??'Inconnu';rejectionReasons[reason]=(rejectionReasons[reason]??0)+1;}});
  room.onError((code,message)=>failures.push(`${code}: ${message}`));
  room.onReconnect(()=>{reconnects++;room.send('subscribe');});room.send('subscribe');return bot;
}
let interval:ReturnType<typeof setInterval>|undefined;
const start=Date.now();let rejectedExtra=false;
try{
  const first=attach(await client.create('colony',{name:'Charge 01',avatar:'fighter',visibility:'private'}));
  await Promise.all(Array.from({length:count-1},async(_,i)=>attach(await client.joinById(first.room.roomId,{name:`Charge ${String(i+2).padStart(2,'0')}`,avatar:'fighter',visibility:'private'}))));
  await wait(()=>bots.every(b=>b.state?.players?.size===count));
  if(count===64){try{const extra=await client.joinById(first.room.roomId,{name:'Soixante-cinq',avatar:'fighter',visibility:'private'});await extra.leave();}catch{rejectedExtra=true;}assert.ok(rejectedExtra,'Le 65e joueur doit être refusé.');}
  for(const bot of bots)send(bot,{type:'ready',ready:true});
  await wait(()=>bots.every(b=>b.state?.players?.get(b.room.sessionId)?.ready));
  send(first,{type:'start'});await wait(()=>first.state?.phase==='loading');
  for(const bot of bots)send(bot,{type:'loaded'});
  await wait(()=>bots.every(b=>b.state?.phase==='playing'));
  console.log(`${count} clients actifs dans la partie ${first.room.roomId}. Scénario de ${duration/1000}s.`);
  interval=setInterval(()=>{
    for(const bot of bots){
      if(!bot.state||bot.state.phase!=='playing')continue;
      const world=bot.state.toJSON() as WorldView,me=world.players[bot.room.sessionId];
      peakCombats=Math.max(peakCombats,Object.keys(world.fights).length);
      for(const f of Object.values(world.fights)){peakCombatPlayers=Math.max(peakCombatPlayers,f.count);if(f.count>6)failures.push('Combat au-delà de 6 joueurs.');}
      if(!me||me.context!=='world')continue;
      const fight=Object.values(world.fights).find(f=>f.count<RULES.maxCombatPlayers&&f.phase==='planning'&&distance(me,f)<=RULES.joinRadius);
      if(fight){send(bot,{type:'join',combatId:fight.id});continue;}
      const monster=Object.values(world.monsters).sort((a,b)=>distance(a,me)-distance(b,me))[0];
      if(monster)send(bot,{type:'move',x:monster.x,y:monster.y});
      else if(world.heartHp<world.heartMaxHp-50&&distance(me,HEART_POSITION)<=RULES.repairRadius)send(bot,{type:'repair'});
    }
  },600);
  // One deliberate network loss exercises the SDK's automatic recovery after room uptime > 5s.
  const dropTimer=setTimeout(()=>{if(bots[1])bots[1].room.connection.close();},8000);
  await new Promise(r=>setTimeout(r,duration));clearTimeout(dropTimer);clearInterval(interval);
  const world=bots[0].state.toJSON() as WorldView;
  const sorted=latencies.sort((a,b)=>a-b),percentile=(p:number)=>Number((sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))]??0).toFixed(2));
  const result={date:new Date().toISOString(),endpoint,clients:count,durationSeconds:duration/1000,
    room:first.room.roomId,rejected65th:rejectedExtra,commands,combatActions:actions,acks:latencies.length,
    rejectedCommands:rejections,rejectionReasons,snapshots:states,peakCombats,peakCombatPlayers,reconnects,
    ackMs:{p50:percentile(.5),p95:percentile(.95),max:sorted.at(-1)},
    finalPhase:world.phase,survivalPhase:world.survivalPhase,invasionNumber:world.invasionNumber,heartHp:world.heartHp,failures,
    everyClientSentCommands:bots.every(b=>b.sent>3),elapsedMs:Date.now()-start,
    machine:{os:platform(),arch:arch(),cpu:cpus()[0]?.model,logicalCpus:cpus().length},
    note:'Générateur et serveur sur le même ordinateur, processus séparés. Le rendu navigateur est vérifié séparément.'};
  await mkdir('artifacts',{recursive:true});await writeFile('artifacts/loadtest.json',JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
  assert.equal(failures.length,0);assert.ok(result.everyClientSentCommands);assert.ok(actions>0);assert.ok(peakCombatPlayers<=6);assert.ok(reconnects>0);
  if(count>=6)assert.equal(peakCombatPlayers,6,'Le scénario doit exercer un combat de six joueurs.');
}finally{
  running=false;clearInterval(interval);for(const bot of bots){try{await bot.room.leave();}catch{}}
}
