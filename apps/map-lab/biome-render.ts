import {animationForSheet, decorPosition, type BiomeComposition, type Terrain, type TerrainCatalog} from '@kanamah/protocol';
import {createTerrainPainter, TILE_PIXELS as tile} from '../web/src/terrain-render.ts';
import {createBiomeArt} from '../web/src/biome-art.ts';
import {catalogImages} from './catalog-sources.ts';

type Destination = {x: number; y: number; width: number; height: number};

export function createBiomePainter(composition: BiomeComposition, catalog: TerrainCatalog) {
  const art = createBiomeArt(composition.elements, catalogImages, key => animationForSheet(key, catalog));
  function water(painter: ReturnType<typeof createTerrainPainter>, ctx: CanvasRenderingContext2D, id: number,
    map: Terrain, x: number, y: number, destination: Destination, fallbackFrame: number, elapsed: number) {
    painter.drawWaterCell(ctx, map, x, y, destination.x, destination.y, fallbackFrame, art.waterStyle(id, elapsed), destination);
  }

  function decor(ctx: CanvasRenderingContext2D, originX: number, originY: number, left: number, top: number, right: number, bottom: number) {
    for (const item of composition.decor) {
      const {definition} = composition.elements[item.element - 1];
      const origin = decorPosition(definition, item);
      const x = origin.x - originX, y = origin.y - originY;
      if (x + definition.rect.width <= left || y + definition.rect.height <= top || x >= right || y >= bottom) continue;
      const sprite = art.sprite(item.element);
      if (sprite) ctx.drawImage(sprite, x * tile, y * tile);
    }
  }
  return {ground: art.ground, water, decor};
}
