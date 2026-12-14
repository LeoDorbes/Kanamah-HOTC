import assert from 'node:assert/strict';
import test from 'node:test';
import {COLONY_SERVICES, HEART_POSITION, SURVIVAL, gameNavigation, monsterSpawnZones} from './index.ts';
import {createNavigation} from './navigation.ts';
import {createBiomeWorld} from './biome-world.ts';
import {composeBiomeTerrain, decorCoversPoint, decorPosition} from './biome-composition.ts';
import {bundledTerrainCatalog} from './terrain-catalog.ts';
import {createOrganicRiverWorld} from './organic-rivers.ts';
import {createOrganicRegionGraph, organicRegionKey, ORGANIC_REACH} from './organic-regions.ts';
import {createRiverRandom} from './river-world.ts';
import {createRiverWidths} from './river-widths.ts';
import {BRIDGE, CHUNK_SIZE, MAX_CHUNKS, RIVER_FEATURE, TILE, blockedWithClosedPassages, createMeadow, gameTerrain,
  generateTerrain, generateWorldWindow, groundQuarters, paintTerrainStroke, waterMask} from './terrain.ts';

test('les quarts de planche couvrent l’eau isolée, le centre et les angles rentrants de la berge', () => {
  assert.deepEqual(groundQuarters(255), [{x: 2, y: 4}, {x: 3, y: 4}, {x: 2, y: 5}, {x: 3, y: 5}]);
  assert.deepEqual(groundQuarters(0), [{x: 0, y: 0}, {x: 1, y: 0}, {x: 0, y: 1}, {x: 1, y: 1}]);
  assert.deepEqual(groundQuarters(255 ^ 128)[0], {x: 4, y: 0});
  assert.deepEqual(groundQuarters(4), [{x: 0, y: 2}, {x: 3, y: 2}, {x: 0, y: 7}, {x: 3, y: 7}]);
});

test('le pinceau change la collision et le raccord des deux côtés d’une jonction de chunks', () => {
  const map = createMeadow(2, 1, 'pinceau', false);
  const from = {x: CHUNK_SIZE - 2, y: 12}, to = {x: CHUNK_SIZE + 2, y: 12};
  assert.ok(map.tiles.every(tile => tile === TILE.grass));
  assert.equal(paintTerrainStroke(map, from, to, TILE.water), true);
  assert.equal(waterMask(map, CHUNK_SIZE - 1, 12), 68);
  assert.equal(waterMask(map, CHUNK_SIZE, 12), 68);
  assert.equal(createNavigation(map).walkable(CHUNK_SIZE + .5, 12.5), false);
  const erase = {x: CHUNK_SIZE, y: 12};
  assert.equal(paintTerrainStroke(map, erase, erase, TILE.grass), true);
  assert.equal(waterMask(map, CHUNK_SIZE - 1, 12), 64);
  assert.equal(createNavigation(map).walkable(CHUNK_SIZE + .5, 12.5), true);
});

test('des dimensions rectangulaires et une graine déterminent la carte entière', () => {
  const map = generateTerrain(4, 5, 'première-lisière');
  assert.deepEqual([map.width, map.height], [4 * CHUNK_SIZE, 5 * CHUNK_SIZE]);
  assert.deepEqual(map.colony, {left: CHUNK_SIZE, top: CHUNK_SIZE, right: 3 * CHUNK_SIZE, bottom: 3 * CHUNK_SIZE});
  assert.deepEqual(map, generateTerrain(4, 5, 'première-lisière'));
  assert.notDeepEqual(map.tiles, generateTerrain(4, 5, 'seconde-lisière').tiles);
  assert.equal(generateTerrain(4, 5, map.seed, false).colony, null);
  assert.throws(() => generateTerrain(MAX_CHUNKS + 1, 0, map.seed), RangeError);
});

