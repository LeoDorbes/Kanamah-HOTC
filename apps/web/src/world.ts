import Phaser from 'phaser';
import { AVATARS, FORESTS, RULES, walkable, type PlayerView } from '@kanamah/protocol';
import { assetsReady, gameStore, send } from './network.ts';

interface Pawn { container:Phaser.GameObjects.Container; sprite:Phaser.GameObjects.Sprite; name:Phaser.GameObjects.Text; bar:Phaser.GameObjects.Graphics; tileX:number;tileY:number;row:number }
let activeScene:WorldScene|undefined;
export function centerWorld() {activeScene?.centerPlayer();}
class WorldScene extends Phaser.Scene {
  private pawns=new Map<string,Pawn>(); private enemies=new Map<string,Pawn>();
  private markers=new Map<string,{container:Phaser.GameObjects.Container;label:Phaser.GameObjects.Text}>();
  private keys!:Record<string,Phaser.Input.Keyboard.Key>; private lastKey=0; private followed='';
  private cursor!:Phaser.GameObjects.Graphics;
  constructor(){super('colony');}
  preload(){
    for(const a of AVATARS)this.load.spritesheet(a.id,`/graphics/Characters/${a.file}`,{frameWidth:32,frameHeight:48});
    this.load.spritesheet('snake','/graphics/Characters/055-Snake01.png',{frameWidth:64,frameHeight:48});
    this.load.image('land','/graphics/Tilesets/001-Grassland01.png');
    this.load.image('village','/graphics/Tilesets/023-FarmVillage01.png');
    this.load.image('sword','/graphics/Icons/001-Weapon01.png');
  }
  create(){
    activeScene=this;
    this.textures.get('land').add('grass',0,0,0,32,32);
    this.textures.get('land').add('tree',0,0,160,112,160);
    this.textures.get('village').add('heart',0,0,736,160,288);
    // Isolate the repeating frame to avoid atlas bleeding at fractional camera zoom.
    const ground=this.textures.createCanvas('ground',32,32)!;
    ground.getContext().drawImage(this.textures.get('land').getSourceImage() as HTMLImageElement,0,0,32,32,0,0,32,32);
    ground.refresh();
    this.add.tileSprite(0,0,RULES.width*32,RULES.height*32,'ground').setOrigin(0);
    const roads=this.add.graphics(); roads.fillStyle(0xa58c54,.72);
    roads.fillRect(23*32,0,3*32,RULES.height*32);roads.fillRect(0,16*32,RULES.width*32,2*32);
    roads.fillStyle(0xbdad76,.65);roads.fillRect(24*32,0,32,RULES.height*32);roads.fillRect(0,16.5*32,RULES.width*32,32);
    const edge=this.add.graphics();edge.fillStyle(0x243f30,.6);edge.fillRect(0,0,1536,32);edge.fillRect(0,992,1536,32);edge.fillRect(0,0,32,1024);edge.fillRect(1504,0,32,1024);
    for(const t of FORESTS)this.add.image((t.x+.5)*32,(t.y+1)*32,'land','tree').setOrigin(.5,1).setScale(.8).setDepth((t.y+1)*32);
    for(let i=0;i<32;i++){
      const x=2+(i*17)%44,y=2+(i*7)%27;
      if(Math.abs(x-24)>3&&Math.abs(y-16)>2)this.add.image(x*32,y*32,'land','tree').setOrigin(.5,1).setScale(.32).setAlpha(.8).setDepth(y*32-1);
    }
    const baseX=24.5*32,baseY=17*32;
    this.add.ellipse(baseX,baseY-4,148,45,0x1b2b26,.35).setDepth(baseY-1);
    this.add.image(baseX,baseY,'village','heart').setOrigin(.5,1).setScale(.62).setDepth(baseY);
    this.add.text(baseX,baseY+12,'HEART OF THE CITY',{fontFamily:'Georgia',fontSize:'14px',color:'#fff1c8',stroke:'#182921',strokeThickness:4}).setOrigin(.5,0).setDepth(baseY+1);
    this.cursor=this.add.graphics().setDepth(2000);
    this.cameras.main.setBounds(0,0,RULES.width*32,RULES.height*32).centerOn(baseX,baseY).setZoom(1.25);
    this.keys=this.input.keyboard!.addKeys('W,A,S,D,Z,Q,UP,LEFT,DOWN,RIGHT',false) as Record<string,Phaser.Input.Keyboard.Key>;
    this.input.on(Phaser.Input.Events.POINTER_DOWN,(pointer:Phaser.Input.Pointer)=>{
      const s=gameStore.get();const me=s.world?.players[s.me];if(s.world?.phase!=='playing'||me?.context!=='world')return;
      const p=this.cameras.main.getWorldPoint(pointer.x,pointer.y);const x=Math.floor(p.x/32),y=Math.floor(p.y/32);
      const marker=Object.values(s.world.fights).find(f=>Math.abs(f.x-x)<=1&&Math.abs(f.y-y)<=1);
      if(marker){send({type:'join',combatId:marker.id});return;}
      if(walkable(x,y)){send({type:'move',x,y});this.cursor.clear().lineStyle(2,0xf5d58b,.9).strokeRect(x*32+4,y*32+4,24,24);this.cursor.setAlpha(1);}
    });
    this.input.on(Phaser.Input.Events.POINTER_WHEEL,(_p:unknown,_o:unknown,_dx:number,dy:number)=>{
      this.cameras.main.setZoom(Phaser.Math.Clamp(this.cameras.main.zoom-dy*.001,.65,2));
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN,()=>{if(activeScene===this)activeScene=undefined;});
    assetsReady();
  }
  centerPlayer(){
    const me=gameStore.get().me,p=this.pawns.get(me);
    if(p){this.cameras.main.startFollow(p.container,true,.1,.1);this.followed=me;}
    else this.cameras.main.centerOn(24.5*32,17*32);
  }
  private makePawn(id:string,name:string,texture:string,x:number,y:number):Pawn{
    const sprite=this.add.sprite(0,0,texture,1).setOrigin(.5,1);
    const label=this.add.text(0,8,name,{fontFamily:'system-ui',fontSize:'13px',color:'#fff8df',stroke:'#152520',strokeThickness:3}).setOrigin(.5,0);
    const shadow=this.add.ellipse(0,-3,25,10,0x0d211d,.35);
    const bar=this.add.graphics();const container=this.add.container((x+.5)*32,(y+1)*32,[shadow,sprite,label,bar]);
    return{container,sprite,name:label,bar,tileX:x,tileY:y,row:0};
  }
  private updatePawn(pawn:Pawn,p:{x:number;y:number;hp:number;maxHp:number},time:number,delta:number,mine:boolean){
    const tx=(p.x+.5)*32,ty=(p.y+1)*32,dx=tx-pawn.container.x,dy=ty-pawn.container.y;
    const moving=Math.abs(dx)+Math.abs(dy)>.6;
    if(moving)pawn.row=Math.abs(dx)>Math.abs(dy)?(dx>0?2:1):(dy>0?0:3);
    pawn.container.x+=dx*Math.min(1,delta/65);pawn.container.y+=dy*Math.min(1,delta/65);
    pawn.container.setDepth(pawn.container.y+1);
    pawn.sprite.setFrame(pawn.row*4+(moving?Math.floor(time/150)%4:1));
    pawn.bar.clear();
    if(mine)pawn.bar.lineStyle(2,0xffdb82,.85).strokeEllipse(0,-3,32,14);
    if(p.hp<p.maxHp){pawn.bar.fillStyle(0x12251e,.9).fillRect(-16,-52,32,4);pawn.bar.fillStyle(mine?0xf0cd73:0x7bc7a3).fillRect(-16,-52,32*p.hp/p.maxHp,4);}
  }
  update(time:number,delta:number){
    const s=gameStore.get(),w=s.world;if(!w||!this.cursor)return;
    const me=w.players[s.me];
    for(const [id,pawn]of this.pawns)if(!w.players[id]||w.players[id].context!=='world'){pawn.container.destroy();this.pawns.delete(id);if(id===this.followed){this.cameras.main.stopFollow();this.followed='';}}
    for(const p of Object.values(w.players).filter(p=>p.context==='world')){
      let pawn=this.pawns.get(p.id);if(!pawn){pawn=this.makePawn(p.id,p.name,p.avatar,p.x,p.y);this.pawns.set(p.id,pawn);}
      pawn.container.setAlpha(p.connected?1:.45);this.updatePawn(pawn,p,time,delta,p.id===s.me);
      pawn.name.setVisible(p.id===s.me||!me||Math.abs(p.x-me.x)+Math.abs(p.y-me.y)<8);
    }
    for(const [id,pawn]of this.enemies)if(!w.monsters[id]){pawn.container.destroy();this.enemies.delete(id);}
    for(const m of Object.values(w.monsters)){
      let pawn=this.enemies.get(m.id);if(!pawn){pawn=this.makePawn(m.id,'','snake',m.x,m.y);pawn.sprite.setScale(.7);this.enemies.set(m.id,pawn);}
      this.updatePawn(pawn,m,time,delta,false);
    }
    for(const [id,m]of this.markers)if(!w.fights[id]){m.container.destroy();this.markers.delete(id);}
    for(const f of Object.values(w.fights)){
      let marker=this.markers.get(f.id);if(!marker){
        const ring=this.add.ellipse(0,0,48,22,0xe7bd64,.25).setStrokeStyle(1,0xf4d785,.7);
        const sword=this.add.image(0,-20,'sword').setDisplaySize(36,36);
        const label=this.add.text(0,8,'',{fontFamily:'system-ui',fontSize:'14px',color:'#fff1c8',backgroundColor:'#24352b',padding:{x:6,y:3}}).setOrigin(.5,0);
        marker={container:this.add.container((f.x+.5)*32,(f.y+.5)*32,[ring,sword,label]).setDepth((f.y+1)*32+2),label};this.markers.set(f.id,marker);
      }
      marker.label.setText(`${f.count}/6`);marker.container.setAlpha(f.count>=6?.6:1);
    }
    if(me?.context==='world'&&this.followed!==me.id)this.centerPlayer();
    const focused=document.activeElement?.tagName;
    if(w.phase==='playing'&&me?.context==='world'&&time-this.lastKey>=RULES.playerStepMs&&focused!=='INPUT'){
      const k=this.keys;const x=me.x+(k.D.isDown||k.RIGHT.isDown?1:k.A.isDown||k.Q.isDown||k.LEFT.isDown?-1:0);
      const y=me.y+(k.S.isDown||k.DOWN.isDown?1:k.W.isDown||k.Z.isDown||k.UP.isDown?-1:0);
      if((x!==me.x||y!==me.y)&&walkable(x,y)){send({type:'move',x,y});this.lastKey=time;}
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
