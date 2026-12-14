import Phaser from 'phaser';
import { CHUNK_SIZE, CLASSES, COLONY_PLAZA, HEART_FOOTPRINT, HEART_POSITION, MONSTERS, RULES, TILE, VIEW_CHUNK_RADIUS,
  cellInChunk, chunkAt, chunkKey, distance, type Point } from '@kanamah/protocol';
import { characterFrame } from './character-poses.ts';
import { drawColony, loadColony } from './colony-scene.ts';
import { gameStore, send } from './network.ts';
import { drawTerrain } from './world-terrain.ts';
import { streamedTerrain } from './streamed-terrain.ts';

interface Pawn {
  container: Phaser.GameObjects.Container; sprite: Phaser.GameObjects.Sprite;
  name: Phaser.GameObjects.Text; bar: Phaser.GameObjects.Graphics;
  from: Point; target: Point; since: number; row: number; animated: boolean;
}
let activeScene:WorldScene|undefined;
const baseX = HEART_POSITION.x * RULES.tile;
const baseY = HEART_FOOTPRINT.bottom * RULES.tile;
export function centerWorld() {activeScene?.centerPlayer();}
class WorldScene extends Phaser.Scene {
  private pawns=new Map<string,Pawn>(); private enemies=new Map<string,Pawn>();
  private markers=new Map<string,{container:Phaser.GameObjects.Container;label:Phaser.GameObjects.Text}>();
  private keys!:Record<string,Phaser.Input.Keyboard.Key>; private followed='';
  private steering = { dx: 0, dy: 0, sentAt: 0 };
  private cursor!:Phaser.GameObjects.Graphics;
  private terrain!: ReturnType<typeof drawTerrain>;
  private origin = {x: 0, y: 0};
  private colonyObjects: (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform)[] = [];
  constructor(){super('colony');}
  preload(){
    for (const profile of CLASSES) {
      this.load.spritesheet(profile.id, `/graphics/Characters/${profile.file}`, {frameWidth:32,frameHeight:48});
    }
    for (const [type, profile] of Object.entries(MONSTERS)) {
      if (profile.worldSheet) this.load.spritesheet(type, `/graphics/Characters/${profile.battler}`, profile.worldSheet);
      else this.load.image(type, `/graphics/Battlers/${profile.battler}`);
    }
    loadColony(this);
    this.load.image('sword','/graphics/Icons/001-Weapon01.png');
  }
  create(){
    activeScene=this;
    this.terrain = drawTerrain(this);
    drawColony(this, vendorId => {
      const { world, me } = gameStore.get();
      if (world?.phase === 'playing' && world.players[me]?.context === 'world') send({ type: 'talk', vendorId });
    });
    this.colonyObjects = this.children.list.slice() as typeof this.colonyObjects;
    this.cursor=this.add.graphics().setDepth(1e12);
    this.cameras.main.centerOn(baseX, baseY).setZoom(.9);
    this.keys=this.input.keyboard!.addKeys('W,A,S,D,Z,Q,UP,LEFT,DOWN,RIGHT',false) as Record<string,Phaser.Input.Keyboard.Key>;
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      const { world, me } = gameStore.get();
      if (world?.phase !== 'playing' || world.players[me]?.context !== 'world' || document.querySelector('#world-map[open]')) return;
      const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const x = (point.x + this.origin.x) / RULES.tile;
      const y = (point.y + this.origin.y) / RULES.tile;
      const chunk = streamedTerrain.chunks.get(chunkKey(chunkAt(x, y)));
      const cell = cellInChunk(x, y);
      if (!chunk || (chunk.tiles[cell] === TILE.water && !chunk.bridges[cell])) return;
      send({type: 'move', x, y});
      this.cursor.clear().lineStyle(2, 0xf5d58b, .9).strokeCircle(point.x, point.y, 8).setAlpha(1);
    });
    this.input.on(Phaser.Input.Events.POINTER_WHEEL,(_p:unknown,_o:unknown,_dx:number,dy:number)=>{
      if (document.querySelector('#world-map[open]')) return;
      const camera = this.cameras.main, minimum = this.minimumZoom();
      camera.setZoom(Phaser.Math.Clamp(camera.zoom - dy * .001, minimum, Math.max(minimum, 2)));
    });
    const stopSteering = () => this.updateSteering(0, 0, this.time.now);
    window.addEventListener('blur', stopSteering);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('blur', stopSteering);
      stopSteering();
      if (activeScene === this) activeScene = undefined;
    });
  }
  private minimumZoom() {
    const camera = this.cameras.main;
    const span = 2 * (VIEW_CHUNK_RADIUS - 1) * CHUNK_SIZE * RULES.tile;
    return Math.max(.65, camera.width / span, camera.height / span);
  }
  private rebase(player: Point) {
    const span = CHUNK_SIZE * RULES.tile;
    const x = Math.floor(player.x / CHUNK_SIZE) * span, y = Math.floor(player.y / CHUNK_SIZE) * span;
    const dx = x - this.origin.x, dy = y - this.origin.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < span * 8) return;
    const camera = this.cameras.main;
    for (const object of this.colonyObjects) object.setPosition(object.x - dx, object.y - dy);
    for (const pawn of [...this.pawns.values(), ...this.enemies.values()]) {
      pawn.container.setPosition(pawn.container.x - dx, pawn.container.y - dy);
    }
    for (const marker of this.markers.values()) marker.container.setPosition(marker.container.x - dx, marker.container.y - dy);
    this.cursor.clear();
    this.origin = {x, y};
    this.terrain.rebase(x, y);
    camera.setScroll(camera.scrollX - dx, camera.scrollY - dy);
  }
  centerPlayer(){
    const me=gameStore.get().me,p=this.pawns.get(me);
    if(p){this.cameras.main.startFollow(p.container,true,.1,.1);this.followed=me;}
    else this.cameras.main.centerOn(baseX - this.origin.x, baseY - this.origin.y);
  }
  private makePawn(name:string,texture:string,x:number,y:number,animated=true):Pawn{
    const sprite=this.add.sprite(0,0,texture,animated ? characterFrame(0) : undefined).setOrigin(.5,1);
    const label=this.add.text(0,8,name,{fontFamily:'system-ui',fontSize:'13px',color:'#fff8df',stroke:'#152520',strokeThickness:3}).setOrigin(.5,0);
    const shadow=this.add.ellipse(0,-3,25,10,0x0d211d,.35);
    const target = { x: x * RULES.tile, y: y * RULES.tile };
    const bar=this.add.graphics();const container=this.add.container(target.x-this.origin.x,target.y-this.origin.y,[shadow,sprite,label,bar]);
    return{container,sprite,name:label,bar,from:target,target,since:0,row:0,animated};
  }
  private updatePawn(pawn:Pawn,p:{x:number;y:number;hp:number;maxHp:number},time:number,mine:boolean){
    const x = p.x * RULES.tile, y = p.y * RULES.tile;
    if (x !== pawn.target.x || y !== pawn.target.y) {
      const dx = x - pawn.target.x, dy = y - pawn.target.y;
      pawn.from = { x: pawn.container.x + this.origin.x, y: pawn.container.y + this.origin.y };
      pawn.target = { x, y };
      pawn.since = time;
      pawn.row = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 2 : 1) : (dy > 0 ? 0 : 3);
    }
    const progress = Math.min(1, (time - pawn.since) / RULES.worldPatchMs);
    const moving = progress < 1 && (pawn.from.x !== x || pawn.from.y !== y);
    pawn.container.setPosition(Phaser.Math.Linear(pawn.from.x, x, progress) - this.origin.x,
      Phaser.Math.Linear(pawn.from.y, y, progress) - this.origin.y);
    pawn.container.setDepth(pawn.container.y + this.origin.y + 1);
    if (pawn.animated) pawn.sprite.setFrame(characterFrame(pawn.row, moving ? time : undefined));
    else pawn.sprite.setY(-3 + Math.sin(time / 300 + x) * 2);
    pawn.bar.clear();
    if(mine)pawn.bar.lineStyle(2,0xffdb82,.85).strokeEllipse(0,-3,32,14);
    if(p.hp<p.maxHp){pawn.bar.fillStyle(0x12251e,.9).fillRect(-16,-52,32,4);pawn.bar.fillStyle(mine?0xf0cd73:0x7bc7a3).fillRect(-16,-52,32*p.hp/p.maxHp,4);}
  }
  private updateSteering(dx: number, dy: number, time: number) {
    const previous = this.steering;
    const changed = dx !== previous.dx || dy !== previous.dy;
    if (!changed && (!(dx || dy) || time - previous.sentAt < RULES.steeringRefreshMs)) return;
    send({type: 'steer', dx, dy});
    this.steering = { dx, dy, sentAt: time };
  }
  update(time:number,delta:number){
    this.terrain?.update();
    const s=gameStore.get(),w=s.world;if(!w||!this.cursor){this.steering = {dx:0,dy:0,sentAt:0};return;}
    const me=w.players[s.me];
    if (me) this.rebase(me);
    const minimum = this.minimumZoom();
    if (this.cameras.main.zoom < minimum) this.cameras.main.setZoom(minimum);
    const nearby = (point: Point) => !me || Math.max(Math.abs(point.x - me.x), Math.abs(point.y - me.y)) < CHUNK_SIZE * (VIEW_CHUNK_RADIUS + 1);
    for(const [id,pawn]of this.pawns)if(!w.players[id]||w.players[id].context!=='world'||!nearby(w.players[id])){pawn.container.destroy();this.pawns.delete(id);if(id===this.followed){this.cameras.main.stopFollow();this.followed='';}}
    for(const p of Object.values(w.players).filter(p=>p.context==='world' && nearby(p))){
      let pawn=this.pawns.get(p.id);if(!pawn){pawn=this.makePawn(p.name,p.avatar,p.x,p.y);this.pawns.set(p.id,pawn);}
      pawn.container.setAlpha(p.connected?1:.45);this.updatePawn(pawn,p,time,p.id===s.me);
      pawn.name.setVisible(p.id===s.me||!me||distance(p,me)<8);
    }
    for(const [id,pawn]of this.enemies)if(!w.monsters[id]||!nearby(w.monsters[id])){pawn.container.destroy();this.enemies.delete(id);}
    for(const m of Object.values(w.monsters).filter(nearby)){
      let pawn = this.enemies.get(m.id);
      if (!pawn) {
        const profile = MONSTERS[m.type];
        pawn = this.makePawn(`${profile.name} · Niv. ${m.level}`, m.type, m.x, m.y, !!profile.worldSheet);
        pawn.sprite.setScale(profile.mapScale);
        if (profile.attack.damageType === 'magic') pawn.name.setColor('#e8d6ff');
        this.enemies.set(m.id, pawn);
      }
      pawn.name.setVisible(!!me && distance(m, me) <= 10);
      this.updatePawn(pawn,m,time,false);
    }
    for(const [id,m]of this.markers)if(!w.fights[id]||!nearby(w.fights[id])){m.container.destroy();this.markers.delete(id);}
    for(const f of Object.values(w.fights).filter(nearby)){
      let marker=this.markers.get(f.id);if(!marker){
        const ring=this.add.ellipse(0,0,48,22,0xe7bd64,.25).setStrokeStyle(1,0xf4d785,.7);
        const sword=this.add.image(0,-20,'sword').setDisplaySize(36,36).setInteractive({useHandCursor:true});
        sword.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (_pointer: unknown, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
          event.stopPropagation();
          const { world, me } = gameStore.get();
          if (world?.phase === 'playing' && world.players[me]?.context === 'world') send({type:'join', combatId:f.id});
        });
        const label=this.add.text(0,8,'',{fontFamily:'system-ui',fontSize:'14px',color:'#fff1c8',backgroundColor:'#24352b',padding:{x:6,y:3}}).setOrigin(.5,0);
        marker={container:this.add.container(f.x*RULES.tile-this.origin.x,f.y*RULES.tile-this.origin.y,[ring,sword,label]).setDepth(f.y*RULES.tile+2),label};this.markers.set(f.id,marker);
      }
      marker.label.setText(`${f.count}/6`);marker.container.setAlpha(f.count>=6?.6:1);
    }
    if (me?.context === 'world') {
      if (this.followed !== me.id) this.centerPlayer();
      const inPlaza = me.x >= COLONY_PLAZA.left && me.x <= COLONY_PLAZA.right
        && me.y >= COLONY_PLAZA.top && me.y <= COLONY_PLAZA.bottom;
      this.cameras.main.setFollowOffset(0, inPlaza ? RULES.tile * 2.5 : 0);
    }
    const mapOpen = document.querySelector('#world-map[open]');
    const focused = mapOpen || document.activeElement?.closest('input, textarea, select, [contenteditable=true], dialog[open]');
    if (w.phase === 'playing' && me?.context === 'world' && s.connection === 'online' && !document.hidden) {
      const keys = this.keys;
      if (mapOpen) for (const key of Object.values(keys)) if (key.isDown) key.reset();
      const dx = focused ? 0 : Number(keys.D.isDown || keys.RIGHT.isDown) - Number(keys.A.isDown || keys.Q.isDown || keys.LEFT.isDown);
      const dy = focused ? 0 : Number(keys.S.isDown || keys.DOWN.isDown) - Number(keys.W.isDown || keys.Z.isDown || keys.UP.isDown);
      this.updateSteering(dx, dy, time);
    } else {
      this.steering = { dx: 0, dy: 0, sentAt: 0 };
    }
    this.cursor.setAlpha(Math.max(0,this.cursor.alpha-delta/1200));
  }
}
export function createWorld(parent:HTMLElement){
  return new Phaser.Game({type:Phaser.AUTO,parent,width:parent.clientWidth,height:parent.clientHeight,
    backgroundColor:'#36533b',pixelArt:true,roundPixels:true,
    scale:{mode:Phaser.Scale.RESIZE},scene:[WorldScene],audio:{noAudio:true},
    render:{antialias:false},fps:{target:60},banner:false});
}