test('un chunk reste identique seul ou dans une fenêtre, avec ses régions, ses biomes, ses ponts et ses berges', () => {
  const seed = 'rives-de-kanamah';
  const samples = [[-4, -3], [0, -2], [4, 3], [8172, -6191]];
  for (const riverProfile of ['classic', 'organic'] as const) {
    for (const [column, row] of samples) {
      const solo = generateWorldWindow(column, row, 1, 1, seed, {riverProfile});
      const patch = generateWorldWindow(column - 2, row - 1, 4, 5, seed, {riverProfile});
      for (let y = 0; y < CHUNK_SIZE; y++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          const index = y * solo.width + x, nearX = x + 2 * CHUNK_SIZE, nearY = y + CHUNK_SIZE;
          const nearby = nearY * patch.width + nearX;
          for (const field of ['tiles', 'bridges', 'blocked', 'regions', 'riverFeatures'] as const) {
            assert.equal(solo[field][index], patch[field][nearby], field);
          }
          assert.deepEqual(solo.biomeGroups[solo.biomeGroupAt[index] - 1], patch.biomeGroups[patch.biomeGroupAt[nearby] - 1]);
          assert.equal(waterMask(solo, x, y), waterMask(patch, nearX, nearY));
        }
      }
      assert.deepEqual(generateWorldWindow(column, row, 1, 1, seed, {riverProfile}), solo);
    }
  }
});

test('les groupes sont connectés et le tirage privilégie les groupes de six à douze régions', () => {
  let total = 0, shorter = 0;
  const biomes = new Set<string>();
  for (const seed of ['rives-de-kanamah', 'lisiere-de-kanamah', 'atlas-biomes']) {
    const graph = createOrganicRegionGraph(createRiverRandom(seed), true);
    const biomeAt = createBiomeWorld(seed, true);
    const seen = new Set<string>();
    for (let band = -21; band <= 21; band++) {
      for (let west = -30; west <= 30; west++) {
        if (!graph.hasChannel(west, band)) continue;
        const group = biomeAt(west, band);
        if (seen.has(group.id)) continue;
        seen.add(group.id);
        total++;
        if (group.regions.length <= 12) shorter++;
        biomes.add(group.biomeId);
        assert.ok(group.regions.length >= 6 && group.regions.length <= 24);

        const members = new Set(group.regions);
        const queue = [group.regions[0]], reached = new Set(queue);
        for (const key of queue) {
          const [west, band] = key.split(',').map(Number);
          assert.equal(biomeAt(west, band).id, group.id);
          for (const neighbour of graph.neighbours({west, band})) {
            const next = organicRegionKey(neighbour);
            if (!members.has(next) || reached.has(next)) continue;
            reached.add(next);
            queue.push(next);
          }
        }
        assert.equal(reached.size, group.regions.length, `${seed} ${group.id}`);
      }
    }
  }
  assert.ok(total > 500 && shorter / total > .70 && shorter / total < .81);
  assert.equal(biomes.size, 4);
});

test('les régions du centre et leurs voisines restent en plaine avec ou sans réserve', () => {
  for (const seed of ['lisiere-de-kanamah', 'atlas-biomes', 'rives-de-kanamah']) {
    for (const reserveColony of [true, false]) {
      const graph = createOrganicRegionGraph(createRiverRandom(seed), reserveColony);
      const biomeAt = createBiomeWorld(seed, reserveColony);
      for (const column of [-1, 0]) {
        const center = graph.regionAtColumn(column, -1);
        for (const {west, band} of [center, ...graph.neighbours(center)]) {
          assert.equal(biomeAt(west, band).biomeId, 'plaine', `${seed} (${west}, ${band})`);
        }
      }
    }
  }
});

test('la démo organique change le méandre en gardant les mêmes extrémités dans les deux profils', () => {
  const seed = 'riviere-atelier';
  const classic = generateWorldWindow(0, 0, 2, 2, seed);
  const organic = generateWorldWindow(0, 0, 2, 2, seed, {riverProfile: 'organic'});
  for (const x of [0, classic.width - 1]) {
    const axis = (map: typeof classic) => map.riverFeatures.findIndex((feature, i) => i % map.width === x && !!(feature & RIVER_FEATURE.main));
    assert.equal(axis(organic), axis(classic));
  }
  assert.notDeepEqual(organic.tiles, classic.tiles);
});

test('les axes des rivières et des chenaux ont au moins trois cases d’eau en travers', () => {
  for (const seed of ['riviere-atelier', 'berge-lointaine', 'lisiere-de-kanamah']) {
    const map = generateWorldWindow(-6, -6, 12, 12, seed, {riverProfile: 'organic'});
    for (let y = 1; y < map.height - 1; y++) {
      for (let x = 1; x < map.width - 1; x++) {
        const index = y * map.width + x, feature = map.riverFeatures[index];
        if (!(feature & RIVER_FEATURE.axis) || (feature & RIVER_FEATURE.passage)) continue;
        const step = feature & RIVER_FEATURE.main ? map.width : 1;
        assert.equal(map.tiles[index - step], TILE.water, `${seed} (${x}, ${y})`);
        assert.equal(map.tiles[index + step], TILE.water, `${seed} (${x}, ${y})`);
      }
    }
  }
});

