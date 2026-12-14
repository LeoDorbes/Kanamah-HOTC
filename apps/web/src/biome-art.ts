import { groundQuarters, tileAnimationFrame, type ComposedElement, type TileAnimation } from '@kanamah/protocol';
import { TILE_PIXELS as tile } from './terrain-render.ts';

type Destination = {x: number; y: number; width: number; height: number};
const mod = (value: number, count: number) => ((value % count) + count) % count;

export function createBiomeArt(elements: ComposedElement[], images: ReadonlyMap<string, HTMLImageElement>,
  animation: (sheet: string) => TileAnimation | undefined) {
  const sprites = new Map<number, HTMLCanvasElement>();
  const quarters = new Map<string, HTMLCanvasElement>();
  function frame(entry: ComposedElement, elapsed: number) {
    const sequence = animation(entry.sheet);
    return sequence ? tileAnimationFrame(sequence, elapsed) * sequence.columnStride : 0;
  }

  function ground(ctx: CanvasRenderingContext2D, id: number, {x, y, width, height}: Destination,
    wx: number, wy: number, mask: number, elapsed: number) {
    const entry = elements[id - 1];
    const image = entry && images.get(entry.sheet);
    if (!entry || !image) return false;
    const {rect, omit, layout} = entry.definition, offset = frame(entry, elapsed);
    if (layout === 'autotile') {
      const key = `${id}/${mask}/${offset}`;
      let bitmap = quarters.get(key);
      if (!bitmap) {
        bitmap = document.createElement('canvas');
        bitmap.width = bitmap.height = tile;
        const paint = bitmap.getContext('2d')!, half = tile / 2;
        paint.imageSmoothingEnabled = false;
        for (const [i, piece] of groundQuarters(mask).entries()) {
          paint.drawImage(image, (rect.x + offset) * tile + piece.x * half, rect.y * tile + piece.y * half, half, half,
            i % 2 * half, Math.floor(i / 2) * half, half, half);
        }
        quarters.set(key, bitmap);
      }
      ctx.drawImage(bitmap, x, y, width, height);
    } else {
      let index = mod(wy, rect.height) * rect.width + mod(wx, rect.width);
      while (omit?.includes(index)) index = (index + 1) % (rect.width * rect.height);
      ctx.drawImage(image, (rect.x + offset + index % rect.width) * tile, (rect.y + Math.floor(index / rect.width)) * tile,
        tile, tile, x, y, width, height);
    }
    return true;
  }

  function waterStyle(id: number, elapsed: number) {
    const entry = elements[id - 1];
    const image = entry && images.get(entry.sheet);
    return entry && image ? {key: String(id), image, x: entry.definition.rect.x + frame(entry, elapsed), y: entry.definition.rect.y} : undefined;
  }

  function sprite(id: number) {
    const cached = sprites.get(id);
    if (cached) return cached;
    const {definition: {rect, omit}, sheet} = elements[id - 1];
    const image = images.get(sheet);
    if (!image) return;
    const canvas = document.createElement('canvas');
    canvas.width = rect.width * tile;
    canvas.height = rect.height * tile;
    const paint = canvas.getContext('2d')!;
    paint.drawImage(image, rect.x * tile, rect.y * tile, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    for (const index of omit ?? []) paint.clearRect(index % rect.width * tile, Math.floor(index / rect.width) * tile, tile, tile);
    sprites.set(id, canvas);
    return canvas;
  }
  return {ground, waterStyle, sprite};
}
