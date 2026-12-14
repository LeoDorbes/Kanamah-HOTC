import { createBiomeWorld, type BiomeId } from './biome-world.ts';
import { createOrganicRiverWorld } from './organic-rivers.ts';
import { BRIDGE, createRiverRandom, RIVER_FEATURE } from './river-world.ts';
import { CHUNK_SIZE, TILE, worldTileKey, type Terrain, type TerrainTile } from './terrain.ts';
import { elementRefKey, terrainCatalogElement, type BiomeRecipe, type ElementRef, type SheetElement, type TerrainCatalog } from './terrain-catalog.ts';

export const PLACEMENT_ZONE = {open: 1, grove: 2, shore: 4, edge: 8} as const;
export type ComposedElement = ElementRef & {definition: SheetElement};
export type DecorPlacement = {key: string; element: number; x: number; y: number};
export type BiomeComposition = {
  elements: ComposedElement[];
  ground: Uint16Array; patches: Uint16Array; patchMasks: Uint8Array; water: Uint16Array;
  zones: Uint8Array; blocked: Uint8Array; decor: DecorPlacement[];
};

type Point = {x: number; y: number};
type Box = {left: number; top: number; right: number; bottom: number};
type LayoutCell = {tile: TerrainTile; passage: boolean; region: number; biome: BiomeId | undefined};
type Random = ReturnType<typeof createRiverRandom>;
type Companion = {id: string; element: number; chance: number; offsets: Point[]; random: Random};
type Candidate = DecorPlacement & {priority: number; box: Box; footprint?: Box; companions?: Companion[]};
const rays = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const;
const cardinal = [rays[0], rays[2], rays[4], rays[6]];
const maxExtent = 12;
const intersects = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const inflate = (box: Box, radius: number): Box => ({left: box.left - radius, top: box.top - radius, right: box.right + radius, bottom: box.bottom + radius});

function valueNoise(random: ReturnType<typeof createRiverRandom>, x: number, y: number, scale: number, salt: number) {
  const i = Math.floor(x / scale), j = Math.floor(y / scale);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const u = smooth(x / scale - i), v = smooth(y / scale - j);
  const north = random(salt, i, j) * (1 - u) + random(salt, i + 1, j) * u;
  const south = random(salt, i, j + 1) * (1 - u) + random(salt, i + 1, j + 1) * u;
  return north * (1 - v) + south * v;
}

function weightedElement(choices: {element: number; weight: number}[], roll: number) {
  if (choices.length === 1) return choices[0].element;
  let threshold = roll * choices.reduce((sum, item) => sum + item.weight, 0);
  for (const {element, weight} of choices) {
    threshold -= weight;
    if (threshold < 0) return element;
  }
  return choices.at(-1)?.element ?? 0;
}

function nearbyOffsets(radius: number): Point[] {
  const offsets: Point[] = [];
  for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) {
    const squared = x * x + y * y;
    if (squared >= 4 && squared <= radius * radius) offsets.push({x, y});
  }
  return offsets;
}

export function decorPosition(element: SheetElement, placement: Point) {
  const anchor = element.anchor ?? {x: element.rect.width / 2, y: element.rect.height};
  return {x: placement.x - anchor.x, y: placement.y - anchor.y};
}

export function decorCoversPoint(element: SheetElement, placement: Point, point: Point) {
  const box = element.foliage;
  if (!box) return false;
  const origin = decorPosition(element, placement);
  return point.x >= origin.x + box.x && point.x < origin.x + box.x + box.width
    && point.y >= origin.y + box.y && point.y < origin.y + box.y + box.height;
}