test('les deux rives de berge-lointaine s’ouvrent progressivement autour du passage', () => {
  const map = generateWorldWindow(4, -6, 2, 1, 'berge-lointaine', {riverProfile: 'organic'});
  const axis = Array.from(map.riverFeatures.keys()).filter(index => map.riverFeatures[index] & RIVER_FEATURE.main);
  const passage = axis.filter(index => map.riverFeatures[index] & RIVER_FEATURE.passage);
  assert.ok(passage.length >= 5 && passage.length <= 13);
  const columns = passage.map(index => index % map.width).sort((a, b) => a - b);
  const centerY = (x: number) => {
    const center = axis.find(index => index % map.width === x);
    assert.ok(center !== undefined);
    return Math.floor(center / map.width);
  };
  for (let x = columns[0] - 4; x < columns.at(-1)! + 4; x++) {
    assert.ok(Math.abs(centerY(x) - centerY(x + 1)) <= 2, `approche du passage à x=${x}`);
  }
  for (const x of columns) {
    const center = centerY(x) * map.width + x;
    assert.equal(map.tiles[center], TILE.grass);
    assert.equal(map.blocked[center], 0);
    assert.equal(map.bridges[center], BRIDGE.none);
  }
});

function waterCrossSection(map: ReturnType<typeof generateWorldWindow>, index: number, acrossRow = false) {
  if (map.tiles[index] !== TILE.water) return {first: index, last: index, width: 0};
  const step = acrossRow ? 1 : map.width;
  const lower = acrossRow ? index - index % map.width : index % map.width;
  const upper = acrossRow ? lower + map.width - 1 : map.tiles.length - map.width + lower;
  let first = index, last = index;
  while (first > lower && map.tiles[first - step] === TILE.water) first -= step;
  while (last < upper && map.tiles[last + step] === TILE.water) last += step;
  return {first, last, width: (last - first) / step + 1};
}

test('certaines confluences forment des bassins plus larges', () => {
  const map = generateWorldWindow(-6, -4, 12, 8, 'lisiere-de-kanamah', {riverProfile: 'organic'});
  const basins = Array.from(map.riverFeatures.keys()).filter(index => map.riverFeatures[index] & RIVER_FEATURE.basin);
  assert.ok(basins.length > 0);
  assert.ok(basins.every(index => (map.riverFeatures[index] & RIVER_FEATURE.confluence) && map.tiles[index] === TILE.water));
  assert.ok(map.riverFeatures.some(feature => (feature & RIVER_FEATURE.confluence) && !(feature & RIVER_FEATURE.basin)));

  assert.ok(basins.some(index => waterCrossSection(map, index).width >= 10));
});

test('les deux orientations tirent chacune des treize largeurs sur des tronçons durables', () => {
  for (const salt of [150, 250]) {
    const widthAt = createRiverWidths(createRiverRandom('largeurs-de-rivieres'), salt);
    const targets = new Set<number>();
    const lengths = new Set<number>();
    for (let line = -5; line <= 5; line++) {
      let previous = widthAt(-2401, line), duration = 1;
      for (let axis = -2400; axis <= 2400; axis++) {
        const width = widthAt(axis, line);
        assert.ok(width >= 3 && width <= 15);
        assert.ok(Math.abs(width - previous) < .4, `variation brutale à ${axis}`);
        if (width === previous) {
          duration++;
        } else {
          if (duration >= 96) {
            targets.add(previous);
            lengths.add(duration);
          }
          duration = 1;
        }
        previous = width;
      }
    }
    assert.deepEqual([...targets].sort((a, b) => a - b), Array.from({length: 13}, (_, i) => 3 + i));
    assert.ok(lengths.size > 10);
  }
});

