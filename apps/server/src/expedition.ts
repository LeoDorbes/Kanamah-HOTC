import { randomBytes } from 'node:crypto';
import {
  BRIDGE, CHUNK_SIZE, DISCOVERY_RADIUS, HEART_POSITION, TILE, animationForSheet, cellInChunk, chunkAt, chunkKey,
  colonyObstacles, composeBiomeTerrain, createWorldNavigation, generateWorldWindow, terrainCatalogSheet,
  type BiomeComposition, type ChunkCoordinates, type DiscoveredChunk, type Point, type StreamChunk,
  type StreamManifest, type Terrain, type TerrainRelease,
} from '@kanamah/protocol';
import { createOrganicRegionGraph, ORGANIC_REACH, organicRegionKey } from '../../../packages/protocol/src/organic-regions.ts';
import { createOrganicRiverWorld } from '../../../packages/protocol/src/organic-rivers.ts';
import { createRiverRandom } from '../../../packages/protocol/src/river-world.ts';

const blockSize = 8;
const blockLimit = 24;
const offsetX = Math.floor(HEART_POSITION.x);
const offsetY = Math.floor(HEART_POSITION.y);
const approach = {x: HEART_POSITION.x, y: HEART_POSITION.y + 2};
const biomeColors = {plaine: 1, foret: 2, desert: 3, neige: 4} as const;
const mod = (value: number, size: number) => value - Math.floor(value / size) * size;
type Block = {terrain: Terrain; composition: BiomeComposition; originX: number; originY: number};
export type SpawnPoint = {point: Point; path: Point[]; direction: string; region: string};

export class Expedition {
  private readonly blocks = new Map<string, Block>();
  private readonly chunks = new Map<string, StreamChunk>();
  private readonly spawnRoutes = new Map<string, Point[]>();
  readonly navigation = createWorldNavigation((x, y) => this.blocked(x, y), colonyObstacles);
  readonly manifest: StreamManifest;
  readonly spawns: SpawnPoint[];

  constructor(private readonly release: TerrainRelease, private readonly seed: string, spawns?: SpawnPoint[]) {
    const {elements} = this.blockAt(offsetX, offsetY).composition;
    const sheets = Object.fromEntries([...new Set(['meadow', 'water', ...elements.map(item => item.sheet)])].map(key => {
      const source = terrainCatalogSheet(key, release.catalog)!;
      return [key, {file: source.file, animation: animationForSheet(key, release.catalog)}];
    }));
    this.manifest = {release: release.id, generator: release.generator, sheets, elements};
    this.spawns = spawns ?? this.placeSpawns(seed);
    for (const {point, path} of this.spawns) this.spawnRoutes.set(`${point.x},${point.y}`, path);
  }

  private blockAt(x: number, y: number) {
    const span = blockSize * CHUNK_SIZE;
    const originX = x - mod(x - offsetX + span / 2, span);
    const originY = y - mod(y - offsetY + span / 2, span);
    const key = `${originX},${originY}`;
    const previous = this.blocks.get(key);
    if (previous) {
      this.blocks.delete(key);
      this.blocks.set(key, previous);
      return previous;
    }
    const terrain = generateWorldWindow((originX - offsetX) / CHUNK_SIZE, (originY - offsetY) / CHUNK_SIZE, blockSize, blockSize,
      this.seed, {riverProfile: 'organic'});
    const block = {terrain, composition: composeBiomeTerrain(terrain, this.release.catalog), originX, originY};
    this.blocks.set(key, block);
    if (this.blocks.size > blockLimit) this.blocks.delete(this.blocks.keys().next().value!);
    return block;
  }

  blocked(x: number, y: number) {
    const {composition, terrain, originX, originY} = this.blockAt(x, y);
    return !!composition.blocked[(y - originY) * terrain.width + x - originX];
  }

  color(x: number, y: number) {
    const {terrain, originX, originY} = this.blockAt(x, y);
    const index = (y - originY) * terrain.width + x - originX;
    if (terrain.bridges[index] !== BRIDGE.none) return 6;
    if (terrain.tiles[index] === TILE.water) return 5;
    const biome = terrain.biomeGroups[terrain.biomeGroupAt[index] - 1]?.biomeId ?? 'plaine';
    return biomeColors[biome];
  }

