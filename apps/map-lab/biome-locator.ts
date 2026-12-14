import { createBiomeWorld, type BiomeId } from '../../packages/protocol/src/biome-world.ts';
import { createOrganicRiverWorld } from '../../packages/protocol/src/organic-rivers.ts';
import { CHUNK_SIZE, MAX_CHUNKS, TILE, worldTileKey, type Terrain, type TerrainTile } from '@kanamah/protocol';

const searchRadius = 64;
const sampleOffsets = [4, 12, 20];
const limit = Math.floor(Number.MAX_SAFE_INTEGER / CHUNK_SIZE) - MAX_CHUNKS - 20;

export function findBiomeWindow(map: Terrain, target: BiomeId, reserveColony: boolean, edits: ReadonlyMap<string, TerrainTile>) {
  const river = createOrganicRiverWorld(map.seed, reserveColony);
  const biome = createBiomeWorld(map.seed, reserveColony);
  const halfWidth = Math.floor(map.columns / 2), halfHeight = Math.floor(map.rows / 2);
  const centerX = map.originColumn + halfWidth, centerY = map.originRow + halfHeight;
  const hasEdits = edits.size > 0;
  let fallback: {x: number; y: number} | undefined;
  let best = 0;

  function examine(dx: number, dy: number) {
    const x = map.originColumn + dx, y = map.originRow + dy;
    if (Math.abs(x) > limit || Math.abs(y) > limit) return;
    let matches = 0;
    let centerMatches = false;
    for (const offsetY of sampleOffsets) for (const offsetX of sampleOffsets) {
      const wx = (centerX + dx) * CHUNK_SIZE + offsetX, wy = (centerY + dy) * CHUNK_SIZE + offsetY;
      const cell = river(wx, wy);
      const edit = hasEdits ? edits.get(worldTileKey(wx, wy)) : undefined;
      const inColony = reserveColony && wx >= -CHUNK_SIZE && wx < CHUNK_SIZE && wy >= -CHUNK_SIZE && wy < CHUNK_SIZE;
      const water = !inColony && (edit === undefined ? cell.water : edit === TILE.water);
      if (!water && cell.regionWest !== undefined && cell.regionBand !== undefined
        && biome(cell.regionWest, cell.regionBand).biomeId === target) {
        matches++;
        if (offsetX === CHUNK_SIZE / 2 && offsetY === CHUNK_SIZE / 2) centerMatches = true;
      }
    }
    if (centerMatches && matches >= 5) return {x, y};
    if (matches > best) {
      best = matches;
      fallback = {x, y};
    }
  }

  const current = examine(0, 0);
  if (current) return current;
  // Chebyshev rings visit each surrounding chunk once, starting with the closest ring.
  for (let distance = 1; distance <= searchRadius; distance++) {
    let nearest: {x: number; y: number} | undefined;
    let shortest = Infinity;
    function consider(dx: number, dy: number) {
      const squared = dx * dx + dy * dy;
      if (squared >= shortest) return;
      const origin = examine(dx, dy);
      if (origin) { nearest = origin; shortest = squared; }
    }
    for (let offset = -distance; offset <= distance; offset++) {
      consider(offset, -distance);
      consider(offset, distance);
      if (Math.abs(offset) === distance) continue;
      consider(-distance, offset);
      consider(distance, offset);
    }
    if (nearest) return nearest;
  }
  return fallback;
}
