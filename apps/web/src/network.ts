import { Client, type Room } from '@colyseus/sdk';
import { COLONY_SERVICES, RULES, WORLD_MAP_PROTOCOL, distance, type Ack, type CombatView, type Command, type InventoryView,
  type StreamManifest, type VendorId, type WorldMapArea, type WorldMapPage, type WorldView } from '@kanamah/protocol';
import { discoveryStore, streamedTerrain } from './streamed-terrain.ts';
const endpoint=import.meta.env.VITE_GAME_SERVER || (import.meta.env.DEV ? `${location.protocol}//${location.hostname}:2567` : location.origin);
const sdk=new Client(endpoint);
interface Snapshot { world:WorldView|null; combat:CombatView|null; inventory:InventoryView|null; me:string; busy:boolean; connection:string; notice:string; assetsReady:boolean; vendorDialogue:VendorId|null; worldMapAvailable:boolean }
let snapshot:Snapshot={world:null,combat:null,inventory:null,me:'',busy:false,connection:'offline',notice:'',assetsReady:false,vendorDialogue:null,worldMapAvailable:false};
const subscribers=new Set<()=>void>();
const worldMapRequests = new Map<number, (page: WorldMapPage) => void>();
let worldMapSequence = 0;
let room:Room|null=null, pingTimer:ReturnType<typeof setInterval>|undefined, noticeTimer:ReturnType<typeof setTimeout>|undefined;
let offset=0, manualLeave=false;
const emit=(patch:Partial<Snapshot>)=>{snapshot={...snapshot,...patch};subscribers.forEach(f=>f());};
export const gameStore={get:()=>snapshot,subscribe:(f:()=>void)=>{subscribers.add(f);return()=>subscribers.delete(f);}};
export function notify(notice:string) {emit({notice});clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>emit({notice:''}),5000);}
export function closeVendorDialogue() { emit({vendorDialogue:null}); }
export const serverNow=()=>Date.now()+offset;
function attach(joined:Room) {
  room=joined; manualLeave=false;
  streamedTerrain.reset();
  worldMapRequests.clear();
  sessionStorage.setItem('hoc:token',joined.reconnectionToken);
  emit({me:joined.sessionId,connection:'online',busy:false,combat:null,inventory:null,assetsReady:false,vendorDialogue:null,worldMapAvailable:false});
  joined.onStateChange((state:unknown)=>{
    const world=(state as {toJSON:()=>WorldView}).toJSON();
    const player = world.players[joined.sessionId];
    const vendor = COLONY_SERVICES.find(service => service.id === snapshot.vendorDialogue);
    const vendorDialogue = world.phase === 'playing' && player?.context === 'world'
      && vendor && distance(player, vendor.position) <= RULES.vendorTalkRadius ? vendor.id : null;
    emit({world,vendorDialogue});
    if(world.phase==='loading'&&snapshot.assetsReady&&!world.players[joined.sessionId]?.loaded) send({type:'loaded'});
  });
  joined.onMessage('combat',(combat:CombatView|null)=>emit({combat}));
  joined.onMessage('inventory',(inventory:InventoryView)=>emit({inventory}));
  joined.onMessage('terrain-manifest', (manifest: StreamManifest) => {
    if (room !== joined) return;
    streamedTerrain.receiveManifest(manifest);
    emit({worldMapAvailable:manifest.worldMapProtocol===WORLD_MAP_PROTOCOL});
  });
  joined.onMessage('terrain-chunks', chunks => streamedTerrain.receiveChunks(chunks));
  joined.onMessage('terrain-discovery', update => discoveryStore.receive(update));
  joined.onMessage('world-map-page', (page: WorldMapPage) => {
    if (room !== joined) return;
    worldMapRequests.get(page.id)?.(page);
    if (page.done) worldMapRequests.delete(page.id);
  });
  joined.onMessage('ack',(ack:Ack)=>{
    if(!ack.ok) notify(ack.error??'Action refusée.');
    else if (ack.vendorId) emit({ vendorDialogue: ack.vendorId });
  });
  joined.onMessage('pong',({clientNow,serverNow:time}:{clientNow:number;serverNow:number})=>{offset=time-(clientNow+Date.now())/2;});
  joined.onDrop(()=>{worldMapRequests.clear();emit({connection:'reconnecting',vendorDialogue:null,worldMapAvailable:false});notify('Connexion interrompue. Reconnexion en cours…');});
  joined.onReconnect(()=>{sessionStorage.setItem('hoc:token',joined.reconnectionToken);emit({connection:'online'});joined.send('subscribe');joined.send('ping',Date.now());});
  joined.onError((_code,message)=>notify(message??'Erreur de connexion.'));
  joined.onLeave(()=>{
    if(room!==joined)return;
    clearInterval(pingTimer);room=null;sessionStorage.removeItem('hoc:token');
    streamedTerrain.reset();
    worldMapRequests.clear();
    emit({connection:'offline',world:null,combat:null,inventory:null,me:'',busy:false,vendorDialogue:null,worldMapAvailable:false});
    if(!manualLeave)notify('La connexion à la partie est terminée.');
  });
  joined.send('subscribe');joined.send('ping',Date.now());clearInterval(pingTimer);pingTimer=setInterval(()=>joined.send('ping',Date.now()),15000);
}
export async function connect(mode:'create'|'join'|'quick',name:string,code='') {
  if(snapshot.busy)return;emit({busy:true,notice:''});
  try {
    const options={name:name.trim(),visibility:mode==='quick'?'public':'private'};
    const joined=mode==='create'?await sdk.create('colony',options):mode==='quick'?await sdk.joinOrCreate('colony',options):await sdk.joinById(code.trim().toUpperCase(),options);
    attach(joined);localStorage.setItem('hoc:name',name.trim());
  } catch(error) {emit({busy:false});notify(error instanceof Error?error.message:'Impossible de rejoindre la partie.');}
}
export async function resume() {
  const token=sessionStorage.getItem('hoc:token');if(!token)return;
  emit({busy:true,connection:'reconnecting'});
  try {attach(await sdk.reconnect(token));}catch {sessionStorage.removeItem('hoc:token');emit({busy:false,connection:'offline'});notify('La réservation a expiré. Vous pouvez rejoindre une nouvelle partie.');}
}
type WithoutId<T> = T extends Command ? Omit<T,'commandId'> : never;
let commandSequence=0;
export function send(command:WithoutId<Command>) {if(room&&snapshot.connection==='online')room.send('command',{...command,commandId:`web-${Date.now().toString(36)}-${++commandSequence}`});}
export function assetsReady() {emit({assetsReady:true});if(snapshot.world?.phase==='loading')send({type:'loaded'});}
export async function leave() {manualLeave=true;sessionStorage.removeItem('hoc:token');await room?.leave();}

export function requestWorldMap(area: WorldMapArea, receive: (page: WorldMapPage) => void) {
  const current = room;
  if (!current || snapshot.connection !== 'online' || !snapshot.worldMapAvailable) return;
  const id = ++worldMapSequence;
  worldMapRequests.set(id, receive);
  current.send('world-map', {type: 'view', id, ...area});
  return () => {
    if (worldMapRequests.delete(id) && room === current && snapshot.connection === 'online' && snapshot.worldMapAvailable) {
      current.send('world-map', {type: 'close', id});
    }
  };
}
