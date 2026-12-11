import Phaser from 'phaser';
import { COLONY_PLAZA, COLONY_SERVICES, COLONY_WALLS, HEART_FOOTPRINT, RULES, type Footprint, type VendorId } from '@kanamah/protocol';
import { characterFrame } from './character-poses.ts';

const { tile } = RULES;
const atlases = {
  village: '023-FarmVillage01.png',
  smithy: '017-MineTown01.png',
  town: '013-PostTown01.png',
  timber: '015-ForestTown01.png',
  fort: '037-Fort01.png',
  stone: '011-PortTown01.png',
};
const facades = {
  forge: ['smithy', 0, 688, 160, 304],
  counter: ['town', 0, 432, 160, 304],
  militia: ['fort', 0, 592, 96, 176],
  chest: ['timber', 0, 512, 160, 320],
} as const;

export function loadColony(scene: Phaser.Scene) {
  for (const [texture, file] of Object.entries(atlases)) {
    scene.load.image(texture, `/graphics/Tilesets/${file}`);
  }
  for (const service of COLONY_SERVICES) {
    scene.load.spritesheet(`vendor-${service.id}`, `/graphics/Characters/${service.avatar}`, { frameWidth: 32, frameHeight: 48 });
  }
}

function registerHeart(scene: Phaser.Scene) {
  const atlas = scene.textures.get('village').getSourceImage() as HTMLImageElement;
  const heart = scene.textures.createCanvas('heart-building', 160, 261)!;
  const canvas = heart.getContext();
  // The atlas separates the tower from its foundation. Align them into one sprite.
  canvas.drawImage(atlas, 0, 744, 160, 233, 0, 0, 160, 233);
  canvas.drawImage(atlas, 0, 992, 160, 29, 0, 232, 160, 29);
  heart.refresh();
}

function placeBuilding(scene: Phaser.Scene, footprint: Footprint, texture: string, frame?: string) {
  const width = (footprint.right - footprint.left) * tile;
  const x = (footprint.left + footprint.right) * tile / 2, y = footprint.bottom * tile;
  scene.add.ellipse(x, y - 2, width * 1.16, tile * .7, 0x182925, .3).setDepth(y - 1);
  const image = scene.add.image(x, y, texture, frame).setOrigin(.5, 1).setDepth(y);
  image.setScale(width / image.width);
}

export function drawColony(scene: Phaser.Scene, talk: (vendorId: VendorId) => void) {
  const { left, right, top, bottom } = COLONY_PLAZA;
  const width = (right - left) * tile, height = (bottom - top) * tile;
  const stone = scene.textures.get('stone');
  const paving = scene.textures.createCanvas('plaza-paving', 32, 32)!;
  paving.getContext().drawImage(stone.getSourceImage() as HTMLImageElement, 32, 160, 32, 32, 0, 0, 32, 32);
  paving.refresh();
  scene.add.rectangle(left * tile - 3, top * tile - 3, width + 6, height + 6, 0x6a654c).setOrigin(0);
  scene.add.tileSprite(left * tile, top * tile, width, height, 'plaza-paving').setOrigin(0).setTint(0xb7b193);

  stone.add('wall', 0, 32, 64, 32, 64);
  for (const wall of COLONY_WALLS) {
    const foot = wall.bottom * tile;
    for (let x = wall.left; x < wall.right; x++) {
      scene.add.image(x * tile, foot, 'stone', 'wall').setOrigin(0, 1).setDisplaySize(tile, tile * 1.6).setDepth(foot);
    }
  }

  registerHeart(scene);
  placeBuilding(scene, HEART_FOOTPRINT, 'heart-building');
  const heartY = HEART_FOOTPRINT.bottom * tile;
  scene.add.text(RULES.heartX * tile, heartY + 9, 'HEART OF THE CITY', {
    fontFamily: 'Georgia', fontSize: '13px', color: '#fff1c8', stroke: '#182921', strokeThickness: 4,
  }).setOrigin(.5, 0).setDepth(heartY + .5);

  for (const service of COLONY_SERVICES) {
    if (service.id !== 'walls') {
      const [atlas, x, y, width, height] = facades[service.id];
      scene.textures.get(atlas).add(service.id, 0, x, y, width, height);
      placeBuilding(scene, service.footprint, atlas, service.id);
    }
    const x = service.position.x * tile, y = service.position.y * tile;
    scene.add.ellipse(x, y - 3, 28, 13, 0x1d2b24, .38).setStrokeStyle(1, 0xd8bd79, .85).setDepth(y);
    const vendor = scene.add.sprite(x, y, `vendor-${service.id}`, characterFrame(0))
      .setOrigin(.5, 1).setDepth(y + 1).setInteractive({ useHandCursor: true });
    const label = scene.add.text(x, y + 6, service.name, {
      fontFamily: 'system-ui', fontSize: '12px', color: '#fae4a9', backgroundColor: '#25362a',
      padding: { x: 6, y: 3 },
    }).setOrigin(.5, 0).setDepth(y + 2).setInteractive({ useHandCursor: true });
    for (const target of [vendor, label]) {
      target.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (_pointer: unknown, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
        event.stopPropagation();
        talk(service.id);
      });
    }
  }
}