test('un tronçon reste large sur cinq chunks et son pont franchit quinze tuiles d’eau', () => {
  const map = generateWorldWindow(-2, 6, 9, 3, 'lisiere-de-kanamah', {riverProfile: 'organic'});
  let bridge = -1;
  for (let x = 2 * CHUNK_SIZE; x < 7 * CHUNK_SIZE; x++) {
    const axis = map.riverFeatures.findIndex((feature, i) => (feature & RIVER_FEATURE.main) !== 0 && i % map.width === x);
    assert.ok(axis >= 0);
    const {width} = waterCrossSection(map, axis);
    assert.ok(width >= 10, `coupe de rivière à x=${x}`);
    if (width === 15 && map.bridges[axis] === BRIDGE.northSouth) bridge = axis;
  }
  assert.ok(bridge >= 0);
  const {first: north, last: south} = waterCrossSection(map, bridge);
  for (let index = north; index <= south; index += map.width) {
    assert.equal(map.bridges[index], BRIDGE.northSouth);
  }
  const x = bridge % map.width + .5;
  const start = {x, y: Math.floor(north / map.width) - .5};
  const finish = {x, y: Math.floor(south / map.width) + 1.5};
  assert.deepEqual(createNavigation(map).findPath(start, finish), [finish]);
});

test('les axes nord–sud penchent dans les deux sens et peuvent changer de direction', () => {
  let east = 0, west = 0, reversals = 0;
  for (const seed of ['lisiere-de-kanamah', 'atlas-biomes']) {
    const sample = createOrganicRiverWorld(seed, true);
    for (let column = -4; column <= 4; column++) {
      for (let band = -5; band <= 5; band++) {
        const nominal = column * ORGANIC_REACH, middle = (band + 1) * ORGANIC_REACH;
        const axis = Array.from({length: 49}, (_, row) => {
          for (let x = nominal - 24; x <= nominal + 24; x++) {
            const cell = sample(x, middle - 24 + row), feature = cell.feature ?? 0;
            if (cell.water && (feature & RIVER_FEATURE.axis) && !(feature & RIVER_FEATURE.main)) return x;
          }
        });
        const points = axis.filter(value => value !== undefined);
        if (points.length < 20) continue;
        const drift = points.at(-1)! - points[0];
        if (drift >= 3) east++;
        if (drift <= -3) west++;
        const turns = axis.flatMap((x, i) => {
          const next = axis[i + 4];
          return x === undefined || next === undefined ? [] : [next - x];
        });
        if (turns.filter(turn => turn > 1).length >= 3 && turns.filter(turn => turn < -1).length >= 3) reversals++;
      }
    }
  }
  assert.ok(Math.min(east, west) >= .3 * (east + west));
  assert.ok(reversals >= 15);
});

test('un chenal reste large sur plusieurs chunks, traverse une confluence et porte un pont de quinze cases', () => {
  const map = generateWorldWindow(-8, -2, 4, 8, 'atlas-biomes', {riverProfile: 'organic'});
  const nominal = 2 * CHUNK_SIZE;
  let confluence = false, bridge = -1;
  for (let y = 24; y < 144; y++) {
    let axis = -1;
    for (let x = nominal - 28; x <= nominal + 28; x++) {
      const index = y * map.width + x, feature = map.riverFeatures[index];
      if (map.tiles[index] !== TILE.water || !(feature & RIVER_FEATURE.axis)) continue;
      if (!(feature & RIVER_FEATURE.main)) { axis = index; break; }
      if (feature & RIVER_FEATURE.confluence) axis = index;
    }
    const {width} = waterCrossSection(map, axis, true);
    assert.ok(width >= 10, `coupe de chenal à y=${y}`);
    if (map.riverFeatures[axis] & RIVER_FEATURE.confluence) confluence = true;
    if (width === 15 && map.bridges[axis] === BRIDGE.eastWest) bridge = axis;
  }
  assert.ok(confluence && bridge >= 0);
  const {first, last} = waterCrossSection(map, bridge, true);
  assert.ok(map.bridges.subarray(first, last + 1).every(tile => tile === BRIDGE.eastWest));
  const y = Math.floor(bridge / map.width) + .5;
  const start = {x: first % map.width - .5, y}, finish = {x: last % map.width + 1.5, y};
  assert.deepEqual(createNavigation(map).findPath(start, finish), [finish]);
});

test('un coup de pinceau garde ses coordonnées et son raccord en changeant de fenêtre', () => {
  const edits = new Map<string, 0 | 1>();
  const options = {blank: true, reserveColony: false, edits};
  const first = generateWorldWindow(-1, 0, 1, 1, 'dessin', options);
  assert.ok(paintTerrainStroke(first, {x: 22, y: 5}, {x: 23, y: 5}, TILE.water, edits));
  const second = generateWorldWindow(0, 0, 1, 1, 'dessin', options);
  assert.ok(paintTerrainStroke(second, {x: 0, y: 5}, {x: 1, y: 5}, TILE.water, edits));
  const reunited = generateWorldWindow(-1, 0, 2, 1, 'dessin', options);
  assert.equal(waterMask(reunited, CHUNK_SIZE - 1, 5), 68);
  assert.equal(waterMask(second, 0, 5), waterMask(reunited, CHUNK_SIZE, 5));
});

