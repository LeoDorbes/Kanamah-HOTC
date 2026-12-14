import { createOrganicRegionGraph, organicRegionKey, type OrganicRegion } from './organic-regions.ts';
import { createRiverRandom } from './river-world.ts';

export const BIOME_NAMES = {plaine: 'Plaine', foret: 'Forêt', desert: 'Désert', neige: 'Neige'} as const;
export type BiomeId = keyof typeof BIOME_NAMES;
export type BiomeGroup = {id: string; biomeId: BiomeId; regions: readonly string[]};

const columnsPerSection = 18;
const bandsPerSection = 7;
const sizes = Array.from({length: 19}, (_, index) => {
  const count = 6 + index;
  return {count, weight: count <= 12 ? .75 / 7 : .25 / 12};
});
const climates = [
  {id: 'plaine', warmth: .55, moisture: .42},
  {id: 'foret', warmth: .49, moisture: .74},
  {id: 'desert', warmth: .85, moisture: .24},
  {id: 'neige', warmth: .16, moisture: .52},
] as const;

function partitionSizes(count: number, draw: (index: number) => number) {
  // Condition the draws on filling the section exactly, without a small group left over.
  const mass = new Float64Array(count + 1);
  mass[0] = 1;
  for (let total = 6; total <= count; total++) {
    for (const size of sizes) if (size.count <= total) mass[total] += size.weight * mass[total - size.count];
  }
  const partition: number[] = [];
  while (count > 0) {
    let roll = draw(partition.length) * mass[count];
    for (const size of sizes) {
      if (size.count > count) break;
      const weight = size.weight * mass[count - size.count];
      if (roll < weight) {
        partition.push(size.count);
        count -= size.count;
        break;
      }
      roll -= weight;
    }
  }
  return partition;
}

type Node = {key: string; x: number; y: number; links: Node[]; group: Group};
type Group = {x: number; y: number; members: Set<Node>};

function remainsConnected(group: Group, leaving: Node, arriving: Node) {
  const queue = [arriving], found = new Set(queue);
  for (const current of queue) {
    for (const next of current.links) {
      if (next === leaving || next.group !== group || found.has(next)) continue;
      found.add(next);
      queue.push(next);
    }
  }
  return found.size === group.members.size;
}

function smoothBorders(nodes: readonly Node[]) {
  const cost = (node: Node, group: Group) => (node.x - group.x) ** 2 + (node.y - group.y) ** 2;
  // Move an irregular boundary by exchanging neighbouring groups' regions.
  // Both regions must be attached to their new group and both sizes stay fixed.
  for (let pass = 0; pass < 3; pass++) {
    for (const node of nodes) {
      const current = node.group;
      let chosen: Node | undefined, bestGain = .12;
      const nearby = new Set(node.links.map(link => link.group));
      nearby.delete(current);
      for (const other of nearby) {
        const gainHere = cost(node, current) - cost(node, other);
        for (const candidate of other.members) {
          const gain = gainHere + cost(candidate, other) - cost(candidate, current);
          if (gain <= bestGain || !candidate.links.some(link => link !== node && link.group === current)
            || !node.links.some(link => link !== candidate && link.group === other)) continue;
          if (!remainsConnected(current, node, candidate) || !remainsConnected(other, candidate, node)) continue;
          chosen = candidate;
          bestGain = gain;
        }
      }
      if (!chosen) continue;
      const other = chosen.group;
      current.members.delete(node);
      other.members.delete(chosen);
      current.members.add(chosen);
      other.members.add(node);
      node.group = other;
      chosen.group = current;
    }
  }
}