export function composeBiomeTerrain(map: Terrain, catalog: TerrainCatalog,
  {reserveColony = true, edits}: {reserveColony?: boolean; edits?: ReadonlyMap<string, TerrainTile>} = {}): BiomeComposition {
  const size = map.tiles.length;
  const result: BiomeComposition = {elements: [], ground: new Uint16Array(size), patches: new Uint16Array(size),
    patchMasks: new Uint8Array(size), water: new Uint16Array(size), zones: new Uint8Array(size), blocked: map.blocked.slice(), decor: []};
  const editable = catalog.biomes.filter(biome => biome.recipe);
  if (map.riverProfile !== 'organic' || !map.biomeGroups.length || !editable.length) return result;

  const random = createRiverRandom(map.seed);
  const sample = createOrganicRiverWorld(map.seed, reserveColony);
  const biomeAt = createBiomeWorld(map.seed, reserveColony);
  const left = map.originColumn * CHUNK_SIZE, top = map.originRow * CHUNK_SIZE;
  const window = {left, top, right: left + map.width, bottom: top + map.height};
  const elementIndices = new Map<string, number>();
  function resolve(ref?: ElementRef) {
    if (!ref) return 0;
    const key = elementRefKey(ref);
    const index = elementIndices.get(key);
    if (index !== undefined) return index;
    const definition = terrainCatalogElement(ref, catalog);
    if (!definition) return 0;
    const next = result.elements.push({...ref, definition});
    elementIndices.set(key, next);
    return next;
  }
  function compile(recipe: BiomeRecipe, biome: string) {
    const {transition} = recipe;
    return {biome, transition, groveThreshold: recipe.groveThreshold ?? .51, ground: resolve(recipe.ground), water: resolve(recipe.water),
      patches: recipe.patches.map(rule => ({...rule, element: resolve(rule.source), random: createRiverRandom(`${map.seed}/${biome}/${rule.id}`)})),
      decor: recipe.decor.map(rule => {
        const seed = `${map.seed}/${biome}/${rule.id}`;
        const choices = [{source: rule.source, weight: rule.weight ?? 50}, ...(rule.variants ?? [])]
          .map(({source, weight}) => ({element: resolve(source), weight})).filter(item => item.element);
        const companions = (rule.companions ?? []).filter(item => item.chance > 0).map(item => ({
          id: item.id, element: resolve(item.source), chance: item.chance, radius: item.radius,
          offsets: nearbyOffsets(item.radius), random: createRiverRandom(`${seed}/${item.id}`),
        })).filter(item => item.element);
        return {...rule, choices, companions, supportIndex: resolve(rule.support), random: createRiverRandom(seed)};
      })};
  }
  const recipes = new Map(editable.map(biome => [biome.id, compile(biome.recipe!, biome.id)]));

  const outside = new Map<string, LayoutCell>();
  function layout(x: number, y: number): LayoutCell {
    if (x >= left && x < window.right && y >= top && y < window.bottom) {
      const i = (y - top) * map.width + x - left;
      return {tile: map.tiles[i] as TerrainTile, region: map.regions[i], biome: map.biomeGroups[map.biomeGroupAt[i] - 1]?.biomeId,
        passage: map.bridges[i] !== BRIDGE.none || (map.riverFeatures[i] & RIVER_FEATURE.passage) !== 0};
    }
    const key = worldTileKey(x, y), previous = outside.get(key);
    if (previous) return previous;
    const base = sample(x, y), edit = edits?.get(key);
    const tile = inColony(x, y) ? TILE.grass : edit ?? Number(base.water) as TerrainTile;
    const biome = base.regionWest !== undefined && base.regionBand !== undefined
      ? biomeAt(base.regionWest, base.regionBand).biomeId : undefined;
    const cell = {tile, biome, region: base.region, passage: edit === undefined
      && (base.bridge !== BRIDGE.none || ((base.feature ?? 0) & RIVER_FEATURE.passage) !== 0)};
    outside.set(key, cell);
    return cell;
  }
  function inColony(x: number, y: number, margin = 0) {
    return reserveColony && x >= -CHUNK_SIZE - margin && x < CHUNK_SIZE + margin && y >= -CHUNK_SIZE - margin && y < CHUNK_SIZE + margin;
  }

  const lands = new Map<string, {ground: number; patch: number; zone: number}>();
  function land(x: number, y: number) {
    const key = worldTileKey(x, y), previous = lands.get(key);
    if (previous) return previous;
    const cell = layout(x, y);
    const current = cell.biome && recipes.get(cell.biome);
    if (cell.tile === TILE.water || !current || inColony(x, y)) return {ground: 0, patch: 0, zone: 0};
    let shore = false, edge = false, visual = current, nearest = Infinity;
    const transitionBias = valueNoise(random, x, y, 7, 640);
    for (const [dx, dy] of cardinal) {
      for (let distance = 1; distance <= Math.max(4, current.transition); distance++) {
        const next = layout(x + dx * distance, y + dy * distance);
        if (next.tile === TILE.water) { shore ||= distance <= 4; break; }
        if (!next.biome || next.biome === cell.biome) continue;
        edge ||= distance <= 4;
        const neighbour = recipes.get(next.biome);
        if (neighbour?.ground && neighbour.biome < current.biome && distance < nearest
          && distance <= current.transition * (.35 + .65 * transitionBias)) {
          visual = neighbour;
          nearest = distance;
        }
        break;
      }
    }
    const grove = valueNoise(random, x, y, 26, 641) * .74 + valueNoise(random, x, y, 9, 642) * .26;
    const threshold = current.groveThreshold;
    const zone = (grove >= threshold ? PLACEMENT_ZONE.grove : PLACEMENT_ZONE.open) | (shore ? PLACEMENT_ZONE.shore : 0)
      | (edge || grove >= threshold - .06 && grove <= threshold + .06 ? PLACEMENT_ZONE.edge : 0);
    let patch = 0;
    for (const rule of visual.patches) {
      if (!rule.element || (rule.habitat === 'shore' && !shore) || (rule.habitat === 'edge' && !edge)) continue;
      const pattern = valueNoise(rule.random, x, y, rule.scale, 1) * .77 + valueNoise(rule.random, x, y, rule.scale / 3, 2) * .23;
      if (pattern > 1 - rule.coverage) patch = rule.element;
    }
    const info = {ground: visual.ground, patch, zone};
    lands.set(key, info);
    return info;
  }

  function water(x: number, y: number) {
    for (let distance = 1; distance <= 10; distance++) {
      for (const [dx, dy] of rays) {
        const next = layout(x + dx * distance, y + dy * distance);
        if (next.tile === TILE.grass && next.biome) return recipes.get(next.biome)?.water ?? 0;
      }
    }
    return 0;
  }

  for (let y = top; y < window.bottom; y++) {
    for (let x = left; x < window.right; x++) {
      const i = (y - top) * map.width + x - left;
      if (map.tiles[i] === TILE.water) { result.water[i] = water(x, y); continue; }
      const {ground, patch, zone} = land(x, y);
      result.ground[i] = ground;
      result.patches[i] = patch;
      result.zones[i] = zone;
      if (patch && result.elements[patch - 1].definition.layout === 'autotile') {
        for (const [direction, [dx, dy]] of rays.entries()) {
          if (land(x + dx, y + dy).patch === patch) result.patchMasks[i] |= 1 << direction;
        }
      }
    }
  }

  function protectedCell(x: number, y: number) {
    if (inColony(x, y, 3)) return true;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) if (layout(x + dx, y + dy).passage) return true;
    }
    return false;
  }

  function collisionBox(element: SheetElement, position: Point) {
    const box = element.collision;
    if (!box) return undefined;
    const origin = decorPosition(element, position);
    return {left: Math.floor(origin.x + box.x), top: Math.floor(origin.y + box.y),
      right: Math.ceil(origin.x + box.x + box.width), bottom: Math.ceil(origin.y + box.y + box.height)};
  }

  function clearFootprint(box: Box, region: number) {
    for (let y = box.top; y < box.bottom; y++) {
      for (let x = box.left; x < box.right; x++) {
        const cell = layout(x, y);
        if (cell.tile !== TILE.grass || cell.region !== region || protectedCell(x, y)) return false;
      }
    }
    return true;
  }

  function candidate(element: number, key: string, priority: number, x: number, y: number, region: number): Candidate | undefined {
    const position = {x: x + .5, y: y + .5};
    const footprint = collisionBox(result.elements[element - 1].definition, position);
    const box = footprint ? inflate(footprint, 1) : {left: x, right: x + 1, top: y, bottom: y + 1};
    if (footprint && !clearFootprint(box, region)) return;
    return {key, element, ...position, priority, box, footprint};
  }

  const companionRadius = Math.max(0, ...[...recipes.values()].flatMap(recipe =>
    recipe.decor.flatMap(rule => rule.companions.map(item => item.radius))));
  const overlapDistance = 2 * (maxExtent + 2);
  // A visible companion can compete with one from farther away. Both parents must have resolved their own overlaps.
  const companionParents = inflate(window, maxExtent + companionRadius + overlapDistance);
  const search = inflate(window, maxExtent + overlapDistance * (companionRadius ? 3 : 1));
  const candidates: Candidate[] = [];
  for (const recipe of recipes.values()) {
    for (const rule of recipe.decor) {
      if (!rule.choices.length || !rule.density) continue;
      const step = rule.spacing;
      for (let row = Math.floor(search.top / step); row * step < search.bottom; row++) {
        for (let col = Math.floor(search.left / step); col * step < search.right; col++) {
          if (rule.random(3, col, row) >= rule.density) continue;
          const x = col * step + Math.floor(rule.random(4, col, row) * step);
          const y = row * step + Math.floor(rule.random(5, col, row) * step);
          const cell = layout(x, y);
          if (cell.tile !== TILE.grass || cell.biome !== recipe.biome) continue;
          const {ground, patch, zone} = land(x, y);
          if (!(zone & PLACEMENT_ZONE[rule.habitat]) || (rule.supportIndex && (patch || ground) !== rule.supportIndex)
            || protectedCell(x, y)) continue;
          const element = weightedElement(rule.choices, rule.random(7, col, row));
          const item = candidate(element, `${recipe.biome}/${rule.id}/${col},${row}`, rule.random(6, col, row), x, y, cell.region);
          if (item) candidates.push({...item, companions: rule.companions});
        }
      }
    }
  }

  const bucketSize = 8;
  function bucketKeys(box: Box) {
    const keys: string[] = [];
    for (let y = Math.floor(box.top / bucketSize); y <= Math.floor((box.bottom - 1) / bucketSize); y++) {
      for (let x = Math.floor(box.left / bucketSize); x <= Math.floor((box.right - 1) / bucketSize); x++) keys.push(worldTileKey(x, y));
    }
    return keys;
  }
  function index(items: Candidate[]) {
    const buckets = new Map<string, Candidate[]>();
    for (const item of items) for (const key of bucketKeys(item.box)) {
      const bucket = buckets.get(key);
      if (bucket) bucket.push(item);
      else buckets.set(key, [item]);
    }
    return buckets;
  }
  function competing(buckets: Map<string, Candidate[]>, item: Candidate, any = false) {
    return bucketKeys(item.box).some(key => buckets.get(key)?.some(other => other !== item && intersects(item.box, other.box)
      && (any || other.priority < item.priority || other.priority === item.priority && other.key < item.key)));
  }
  const mainIndex = index(candidates);
  const main = candidates.filter(item => !competing(mainIndex, item));
  const acceptedIndex = index(main);
  const nearby: Candidate[] = [];
  for (const parent of main) {
    const x = Math.floor(parent.x), y = Math.floor(parent.y);
    if (!parent.companions?.length || x < companionParents.left || x >= companionParents.right
      || y < companionParents.top || y >= companionParents.bottom) continue;
    const {region, biome} = layout(x, y);
    for (const {id, element, random, chance, offsets} of parent.companions) {
      if (random(1, x, y) >= chance) continue;
      const first = Math.floor(random(2, x, y) * offsets.length);
      for (let attempt = 0; attempt < Math.min(offsets.length, 6); attempt++) {
        const offset = offsets[(first + attempt) % offsets.length];
        const nx = x + offset.x, ny = y + offset.y;
        const cell = layout(nx, ny);
        if (cell.tile !== TILE.grass || cell.region !== region || cell.biome !== biome || protectedCell(nx, ny)) continue;
        const item = candidate(element, `${parent.key}/${id}`, random(3, x, y), nx, ny, region);
        if (!item || competing(acceptedIndex, item, true)) continue;
        nearby.push(item);
        break;
      }
    }
  }
  const nearbyIndex = index(nearby);
  for (const item of [...main, ...nearby.filter(candidate => !competing(nearbyIndex, candidate))]) {
    const definition = result.elements[item.element - 1].definition;
    const origin = decorPosition(definition, item);
    if (!intersects(window, {left: origin.x, top: origin.y, right: origin.x + definition.rect.width, bottom: origin.y + definition.rect.height})) continue;
    result.decor.push({key: item.key, element: item.element, x: item.x, y: item.y});
    const box = item.footprint;
    if (!box) continue;
    for (let y = Math.max(top, box.top); y < Math.min(window.bottom, box.bottom); y++) {
      for (let x = Math.max(left, box.left); x < Math.min(window.right, box.right); x++) result.blocked[(y - top) * map.width + x - left] = 1;
    }
  }
  result.decor.sort((a, b) => a.y - b.y || a.x - b.x || (a.key < b.key ? -1 : 1));
  return result;
}