test('les rivières se traversent par un pont ou par la terre et la fermeture bloque les trajets', () => {
  const examples = [
    {map: generateWorldWindow(0, 0, 2, 2, 'riviere-atelier', {reserveColony: false, riverProfile: 'classic'}), isDry: false},
    {map: generateWorldWindow(0, 0, 2, 2, 'riviere-atelier', {reserveColony: false, riverProfile: 'organic'}), isDry: false},
    {map: generateWorldWindow(4, -6, 2, 2, 'berge-lointaine', {riverProfile: 'organic'}), isDry: true}
  ];
  for (const {map, isDry} of examples) {
    const index = map.riverFeatures.findIndex((feature, position) => (feature & RIVER_FEATURE.main) !== 0
      && (isDry ? (feature & RIVER_FEATURE.passage) !== 0 : map.bridges[position] === BRIDGE.northSouth));
    assert.ok(index >= 0);
    assert.equal(map.tiles[index], isDry ? TILE.grass : TILE.water);
    const x = index % map.width + .5, y = Math.floor(index / map.width) + .5;
    const start = {x, y: y - 4}, finish = {x, y: y + 4};
    const navigation = createNavigation(map);
    assert.notEqual(map.regions[Math.floor(start.y) * map.width + Math.floor(x)], map.regions[Math.floor(finish.y) * map.width + Math.floor(x)]);
    assert.equal(navigation.walkable(x, y), true);
    assert.deepEqual(navigation.findPath(start, finish).at(-1), finish);
    const closed = {...map, blocked: blockedWithClosedPassages(map)};
    assert.deepEqual(createNavigation(closed).findPath(start, finish), []);
  }
});

test('une grande fenêtre offre des trajets depuis la colonie vers les quatre directions', () => {
  for (const seed of ['lisiere-de-kanamah', 'deux-affluents', 'berge-lointaine']) {
    const map = generateWorldWindow(-6, -6, 12, 12, seed, {riverProfile: 'organic'});
    assert.ok(map.bridges.includes(BRIDGE.eastWest) && map.bridges.includes(BRIDGE.northSouth));
    assert.ok(map.riverFeatures.some(feature => (feature & RIVER_FEATURE.passage) !== 0));
    assert.ok(map.riverFeatures.some(feature => (feature & RIVER_FEATURE.confluence) !== 0));
    const nav = createNavigation(map);
    const start = {x: 144.5, y: 144.5};
    for (const target of [{x: 144.5, y: 12.5}, {x: 144.5, y: 276.5}, {x: 12.5, y: 144.5}, {x: 276.5, y: 144.5}]) {
      const positions = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5];
      const finish = positions.flatMap(dx => positions.map(dy => ({x: target.x + dx, y: target.y + dy})))
        .find(point => nav.walkable(point.x, point.y));
      assert.ok(finish, seed);
      assert.deepEqual(nav.findPath(start, finish).at(-1), finish, seed);
    }
  }
});

