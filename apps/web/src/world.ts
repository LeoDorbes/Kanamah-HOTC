import Phaser from 'phaser';
import { AVATARS, COLONY_PLAZA, FORESTS, HEART_FOOTPRINT, HEART_POSITION, MAP, RULES, distance, walkable, type Point } from '@kanamah/protocol';
import { characterFrame } from './character-poses.ts';
import { drawColony, loadColony } from './colony-scene.ts';
import { assetsReady, gameStore, send } from './network.ts';

interface Pawn {
  container: Phaser.GameObjects.Container; sprite: Phaser.GameObjects.Sprite;
  name: Phaser.GameObjects.Text; bar: Phaser.GameObjects.Graphics;
  from: Point; target: Point; since: number; row: number;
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
  constructor(){super('colony');}
  preload(){
    for(const a of AVATARS)this.load.spritesheet(a.id,`/graphics/Characters/${a.file}`,{frameWidth:32,frameHeight:48});
    this.load.spritesheet('snake','/graphics/Characters/055-Snake01.png',{frameWidth:64,frameHeight:48});
    this.load.image('land','/graphics/Tilesets/001-Grassland01.png');
    loadColony(this);
    this.load.image('sword','/graphics/Icons/001-Weapon01.png');
  }
  create(){
    activeScene=this;
    this.textures.get('land').add('grass',0,0,0,32,32);
    this.textures.get('land').add('tree',0,0,160,112,160);
    // Isolate the repeating frame to avoid atlas bleeding at fractional camera zoom.
    const ground=this.textures.createCanvas('ground',32,32)!;
    ground.getContext().drawImage(this.textures.get('land').getSourceImage() as HTMLImageElement,0,0,32,32,0,0,32,32);
    ground.refresh();
    const { tile } = RULES;
    const width = RULES.width * tile, height = RULES.height * tile;
    const chunk = 32 * tile;
    for (let y = 0; y < height; y += chunk) {
      for (let x = 0; x < width; x += chunk) {
        this.add.tileSprite(x, y, Math.min(chunk, width - x), Math.min(chunk, height - y), 'ground').setOrigin(0);
      }
    }
    const roads = this.add.graphics().fillStyle(0xa58c54, .72);
    roads.fillRect(baseX - 1.5 * tile, 0, 3 * tile, height);
    roads.fillRect(0, baseY - tile, width, 2 * tile);
    roads.fillStyle(0xbdad76, .65);
    roads.fillRect(baseX - tile / 2, 0, tile, height);
    roads.fillRect(0, baseY - tile / 2, width, tile);
    drawColony(this, vendorId => {
      const { world, me } = gameStore.get();
      if (world?.phase === 'playing' && world.players[me]?.context === 'world') send({ type: 'talk', vendorId });
    });
    const border = tile * MAP.border;
    const edge = this.add.graphics().fillStyle(0x243f30, .6);
    edge.fillRect(0, 0, width, border);
    edge.fillRect(0, height - border, width, border);
    edge.fillRect(0, border, border, height - 2 * border);
    edge.fillRect(width - border, border, border, height - 2 * border);
    for (const tree of FORESTS) {
      const y = (tree.y + 1) * tile;
      this.add.image((tree.x + .5) * tile, y, 'land', 'tree').setOrigin(.5, 1).setScale(.8).setDepth(y);
    }
    for (let row = 3; row < RULES.height - 4; row += 6) {
      for (let column = 3; column < RULES.width - 4; column += 7) {
        const x = column + (row * 17 + column * 11) % 4;
        const y = row + (row * 7 + column * 13) % 4;
        if (x >= COLONY_PLAZA.left && x <= COLONY_PLAZA.right && y >= COLONY_PLAZA.top && y <= COLONY_PLAZA.bottom) continue;
        if (Math.abs(x - HEART_POSITION.x) <= 3 || Math.abs(y - HEART_FOOTPRINT.bottom) <= 2 || !walkable(x, y)) continue;
        this.add.image(x * tile, y * tile, 'land', 'tree').setOrigin(.5, 1).setScale(.32).setAlpha(.8).setDepth(y * tile - 1);
      }
    }
    this.cursor=this.add.graphics().setDepth(height + 1);
    this.cameras.main.setBounds(0, 0, width, height).centerOn(baseX, baseY).setZoom(.9);
    this.keys=this.input.keyboard!.addKeys('W,A,S,D,Z,Q,UP,LEFT,DOWN,RIGHT',false) as Record<string,Phaser.Input.Keyboard.Key>;
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) => {
      const { world, me } = gameStore.get();
      if (world?.phase !== 'playing' || world.players[me]?.context !== 'world') return;
      const point = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      const x = point.x / RULES.tile;
      const y = point.y / RULES.tile;
      if (!walkable(x, y)) return;
      send({type: 'move', x, y});
      this.cursor.clear().lineStyle(2, 0xf5d58b, .9).strokeCircle(point.x, point.y, 8).setAlpha(1);
    });
    this.input.on(Phaser.Input.Events.POINTER_WHEEL,(_p:unknown,_o:unknown,_dx:number,dy:number)=>{
      this.cameras.main.setZoom(Phaser.Math.Clamp(this.cameras.main.zoom-dy*.001,.65,2));
    });
    const stopSteering = () => this.updateSteering(0, 0, this.time.now);
    window.addEventListener('blur', stopSteering);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('blur', stopSteering);
      stopSteering();
      if (activeScene === this) activeScene = undefined;
    });
    assetsReady();
  }
  centerPlayer(){
    const me=gameStore.get().me,p=this.pawns.get(me);
    if(p){this.cameras.main.startFollow(p.container,true,.1,.1);this.followed=me;}
    else this.cameras.main.centerOn(baseX, baseY);
  }
  private makePawn(name:string,texture:string,x:number,y:number):Pawn{
    const sprite=this.add.sprite(0,0,texture,characterFrame(0)).setOrigin(.5,1);
    const label=this.add.text(0,8,name,{fontFamily:'system-ui',fontSize:'13px',color:'#fff8df',stroke:'#152520',strokeThickness:3}).setOrigin(.5,0);
    const shadow=this.add.ellipse(0,-3,25,10,0x0d211d,.35);
    const target = { x: x * RULES.tile, y: y * RULES.tile };
    const bar=this.add.graphics();const container=this.add.container(target.x,target.y,[shadow,sprite,label,bar]);
    return{container,sprite,name:label,bar,from:target,target,since:0,row:0};
  }
  private updatePawn(pawn:Pawn,p:{x:number;y:number;hp:number;maxHp:number},time:number,mine:boolean){
    const x = p.x * RULES.tile, y = p.y * RULES.tile;
    if (x !== pawn.target.x || y !== pawn.target.y) {
      const dx = x - pawn.target.x, dy = y - pawn.target.y;
      pawn.from = { x: pawn.container.x, y: pawn.container.y };
      pawn.target = { x, y };
      pawn.since = time;
      pawn.row = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 2 : 1) : (dy > 0 ? 0 : 3);
    }
    const progress = Math.min(1, (time - pawn.since) / RULES.worldPatchMs);
    const moving = progress < 1 && (pawn.from.x !== x || pawn.from.y !== y);
    pawn.container.setPosition(Phaser.Math.Linear(pawn.from.x, x, progress), Phaser.Math.Linear(pawn.from.y, y, progress));
    pawn.container.setDepth(pawn.container.y+1);
    pawn.sprite.setFrame(characterFrame(pawn.row, moving ? time : undefined));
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
    const s=gameStore.get(),w=s.world;if(!w||!this.cursor){this.steering = {dx:0,dy:0,sentAt:0};return;}
    const me=w.players[s.me];
    for(const [id,pawn]of this.pawns)if(!w.players[id]||w.players[id].context!=='world'){pawn.container.destroy();this.pawns.delete(id);if(id===this.followed){this.cameras.main.stopFollow();this.followed='';}}
    for(const p of Object.values(w.players).filter(p=>p.context==='world')){
      let pawn=this.pawns.get(p.id);if(!pawn){pawn=this.makePawn(p.name,p.avatar,p.x,p.y);this.pawns.set(p.id,pawn);}
      pawn.container.setAlpha(p.connected?1:.45);this.updatePawn(pawn,p,time,p.id===s.me);
      pawn.name.setVisible(p.id===s.me||!me||distance(p,me)<8);
    }
    for(const [id,pawn]of this.enemies)if(!w.monsters[id]){pawn.container.destroy();this.enemies.delete(id);}
    for(const m of Object.values(w.monsters)){
      let pawn=this.enemies.get(m.id);if(!pawn){pawn=this.makePawn('','snake',m.x,m.y);pawn.sprite.setScale(.7);this.enemies.set(m.id,pawn);}
      this.updatePawn(pawn,m,time,false);
    }
    for(const [id,m]of this.markers)if(!w.fights[id]){m.container.destroy();this.markers.delete(id);}
    for(const f of Object.values(w.fights)){
      let marker=this.markers.get(f.id);if(!marker){
        const ring=this.add.ellipse(0,0,48,22,0xe7bd64,.25).setStrokeStyle(1,0xf4d785,.7);
        const sword=this.add.image(0,-20,'sword').setDisplaySize(36,36).setInteractive({useHandCursor:true});
        sword.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (_pointer: unknown, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
          event.stopPropagation();
          const { world, me } = gameStore.get();
          if (world?.phase === 'playing' && world.players[me]?.context === 'world') send({type:'join', combatId:f.id});
        });
        const label=this.add.text(0,8,'',{fontFamily:'system-ui',fontSize:'14px',color:'#fff1c8',backgroundColor:'#24352b',padding:{x:6,y:3}}).setOrigin(.5,0);
        marker={container:this.add.container(f.x*RULES.tile,f.y*RULES.tile,[ring,sword,label]).setDepth(f.y*RULES.tile+2),label};this.markers.set(f.id,marker);
      }
      marker.label.setText(`${f.count}/6`);marker.container.setAlpha(f.count>=6?.6:1);
    }
    if (me?.context === 'world') {
      if (this.followed !== me.id) this.centerPlayer();
      const inPlaza = me.x >= COLONY_PLAZA.left && me.x <= COLONY_PLAZA.right
        && me.y >= COLONY_PLAZA.top && me.y <= COLONY_PLAZA.bottom;
      this.cameras.main.setFollowOffset(0, inPlaza ? RULES.tile * 2.5 : 0);
    }
    const focused = document.activeElement?.matches('input, textarea, select, [contenteditable=true]');
    if (w.phase === 'playing' && me?.context === 'world' && s.connection === 'online' && !document.hidden && !focused) {
      const keys = this.keys;
      const dx = Number(keys.D.isDown || keys.RIGHT.isDown) - Number(keys.A.isDown || keys.Q.isDown || keys.LEFT.isDown);
      const dy = Number(keys.S.isDown || keys.DOWN.isDown) - Number(keys.W.isDown || keys.Z.isDown || keys.UP.isDown);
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
