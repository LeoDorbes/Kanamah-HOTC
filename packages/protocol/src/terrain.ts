import type { Footprint, Point } from './colony.ts';
import { RULES } from './settings.ts';
import { createBiomeWorld, type BiomeGroup } from './biome-world.ts';
import { BRIDGE, RIVER_FEATURE, createRiverWorld } from './river-world.ts';
import { createOrganicRiverWorld } from './organic-rivers.ts';
export { BRIDGE, RIVER_FEATURE } from './river-world.ts';
export { BIOME_NAMES, type BiomeGroup, type BiomeId } from './biome-world.ts';

export const CHUNK_SIZE = 24;
export const MAX_CHUNKS = 12;
export const GAME_TERRAIN_SEED = 'lisiere-de-kanamah';
export const TILE = { grass: 0, water: 1 } as const;
export type TerrainTile = typeof TILE[keyof typeof TILE];
export type RiverProfile = 'classic' | 'organic';

export interface Terrain {
  columns: number;
  rows: number;
  width: number;
  height: number;
  seed: string;
  riverProfile: RiverProfile;
  originColumn: number;
  originRow: number;
  colony: Footprint | null;
  tiles: Uint8Array;
  blocked: Uint8Array;
  bridges: Uint8Array;
  regions: Uint32Array;
  biomeGroupAt: Uint16Array;
  biomeGroups: BiomeGroup[];
  riverFeatures: Uint8Array;
  halo: Uint8Array;
  bridgeHalo: Uint8Array;
}

export function* terrainChunks(map: Terrain) {
  for (let row = 0; row < map.rows; row++) {
    for (let column = 0; column < map.columns; column++) {
      const left = column * CHUNK_SIZE, top = row * CHUNK_SIZE;
      yield {column: map.originColumn + column, row: map.originRow + row, left, top, right: left + CHUNK_SIZE, bottom: top + CHUNK_SIZE};
    }
  }
}

// Bits go clockwise around the tile, starting north.
const neighbours = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const;
export function waterMask(map: Pick<Terrain, 'width' | 'height' | 'tiles' | 'halo'>, x: number, y: number) {
  let mask = 0;
  for (const [bit, [dx, dy]] of neighbours.entries()) {
    const col = x + dx, row = y + dy;
    const tile = col >= 0 && col < map.width && row >= 0 && row < map.height
      ? map.tiles[row * map.width + col]
      : map.halo[(row + 1) * (map.width + 2) + col + 1];
    if (tile === TILE.water) mask |= 1 << bit;
  }
  return mask;
}

const quadrants = [[0, 0, 6, 0, 7], [1, 0, 2, 0, 1], [0, 1, 6, 4, 5], [1, 1, 2, 4, 3]] as const;
export function groundQuarters(mask: number) {
  return quadrants.map(([x, y, horizontal, vertical, diagonal]) => {
    // The top-left tile holds the compact, isolated pond. The top-right holds inside corners.
    if ((mask & 0b01010101) === 0) return {x, y};
    const side = Boolean(mask & (1 << horizontal)), along = Boolean(mask & (1 << vertical));
    if (side && along && !(mask & (1 << diagonal))) return {x: 4 + x, y};
    return {x: side ? 2 + x : 5 * x, y: along ? 4 + y : 2 + 5 * y};
  });
}

function inBounds(map: Terrain, x: number, y: number) {
  return x >= 0 && x < map.width && y >= 0 && y < map.height;
}

function inside(area: Footprint, x: number, y: number) {
  return x >= area.left && x < area.right && y >= area.top && y < area.bottom;
}

export function worldTileKey(x: number, y: number) { return `${x},${y}`; }