test('Plaine et Forêt composent leurs sols et décors de façon identique aux bords des chunks', () => {
  const seed = 'lisiere-de-kanamah', options = {riverProfile: 'organic'} as const;
  const window = generateWorldWindow(13, -11, 12, 12, seed, options);
  const full = composeBiomeTerrain(window, bundledTerrainCatalog);
  const seenGround = new Set(full.ground.filter(Boolean));
  assert.ok([...seenGround].some(index => full.elements[index - 1].element === 'herbe'));
  assert.ok([...seenGround].some(index => full.elements[index - 1].element === 'sous-bois'));
  assert.ok(full.patches.some(Boolean) && full.decor.length > 0);
  const inside = full.decor.filter(item => Math.floor(item.x / CHUNK_SIZE) >= window.originColumn
    && Math.floor(item.x / CHUNK_SIZE) < window.originColumn + window.columns && Math.floor(item.y / CHUNK_SIZE) >= window.originRow
    && Math.floor(item.y / CHUNK_SIZE) < window.originRow + window.rows);
  const sample = [
    inside.find(item => full.elements[item.element - 1].sheet === 'meadow')!,
    inside.find(item => full.elements[item.element - 1].sheet === 'forest'
      && full.elements[item.element - 1].definition.foliage)!,
  ];
  assert.ok(sample.every(Boolean));
  const foliage = full.elements[sample[1].element - 1].definition;
  const anchor = decorPosition(foliage, sample[1]);
  assert.ok(decorCoversPoint(foliage, sample[1], {x: anchor.x + foliage.foliage!.x + .25, y: anchor.y + foliage.foliage!.y + .25}));
  assert.equal(decorCoversPoint(foliage, sample[1], {x: anchor.x - 1, y: anchor.y - 1}), false);

  for (const point of sample) {
    const column = Math.floor(point.x / CHUNK_SIZE), row = Math.floor(point.y / CHUNK_SIZE);
    const soloMap = generateWorldWindow(column, row, 1, 1, seed, options);
    const solo = composeBiomeTerrain(soloMap, bundledTerrainCatalog);
    for (let y = 0; y < CHUNK_SIZE; y++) for (let x = 0; x < CHUNK_SIZE; x++) {
      const local = y * CHUNK_SIZE + x;
      const large = ((row - window.originRow) * CHUNK_SIZE + y) * window.width + (column - window.originColumn) * CHUNK_SIZE + x;
      for (const key of ['ground', 'patches', 'patchMasks', 'water', 'blocked', 'zones'] as const) assert.equal(solo[key][local], full[key][large], key);
    }
    const owned = ({x, y}: {x: number; y: number}) => Math.floor(x / CHUNK_SIZE) === column && Math.floor(y / CHUNK_SIZE) === row;
    assert.deepEqual(solo.decor.filter(owned), full.decor.filter(owned));
  }
});

test('la composition laisse les passages libres et conserve des trajets depuis la colonie', () => {
  const map = generateWorldWindow(-6, -6, 12, 12, 'lisiere-de-kanamah', {riverProfile: 'organic'});
  const result = composeBiomeTerrain(map, bundledTerrainCatalog);
  assert.ok(result.blocked.some((value, i) => value && !map.blocked[i]));
  for (let i = 0; i < map.tiles.length; i++) {
    if (map.bridges[i] || (map.riverFeatures[i] & RIVER_FEATURE.passage)) assert.equal(result.blocked[i], map.blocked[i]);
  }
  const nav = createNavigation({...map, blocked: result.blocked});
  const start = {x: 144.5, y: 144.5};
  for (const target of [{x: 144.5, y: 12.5}, {x: 144.5, y: 276.5}, {x: 12.5, y: 144.5}, {x: 276.5, y: 144.5}]) {
    const offsets = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5];
    const finish = offsets.flatMap(dx => offsets.map(dy => ({x: target.x + dx, y: target.y + dy})))
      .find(point => nav.walkable(point.x, point.y));
    assert.ok(finish);
    assert.deepEqual(nav.findPath(start, finish).at(-1), finish);
  }
});