  chunk(coordinates: ChunkCoordinates): StreamChunk {
    const key = chunkKey(coordinates);
    const cached = this.chunks.get(key);
    if (cached) {
      this.chunks.delete(key);
      this.chunks.set(key, cached);
      return cached;
    }
    const left = coordinates.column * CHUNK_SIZE, top = coordinates.row * CHUNK_SIZE;
    const {terrain, composition, originX, originY} = this.blockAt(left, top);
    const x = left - originX, y = top - originY;
    function slice(data: Uint8Array | Uint16Array, halo = 0) {
      const stride = terrain.width + halo * 2, side = CHUNK_SIZE + halo * 2;
      const result: number[] = [];
      for (let row = y; row < y + side; row++) result.push(...data.subarray(row * stride + x, row * stride + x + side));
      return result;
    }
    const decor = composition.decor.flatMap(item => {
      const wx = item.x + offsetX, wy = item.y + offsetY;
      return wx >= left && wx < left + CHUNK_SIZE && wy >= top && wy < top + CHUNK_SIZE ? [{...item, x: wx, y: wy}] : [];
    });
    const chunk = {...coordinates, tiles: slice(terrain.tiles), bridges: slice(terrain.bridges),
      halo: slice(terrain.halo, 1), bridgeHalo: slice(terrain.bridgeHalo, 1), ground: slice(composition.ground),
      patches: slice(composition.patches), patchMasks: slice(composition.patchMasks), water: slice(composition.water), decor};
    this.chunks.set(key, chunk);
    if (this.chunks.size > blockSize ** 2 * 4) this.chunks.delete(this.chunks.keys().next().value!);
    return chunk;
  }

  routeToHeart(point: Point) {
    return (this.spawnRoutes.get(`${point.x},${point.y}`) ?? this.navigation.findPath(point, approach, 100_000)).slice();
  }

  private placeSpawns(seed: string): SpawnPoint[] {
    const random = createRiverRandom(seed), graph = createOrganicRegionGraph(random, true);
    const terrain = createOrganicRiverWorld(seed, true);
    const center = terrain(0, 0);
    if (center.regionWest === undefined || center.regionBand === undefined) return [];
    const start = {west: center.regionWest, band: center.regionBand};
    const visited = new Set([organicRegionKey(start)]);
    let ring = [start];
    for (let step = 0; step < 3; step++) {
      ring = ring.flatMap(region => graph.neighbours(region)).filter(region => {
        const key = organicRegionKey(region);
        if (visited.has(key)) return false;
        visited.add(key);
        return true;
      });
    }
    const candidates = new Map<string, {point: Point; region: string; rank: number}[]>();
    for (const region of ring) {
      const regionKey = organicRegionKey(region);
      const left = region.west * ORGANIC_REACH, width = (graph.eastOf(region) - region.west) * ORGANIC_REACH;
      const top = region.band * ORGANIC_REACH + ORGANIC_REACH / 2;
      for (let i = 0; i < 32; i++) {
        const x = left + Math.floor(random(1000 + i, region.west, region.band) * width);
        const y = top + Math.floor(random(1040 + i, region.west, region.band) * ORGANIC_REACH);
        const cell = terrain(x, y);
        if (cell.water || cell.regionWest !== region.west || cell.regionBand !== region.band) continue;
        const direction = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'east' : 'west') : (y > 0 ? 'south' : 'north');
        const candidate = {point: {x: x + offsetX + .5, y: y + offsetY + .5}, region: regionKey, rank: random(1100, x, y)};
        const group = candidates.get(direction);
        if (group) group.push(candidate);
        else candidates.set(direction, [candidate]);
      }
    }
    const directions = ['north', 'east', 'west', 'south'];
    if (directions.some(direction => !candidates.has(direction))) return [];
    const spawns: SpawnPoint[] = [];
    for (const direction of directions) {
      const group = candidates.get(direction)!.sort((a, b) => a.rank - b.rank);
      for (const {point, region} of group.slice(0, 12)) {
        if (spawns.some(spawn => spawn.region === region) || !this.navigation.walkable(point.x, point.y)) continue;
        const path = this.navigation.findPath(point, approach, 100_000);
        if (!path.length) continue;
        spawns.push({point, direction, region, path});
        break;
      }
    }
    return spawns;
  }
}

export function planExpedition(release: TerrainRelease) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const seed = randomBytes(16).toString('hex');
    const expedition = new Expedition(release, seed);
    if (expedition.spawns.length === 4) return {seed, spawns: expedition.spawns};
  }
  throw new Error('Impossible de trouver quatre approches praticables pour cette partie.');
}

export class Exploration {
  private lastX = Infinity;
  private lastY = Infinity;
  readonly chunks = new Map<string, DiscoveredChunk & {revision: number}>();

  constructor(private readonly map: Expedition) {}

  reveal(point: Point) {
    const x = Math.floor(point.x), y = Math.floor(point.y);
    if (x === this.lastX && y === this.lastY) return;
    this.lastX = x;
    this.lastY = y;
    for (let dy = -DISCOVERY_RADIUS; dy <= DISCOVERY_RADIUS; dy++) for (let dx = -DISCOVERY_RADIUS; dx <= DISCOVERY_RADIUS; dx++) {
      if (dx * dx + dy * dy > DISCOVERY_RADIUS ** 2) continue;
      const wx = x + dx, wy = y + dy, coordinates = chunkAt(wx, wy), key = chunkKey(coordinates);
      let chunk = this.chunks.get(key);
      if (!chunk) {
        chunk = {...coordinates, colors: Array<number>(CHUNK_SIZE ** 2).fill(0), revision: 0};
        this.chunks.set(key, chunk);
      }
      const index = cellInChunk(wx, wy);
      if (chunk.colors[index]) continue;
      chunk.colors[index] = this.map.color(wx, wy);
      chunk.revision++;
    }
  }
}
