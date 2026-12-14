import { BRIDGE, MAP, TILE, groundQuarters,
  waterAnimation, waterMask, type Terrain } from '@kanamah/protocol';

export const TILE_PIXELS = MAP.tile;
type GroundImages = {meadow: CanvasImageSource; water: CanvasImageSource};
type Context = CanvasRenderingContext2D;
type WaterStyle = {key: string; image: CanvasImageSource; x: number; y: number};
type DrawSize = {width: number; height: number};
type Raster = Pick<Terrain, 'width' | 'height' | 'tiles' | 'halo' | 'bridges' | 'bridgeHalo'>;

export function createTerrainPainter(images: GroundImages) {
  const waterBitmaps = new Map<string, HTMLCanvasElement>();
  const decks = new Map<number, HTMLCanvasElement>();
  const grass = document.createElement('canvas');
  grass.width = grass.height = TILE_PIXELS;
  grass.getContext('2d')!.drawImage(images.meadow, 0, 0, TILE_PIXELS, TILE_PIXELS, 0, 0, TILE_PIXELS, TILE_PIXELS);

  function drawWaterCell(ctx: Context, map: Raster, x: number, y: number, left: number, top: number, frame: number,
    style?: WaterStyle, size?: DrawSize) {
    const mask = waterMask(map, x, y);
    const blockColumn = style?.x ?? frame * waterAnimation().columnStride;
    const key = `${style?.key ?? ''}/${blockColumn}/${style?.y ?? 0}/${mask}`;
    let bitmap = waterBitmaps.get(key);
    if (!bitmap) {
      bitmap = document.createElement('canvas');
      bitmap.width = bitmap.height = TILE_PIXELS;
      const context = bitmap.getContext('2d')!;
      context.imageSmoothingEnabled = false;
      const half = TILE_PIXELS / 2;
      for (const [index, piece] of groundQuarters(mask).entries()) {
        context.drawImage(style?.image ?? images.water, blockColumn * TILE_PIXELS + piece.x * half,
          (style?.y ?? 0) * TILE_PIXELS + piece.y * half, half, half,
          (index % 2) * half, Math.floor(index / 2) * half, half, half);
      }
      waterBitmaps.set(key, bitmap);
    }
    const width = size?.width ?? TILE_PIXELS, height = size?.height ?? TILE_PIXELS;
    ctx.drawImage(bitmap, left, top, width, height);
    const bridge = map.bridges[y * map.width + x];
    if (bridge !== BRIDGE.none) ctx.drawImage(deck(map, x, y, bridge), left, top, width, height);
  }

  function deck(map: Raster, x: number, y: number, bridge: number) {
    const alongX = bridge === BRIDGE.eastWest;
    const adjacent = (dx: number, dy: number) => x + dx >= 0 && x + dx < map.width && y + dy >= 0 && y + dy < map.height
      ? map.bridges[(y + dy) * map.width + x + dx] : map.bridgeHalo[(y + dy + 1) * (map.width + 2) + x + dx + 1];
    const firstRail = (alongX ? adjacent(0, -1) : adjacent(1, 0)) !== bridge;
    const secondRail = (alongX ? adjacent(0, 1) : adjacent(-1, 0)) !== bridge;
    const key = bridge | Number(firstRail) << 2 | Number(secondRail) << 3;
    const cached = decks.get(key);
    if (cached) return cached;

    const bitmap = document.createElement('canvas');
    bitmap.width = bitmap.height = TILE_PIXELS;
    const ctx = bitmap.getContext('2d')!;
    if (!alongX) { ctx.translate(TILE_PIXELS, 0); ctx.rotate(Math.PI / 2); }
    const tones = ['#aa8154', '#b48d61', '#99734b', '#a37c55'];
    for (let x = 0; x < TILE_PIXELS; x += 8) {
      ctx.fillStyle = '#533c2a';
      ctx.fillRect(x, 0, 8, TILE_PIXELS);
      ctx.fillStyle = tones[x / 8];
      ctx.fillRect(x, 0, 7, TILE_PIXELS);
      ctx.fillStyle = '#c9a477';
      ctx.fillRect(x + 1, (x * 3) % 17, 1, 14);
    }
    for (const [needed, y] of [[firstRail, 0], [secondRail, TILE_PIXELS - 4]] as const) {
      if (!needed) continue;
      ctx.fillStyle = '#674b37';
      ctx.fillRect(0, y, TILE_PIXELS, 4);
      ctx.fillStyle = '#ca9b64';
      ctx.fillRect(0, y, TILE_PIXELS, 2);
      ctx.fillRect(4, y, 4, 4);
    }
    decks.set(key, bitmap);
    return bitmap;
  }

  function drawCell(ctx: Context, map: Raster, x: number, y: number, left: number, top: number, frame: number | null = 0, size?: DrawSize) {
    if (map.tiles[y * map.width + x] === TILE.water) {
      if (frame !== null) drawWaterCell(ctx, map, x, y, left, top, frame, undefined, size);
    } else {
      ctx.drawImage(grass, left, top, size?.width ?? TILE_PIXELS, size?.height ?? TILE_PIXELS);
    }
  }

  return {drawCell, drawWaterCell};
}