test('les variantes partagent les mêmes emplacements et les décors associés restent dans leur région', () => {
  const seed = 'brume-du-matin', options = {riverProfile: 'organic'} as const;
  const map = generateWorldWindow(10, -10, 4, 5, seed, options);
  const expanded = composeBiomeTerrain(map, bundledTerrainCatalog);
  const withoutVariants = structuredClone(bundledTerrainCatalog);
  for (const biome of withoutVariants.biomes) for (const rule of biome.recipe?.decor ?? []) {
    delete rule.companions;
    delete rule.variants;
  }
  const baseline = composeBiomeTerrain(map, withoutVariants);
  const flower = (item: {key: string}) => item.key.startsWith('plaine/fleurs-des-clairieres/') && item.key.split('/').length === 3;
  assert.deepEqual(expanded.decor.filter(flower).map(item => item.key), baseline.decor.filter(flower).map(item => item.key));
  assert.ok(new Set(expanded.decor.filter(flower).map(item => item.element)).size >= 3);

  const originX = map.originColumn * CHUNK_SIZE, originY = map.originRow * CHUNK_SIZE;
  const at = ({x, y}: {x: number; y: number}) => (Math.floor(y) - originY) * map.width + Math.floor(x) - originX;
  const byKey = new Map(expanded.decor.map(item => [item.key, item]));
  const companions = expanded.decor.filter(item => item.key.split('/').length === 4 && item.x >= originX + 6
    && item.x < originX + map.width - 6 && item.y >= originY + 6 && item.y < originY + map.height - 6);
  assert.ok(companions.some(item => item.key.startsWith('foret/')) && companions.some(item => item.key.startsWith('plaine/')));
  for (const companion of companions) {
    const parent = byKey.get(companion.key.slice(0, companion.key.lastIndexOf('/')));
    assert.ok(parent, companion.key);
    const distance = Math.hypot(parent.x - companion.x, parent.y - companion.y);
    assert.ok(distance >= 2 && distance <= 6, companion.key);
    assert.equal(map.tiles[at(companion)], TILE.grass);
    assert.equal(map.regions[at(companion)], map.regions[at(parent)]);
  }

  const example = companions.find(child => {
    const parent = byKey.get(child.key.slice(0, child.key.lastIndexOf('/')))!;
    return Math.floor(child.x / CHUNK_SIZE) !== Math.floor(parent.x / CHUNK_SIZE)
      || Math.floor(child.y / CHUNK_SIZE) !== Math.floor(parent.y / CHUNK_SIZE);
  });
  assert.ok(example, 'la graine de test doit produire un groupe à cheval sur deux chunks');
  const column = Math.floor(example.x / CHUNK_SIZE), row = Math.floor(example.y / CHUNK_SIZE);
  const isolated = composeBiomeTerrain(generateWorldWindow(column, row, 1, 1, seed, options), bundledTerrainCatalog);
  const owned = ({x, y}: {x: number; y: number}) => Math.floor(x / CHUNK_SIZE) === column && Math.floor(y / CHUNK_SIZE) === row;
  assert.deepEqual(isolated.decor.filter(owned), expanded.decor.filter(owned));
});

test('la Neige raccorde la forêt et ses berges sans obstruer les passages', () => {
  const map = generateWorldWindow(6, 11, 4, 5, 'vent-du-nord', {riverProfile: 'organic'});
  const composed = composeBiomeTerrain(map, bundledTerrainCatalog);
  const elementAt = (id: number) => composed.elements[id - 1];
  const snow = Array.from(map.tiles.keys()).filter(index =>
    map.tiles[index] === TILE.grass && map.biomeGroups[map.biomeGroupAt[index] - 1]?.biomeId === 'neige');
  assert.ok(snow.some(index => elementAt(composed.ground[index])?.element === 'neige-blanche'));
  assert.ok(snow.some(index => elementAt(composed.ground[index])?.element === 'sous-bois'), 'transition sèche avec la forêt');
  assert.ok(snow.some(index => elementAt(composed.patches[index])?.element === 'sol-rocheux-entoure-de-neige'));
  assert.ok(map.bridges.some((bridge, index) => bridge && elementAt(composed.water[index])?.element === 'eau-a-berges-enneigees'));
  for (let index = 0; index < map.tiles.length; index++) {
    if (map.bridges[index] || (map.riverFeatures[index] & RIVER_FEATURE.passage)) {
      assert.equal(composed.blocked[index], map.blocked[index]);
    }
  }
  const tree = composed.decor.find(item => elementAt(item.element).element === 'grand-sapin-enneige');
  assert.ok(tree);
  const definition = elementAt(tree.element).definition;
  const {x, y} = decorPosition(definition, tree);
  assert.equal(decorCoversPoint(definition, tree, {x: x + 2, y: y + 1}), true);
  assert.equal(decorCoversPoint(definition, tree, tree), false);
});

test('les monstres des quatre coins rejoignent le cœur et les services restent accessibles', () => {
  assert.equal(gameTerrain.colony?.right! - gameTerrain.colony?.left!, 2 * CHUNK_SIZE);
  const target = {x: HEART_POSITION.x, y: HEART_POSITION.y + 2};
  const towardHeart = gameNavigation.toward(target);
  for (const zone of monsterSpawnZones(SURVIVAL.spawnCornerInset, SURVIVAL.spawnCornerSize)) {
    const start = {x: (zone.left + zone.right) / 2, y: (zone.top + zone.bottom) / 2};
    const path = towardHeart(start);
    assert.deepEqual(path.at(-1), target);
    for (const [index, step] of path.entries()) assert.equal(gameNavigation.clearPath(path[index - 1] ?? start, step), true);
  }
  for (const service of COLONY_SERVICES) assert.ok(gameNavigation.findPath(target, service.position).length > 0);
});