export function generateWorldWindow(originColumn: number, originRow: number, columns: number, rows: number,
  seed: string, options: {reserveColony?: boolean; blank?: boolean; edits?: ReadonlyMap<string, TerrainTile>; riverProfile?: RiverProfile} = {}): Terrain {
  if ([columns, rows].some(size => !Number.isInteger(size) || size < 1 || size > MAX_CHUNKS)) {
    throw new RangeError(`Les dimensions doivent être comprises entre 1 et ${MAX_CHUNKS} chunks.`);
  }
  const maxOrigin = Math.floor(Number.MAX_SAFE_INTEGER / CHUNK_SIZE) - MAX_CHUNKS - 20;
  if ([originColumn, originRow].some(value => !Number.isSafeInteger(value) || Math.abs(value) > maxOrigin)) {
    throw new RangeError('Les coordonnées de départ doivent être des entiers dans la plage du monde.');
  }
  const {reserveColony = true, blank = false, edits, riverProfile = 'classic'} = options;
  const width = columns * CHUNK_SIZE, height = rows * CHUNK_SIZE;
  const worldX = originColumn * CHUNK_SIZE, worldY = originRow * CHUNK_SIZE;
  const left = -CHUNK_SIZE - worldX, top = -CHUNK_SIZE - worldY;
  const colony = reserveColony && left < width && top < height && left + 2 * CHUNK_SIZE > 0 && top + 2 * CHUNK_SIZE > 0
    ? {left, top, right: left + 2 * CHUNK_SIZE, bottom: top + 2 * CHUNK_SIZE}
    : null;
  const size = width * height;
  const map: Terrain = {columns, rows, width, height, seed, riverProfile, originColumn, originRow, colony,
    tiles: new Uint8Array(size), blocked: new Uint8Array(size), bridges: new Uint8Array(size),
    regions: new Uint32Array(size), biomeGroupAt: new Uint16Array(size), biomeGroups: [],
    riverFeatures: new Uint8Array(size), halo: new Uint8Array((width + 2) * (height + 2)),
    bridgeHalo: new Uint8Array((width + 2) * (height + 2))};
  const sample = (riverProfile === 'organic' ? createOrganicRiverWorld : createRiverWorld)(seed, reserveColony);
  const biomeAt = !blank && riverProfile === 'organic' ? createBiomeWorld(seed, reserveColony) : undefined;
  const groupIndices = new Map<BiomeGroup, number>();
  const hasEdits = Boolean(edits?.size);
  for (let y = -1; y <= height; y++) {
    for (let x = -1; x <= width; x++) {
      const wx = worldX + x, wy = worldY + y;
      const edit = hasEdits ? edits?.get(worldTileKey(wx, wy)) : undefined;
      const cell = blank ? null : sample(wx, wy);
      const isColony = reserveColony && wx >= -CHUNK_SIZE && wx < CHUNK_SIZE && wy >= -CHUNK_SIZE && wy < CHUNK_SIZE;
      const tile = isColony ? TILE.grass : edit ?? (cell?.water ? TILE.water : TILE.grass);
      const bridge = tile === TILE.water && edit === undefined ? cell?.bridge ?? BRIDGE.none : BRIDGE.none;
      const haloIndex = (y + 1) * (width + 2) + x + 1;
      map.halo[haloIndex] = tile;
      map.bridgeHalo[haloIndex] = bridge;
      if (!inBounds(map, x, y)) continue;
      const index = y * width + x;
      map.tiles[index] = tile;
      map.bridges[index] = bridge;
      map.blocked[index] = Number(tile === TILE.water && bridge === BRIDGE.none);
      map.regions[index] = cell?.region ?? 0;
      if (biomeAt && cell?.regionWest !== undefined && cell.regionBand !== undefined) {
        const group = biomeAt(cell.regionWest, cell.regionBand);
        let groupIndex = groupIndices.get(group);
        if (groupIndex === undefined) {
          groupIndex = map.biomeGroups.push(group);
          groupIndices.set(group, groupIndex);
        }
        map.biomeGroupAt[index] = groupIndex;
      }
      if (!isColony && edit === undefined) map.riverFeatures[index] = cell?.feature ?? 0;
    }
  }
  return map;
}

export function blockedWithClosedPassages(map: Terrain) {
  return map.blocked.map((blocked, index) => Number(Boolean(blocked || map.bridges[index]
    || (map.riverFeatures[index] & RIVER_FEATURE.passage))));
}

export function createMeadow(columns: number, rows: number, seed: string, reserveColony = true): Terrain {
  return generateWorldWindow(-Math.floor(columns / 2), -Math.floor(rows / 2), columns, rows, seed, {reserveColony, blank: true});
}

function setTile(map: Terrain, x: number, y: number, value: TerrainTile) {
  if (!inBounds(map, x, y) || (value === TILE.water && map.colony && inside(map.colony, x, y))) return false;
  const index = y * map.width + x;
  if (map.tiles[index] === value) return false;
  map.tiles[index] = value;
  map.bridges[index] = BRIDGE.none;
  map.riverFeatures[index] = 0;
  map.blocked[index] = Number(value === TILE.water);
  return true;
}

export function paintTerrainStroke(map: Terrain, from: Point, to: Point, tile: TerrainTile,
  edits?: Map<string, TerrainTile>) {
  if (![from.x, from.y, to.x, to.y].every(Number.isFinite)) return false;
  const coordinate = (value: number, limit: number) => Math.max(0, Math.min(Math.floor(value), limit - 1));
  let x = coordinate(from.x, map.width), y = coordinate(from.y, map.height);
  const endX = coordinate(to.x, map.width), endY = coordinate(to.y, map.height);
  const dx = Math.abs(endX - x), dy = Math.abs(endY - y);
  const stepX = Math.sign(endX - x), stepY = Math.sign(endY - y);
  let error = dx - dy, changed = false;
  const paint = (x: number, y: number) => {
    if (!setTile(map, x, y, tile)) return;
    edits?.set(worldTileKey(map.originColumn * CHUNK_SIZE + x, map.originRow * CHUNK_SIZE + y), tile);
    changed = true;
  };
  while (true) {
    paint(x, y);
    if (x === endX && y === endY) return changed;
    const next = error * 2;
    if (next > -dy) {
      error -= dy;
      x += stepX;
      if (next < dx) paint(x, y);
    }
    if (next < dx) { error += dx; y += stepY; }
  }
}

export function generateTerrain(columns: number, rows: number, seed: string, reserveColony = true): Terrain {
  return generateWorldWindow(-Math.floor(columns / 2), -Math.floor(rows / 2), columns, rows, seed, {reserveColony});
}

export const gameTerrain = generateTerrain(RULES.width / CHUNK_SIZE, RULES.height / CHUNK_SIZE, GAME_TERRAIN_SEED);
