import Phaser from 'phaser';
import {CHUNK_SIZE, HEART_POSITION, TILE, chunkAt, chunkKey, decorPosition, tileAnimationFrame,
  type StreamChunk, type StreamManifest} from '@kanamah/protocol';
import {assetsReady, notify} from './network.ts';
import {streamedTerrain} from './streamed-terrain.ts';
import {createBiomeArt} from './biome-art.ts';
import {createTerrainPainter, TILE_PIXELS as tile} from './terrain-render.ts';

const chunkPixels = CHUNK_SIZE * tile;
const groundDepth = -1e12;
const mapOffsetX = Math.floor(HEART_POSITION.x);
const mapOffsetY = Math.floor(HEART_POSITION.y);
const atlas = (id: number) => `stream-decor-${id}`;

type Drawable = {image: Phaser.GameObjects.Image; x: number; y: number};
type Rendered = {
  objects: Drawable[];
  textures: string[];
  animate?(elapsed: number): void;
};

function loadImage(file: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Planche de terrain introuvable : ${file}.`));
    image.src = `/graphics/Tilesets/${encodeURIComponent(file)}`;
  });
}

export function drawTerrain(scene: Phaser.Scene) {
  let manifest: StreamManifest | null = null;
  let art: ReturnType<typeof createBiomeArt> | undefined;
  let painter: ReturnType<typeof createTerrainPainter> | undefined;
  let images: Map<string, HTMLImageElement> | undefined;
  let lastFrame = '', ready = false, disposed = false;
  const start = performance.now();
  const rendered = new Map<string, Rendered>();
  const sprites = new Set<string>();
  const origin = {x: 0, y: 0};

  function remove(key: string) {
    const chunk = rendered.get(key);
    if (!chunk) return;
    for (const {image} of chunk.objects) image.destroy();
    for (const texture of chunk.textures) scene.textures.remove(texture);
    rendered.delete(key);
  }

  function clear() {
    for (const key of rendered.keys()) remove(key);
    for (const key of sprites) scene.textures.remove(key);
    sprites.clear();
    art = painter = images = undefined;
    ready = false;
  }

  function load(current: StreamManifest) {
    void Promise.all(Object.entries(current.sheets).map(async ([key, source]) => [key, await loadImage(source.file)] as const))
      .then(entries => {
        if (disposed || manifest !== current) return;
        images = new Map(entries);
        painter = createTerrainPainter({meadow: images.get('meadow')!, water: images.get('water')!});
        art = createBiomeArt(current.elements, images, key => current.sheets[key]?.animation);
      })
      .catch(error => { if (!disposed && manifest === current) notify(error.message); });
  }

  function addChunk(key: string, chunk: StreamChunk, elapsed: number, current: StreamManifest,
    tileset: ReturnType<typeof createBiomeArt>, groundPainter: ReturnType<typeof createTerrainPainter>) {
    const left = chunk.column * CHUNK_SIZE, top = chunk.row * CHUNK_SIZE;
    const groundKey = `stream-ground-${key}`;
    const ground = scene.textures.createCanvas(groundKey, chunkPixels, chunkPixels)!;
    const raster = {width: CHUNK_SIZE, height: CHUNK_SIZE, tiles: Uint8Array.from(chunk.tiles),
      bridges: Uint8Array.from(chunk.bridges), halo: Uint8Array.from(chunk.halo), bridgeHalo: Uint8Array.from(chunk.bridgeHalo)};
    const ctx = ground.getContext();
    ctx.imageSmoothingEnabled = false;
    const textures = [groundKey];
    const objects: Drawable[] = [];

    function place(texture: string, x: number, y: number, depth: number) {
      const image = scene.add.image(x - origin.x, y - origin.y, texture).setOrigin(0).setDepth(depth);
      objects.push({image, x, y});
    }

    const waterCells: number[] = [], animatedGround: number[] = [];
    function paintGround(index: number, elapsed: number) {
      const col = index % CHUNK_SIZE, row = Math.floor(index / CHUNK_SIZE);
      const destination = {x: col * tile, y: row * tile, width: tile, height: tile};
      const wx = left + col - mapOffsetX, wy = top + row - mapOffsetY;
      if (!tileset.ground(ctx, chunk.ground[index], destination, wx, wy, 255, elapsed)) {
        groundPainter.drawCell(ctx, raster, col, row, destination.x, destination.y, null);
      }
      if (chunk.patches[index]) tileset.ground(ctx, chunk.patches[index], destination, wx, wy, chunk.patchMasks[index], elapsed);
    }
    for (let index = 0; index < chunk.tiles.length; index++) {
      if (chunk.tiles[index] === TILE.water) { waterCells.push(index); continue; }
      paintGround(index, elapsed);
      if ([chunk.ground[index], chunk.patches[index]].some(id => current.sheets[current.elements[id - 1]?.sheet]?.animation)) {
        animatedGround.push(index);
      }
    }
    ground.refresh();
    place(groundKey, left * tile, top * tile, groundDepth);

    let animateWater: Rendered['animate'];
    if (waterCells.length) {
      const waterKey = `stream-water-${key}`;
      const water = scene.textures.createCanvas(waterKey, chunkPixels, chunkPixels)!;
      const paint = water.getContext();
      paint.imageSmoothingEnabled = false;
      textures.push(waterKey);
      place(waterKey, left * tile, top * tile, groundDepth + 1);
      animateWater = elapsed => {
        const sequence = current.sheets.water?.animation;
        const frame = sequence ? tileAnimationFrame(sequence, elapsed) : 0;
        const fallback = {key: 'fallback', image: images!.get('water')!, x: frame * (sequence?.columnStride ?? 3), y: 0};
        paint.clearRect(0, 0, chunkPixels, chunkPixels);
        for (const index of waterCells) {
          const col = index % CHUNK_SIZE, row = Math.floor(index / CHUNK_SIZE);
          groundPainter.drawWaterCell(paint, raster, col, row, col * tile, row * tile, frame,
            tileset.waterStyle(chunk.water[index], elapsed) ?? fallback);
        }
        water.refresh();
      };
      animateWater(elapsed);
    }
    for (const item of chunk.decor) {
      const definition = current.elements[item.element - 1].definition;
      const texture = atlas(item.element);
      if (!sprites.has(texture)) {
        const sprite = tileset.sprite(item.element);
        if (!sprite) continue;
        scene.textures.addCanvas(texture, sprite);
        sprites.add(texture);
      }
      const position = decorPosition(definition, item);
      const depth = definition.collision || definition.foliage ? item.y * tile : groundDepth + 2;
      place(texture, position.x * tile, position.y * tile, depth);
    }
    const animate = waterCells.length || animatedGround.length ? (elapsed: number) => {
      animateWater?.(elapsed);
      if (animatedGround.length) {
        for (const index of animatedGround) {
          ctx.clearRect(index % CHUNK_SIZE * tile, Math.floor(index / CHUNK_SIZE) * tile, tile, tile);
          paintGround(index, elapsed);
        }
        ground.refresh();
      }
    } : undefined;
    rendered.set(key, {objects, textures, animate});
  }

  function update() {
    if (manifest !== streamedTerrain.manifest) {
      clear();
      manifest = streamedTerrain.manifest;
      if (manifest) load(manifest);
    }
    if (!manifest || !art || !painter) return;
    const elapsed = performance.now() - start;
    const view = scene.cameras.main.worldView;
    const intersectingView = (chunk: StreamChunk) => {
      const x = chunk.column * chunkPixels - origin.x, y = chunk.row * chunkPixels - origin.y;
      return x + chunkPixels > view.left - chunkPixels / 2 && x < view.right + chunkPixels / 2
        && y + chunkPixels > view.top - chunkPixels / 2 && y < view.bottom + chunkPixels / 2;
    };
    for (const key of rendered.keys()) {
      const chunk = streamedTerrain.chunks.get(key);
      if (!chunk || !intersectingView(chunk)) remove(key);
    }
    let draws = 0;
    for (const [key, chunk] of streamedTerrain.chunks) {
      if (!rendered.has(key) && intersectingView(chunk)) { addChunk(key, chunk, elapsed, manifest, art, painter); draws++; }
      if (draws >= 3) break;
    }
    const frame = Object.values(manifest.sheets).map(sheet => sheet.animation ? tileAnimationFrame(sheet.animation, elapsed) : 0).join('/');
    if (frame !== lastFrame) {
      lastFrame = frame;
      for (const chunk of rendered.values()) chunk.animate?.(elapsed);
    }
    const center = chunkAt(HEART_POSITION.x, HEART_POSITION.y);
    if (!ready && [center, {column: center.column - 1, row: center.row}, {column: center.column, row: center.row - 1},
      {column: center.column - 1, row: center.row - 1}].every(coordinates => streamedTerrain.chunks.has(chunkKey(coordinates)))) {
      ready = true;
      assetsReady();
    }
  }

  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { disposed = true; clear(); });
  return {update, rebase(x: number, y: number) {
    Object.assign(origin, {x, y});
    for (const chunk of rendered.values()) for (const object of chunk.objects) object.image.setPosition(object.x - x, object.y - y);
  }};
}