export function createBiomeWorld(seed: string, reserveColony: boolean) {
  const random = createRiverRandom(seed);
  const graph = createOrganicRegionGraph(random, reserveColony);
  const byRegion = new Map<string, BiomeGroup>();
  // Without the colony reserve a channel can split the origin between two banks.
  const center = [graph.regionAtColumn(-1, -1), graph.regionAtColumn(0, -1)];
  const startingRegions = new Set(center.flatMap(region => [region, ...graph.neighbours(region)]).map(organicRegionKey));

  function boundary(column: number) {
    return column * columnsPerSection - 8 + 2 * (Math.floor(random(400, column, 0) * 3) - 1);
  }

  function bandOffset(column: number) {
    return column === 0 ? -4 : Math.floor(random(401, column, 0) * bandsPerSection) - bandsPerSection + 1;
  }

  function noise(x: number, y: number, salt: number, period: number) {
    const column = Math.floor(x / period), row = Math.floor(y / period);
    const ease = (value: number) => value * value * (3 - 2 * value);
    const dx = ease(x / period - column), dy = ease(y / period - row);
    const north = random(salt, column, row) * (1 - dx) + random(salt, column + 1, row) * dx;
    const south = random(salt, column, row + 1) * (1 - dx) + random(salt, column + 1, row + 1) * dx;
    return north * (1 - dy) + south * dy;
  }

  function chooseBiomes(groups: readonly Group[]) {
    const assigned = new Map<Group, BiomeId>();
    for (const group of groups) {
      if ([...group.members].some(node => startingRegions.has(node.key))) assigned.set(group, 'plaine');
    }
    for (const group of groups) {
      if (assigned.has(group)) continue;
      const neighbours = new Set<Group>();
      for (const node of group.members) for (const link of node.links) if (link.group !== group) neighbours.add(link.group);
      const warmth = noise(group.x, group.y, 410, 12);
      const moisture = noise(group.x, group.y, 411, 9);
      const borders = [...neighbours].map(other => assigned.get(other));
      let biome: BiomeId = 'plaine', bestCost = Infinity;
      for (const candidate of climates) {
        const climateCost = 2 * (warmth - candidate.warmth) ** 2 + (moisture - candidate.moisture) ** 2;
        const opposed = candidate.id === 'desert' ? 'neige' : candidate.id === 'neige' ? 'desert' : undefined;
        const borderCost = borders.reduce((cost, other) => cost + (other === candidate.id ? .58 : other && other === opposed ? .22 : 0), 0);
        if (climateCost + borderCost < bestCost) {
          biome = candidate.id;
          bestCost = climateCost + borderCost;
        }
      }
      assigned.set(group, biome);
    }
    return assigned;
  }

  function traverseSection(column: number, row: number) {
    const west = boundary(column), east = boundary(column + 1);
    const north = bandOffset(column) + row * bandsPerSection;
    const slabs: {west: number; east: number}[] = [];
    for (let left = west; left < east;) {
      const step = random(402, left, north);
      let right = Math.min(east, left + (step < .25 ? 2 : step < .88 ? 4 : 6));
      if (right === 0 && reserveColony && north <= -1 && north + bandsPerSection > -1) right += 2;
      slabs.push({west: left, east: right});
      left = right;
    }
    const eastwards = random(403, column, row) < .5;
    const southwards = random(404, column, row) < .5;
    if (!eastwards) slabs.reverse();
    const order: OrganicRegion[] = [];
    // Alternate directions at each end. The odd number of bands lets the
    // path leave a slab on the side it will enter the next slab from.
    for (const [index, slab] of slabs.entries()) {
      for (let offset = 0; offset < bandsPerSection; offset++) {
        const south = southwards === (index % 2 === 0);
        const band = north + (south ? offset : bandsPerSection - 1 - offset);
        const regions: OrganicRegion[] = [];
        for (let left = slab.west; left < slab.east;) {
          const region = {west: left, band};
          regions.push(region);
          left = graph.eastOf(region);
        }
        if (eastwards !== (offset % 2 === 0)) regions.reverse();
        order.push(...regions);
      }
    }
    return order;
  }

  function buildSection(column: number, row: number) {
    const addresses = traverseSection(column, row);
    const nodes = new Map<string, Node>();
    const groups: Group[] = [];
    const partition = partitionSizes(addresses.length, index => random(500 + index, column, row));
    let from = 0;
    for (const size of partition) {
      const group: Group = {x: 0, y: 0, members: new Set()};
      for (const region of addresses.slice(from, from + size)) {
        const key = organicRegionKey(region);
        const middle = (region.west + graph.eastOf(region)) / 2;
        const x = middle + (noise(middle, region.band, 405, 4) - .5) * 1.8;
        const y = region.band + (noise(middle, region.band, 406, 4) - .5) * 1.8;
        const node: Node = {key, x, y, links: [], group};
        nodes.set(key, node);
        group.members.add(node);
        group.x += x / size;
        group.y += y / size;
      }
      groups.push(group);
      from += size;
    }
    for (const region of addresses) {
      const node = nodes.get(organicRegionKey(region))!;
      node.links = graph.neighbours(region).flatMap(adjacent => {
        const linked = nodes.get(organicRegionKey(adjacent));
        return linked ? [linked] : [];
      });
    }
    smoothBorders([...nodes.values()]);
    const biomes = chooseBiomes(groups);
    for (const [index, group] of groups.entries()) {
      const regions = [...group.members].map(node => node.key).sort();
      const biome: BiomeGroup = {id: `${column},${row}/${index}`, biomeId: biomes.get(group)!, regions};
      for (const key of regions) byRegion.set(key, biome);
    }
  }

  return (west: number, band: number): BiomeGroup => {
    const key = organicRegionKey({west, band});
    const cached = byRegion.get(key);
    if (cached) return cached;
    let column = Math.floor((west + 8) / columnsPerSection);
    if (west < boundary(column)) column--;
    else if (west >= boundary(column + 1)) column++;
    const row = Math.floor((band - bandOffset(column)) / bandsPerSection);
    buildSection(column, row);
    return byRegion.get(key)!;
  };
}
