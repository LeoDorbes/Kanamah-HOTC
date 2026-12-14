import { BRIDGE, RIVER_FEATURE, createClassicRiverAxis, createRiverRandom, type RiverCell } from './river-world.ts';
import { createOrganicRegionGraph, ORGANIC_REACH as reach } from './organic-regions.ts';
import { createRiverWidths } from './river-widths.ts';

const halfReach = reach / 2;
const bridgeChance = .4;
const basinChance = .35;
const maxWaterWidth = 15;
const riverPassageSalt = 131;
const channelPassageSalt = 134;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const swellAt = (distance: number) => (1 - Math.min(1, distance * distance)) ** 2;

function riverBanks(center: number, before: number, after: number, width: number, offset: number, lower: number, upper: number) {
  // Adjacent cross sections share three cells at their midpoint, even where the axis bends.
  const axis = Math.round(center);
  const previousJoin = Math.round((center + before) / 2), nextJoin = Math.round((center + after) / 2);
  const coreFirst = Math.min(axis, previousJoin, nextJoin) - 1;
  const coreLast = Math.max(axis, previousJoin, nextJoin) + 1;
  const tiles = clamp(Math.round(width), coreLast - coreFirst + 1, maxWaterWidth);
  const first = clamp(Math.round(center + offset - (tiles - 1) / 2), Math.max(lower, coreLast - tiles + 1),
    Math.min(coreFirst, upper - tiles + 1));
  return {first, last: first + tiles - 1};
}

function bridgeApproach(axis: number, crossing: number, centerAt: (axis: number) => number) {
  const distance = Math.abs(axis - crossing);
  const center = centerAt(axis);
  return distance >= 13 ? center : lerp(centerAt(crossing), center, ease(clamp((distance - 1) / 12, 0, 1)));
}

export function createOrganicRiverWorld(seed: string, reserveColony: boolean) {
  const random = createRiverRandom(seed);
  const mainWidthAt = createRiverWidths(random, 150);
  const channelWidthAt = createRiverWidths(random, 250);
  const {hasChannel, regionAtColumn} = createOrganicRegionGraph(random, reserveColony);
  const classicAxis = createClassicRiverAxis(random, reserveColony);
  const noise = (axis: number, line: number, salt: number, period: number) => {
    const index = Math.floor(axis / period);
    return lerp(random(salt, index, line), random(salt, index + 1, line), ease(axis / period - index)) * 2 - 1;
  };

  // Sample an irregularly spaced Hermite curve. A knot and its tangent depend
  // only on that knot and its neighbours, so a separate window sees the same curve.
  const meander = (axis: number, line: number, salt: number, spacing: number) => {
    const station = (index: number) => index * spacing + (random(salt, index, line) - .5) * spacing * .63;
    const height = (index: number) => random(salt + 1, index, line) * 2 - 1;
    let index = Math.floor(axis / spacing);
    if (axis < station(index)) index--;
    if (axis >= station(index + 1)) index++;
    const left = station(index), right = station(index + 1), span = right - left;
    const a = height(index), b = height(index + 1);
    const incoming = (b - height(index - 1)) * span / (right - station(index - 1));
    const outgoing = (height(index + 2) - a) * span / (station(index + 2) - left);
    const t = (axis - left) / span, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * incoming
      + (-2 * t3 + 3 * t2) * b + (t3 - t2) * outgoing;
  };

  function crossingX(column: number, river: number) {
    return column * reach + halfReach + Math.round((random(30, column, river) - .5) * 12);
  }

  const usesBridge = (column: number, line: number, salt: number) => random(salt, column, line) < bridgeChance;

  function passageAt(axis: number, center: number, section: number, line: number, salt: number) {
    const distance = Math.abs(axis - center);
    if (usesBridge(section, line, salt)) {
      return {bridge: distance <= 1, dry: false, bankScale: 1};
    }
    const side = axis < center ? salt + 1 : salt + 2;
    const dryReach = 2 + Math.floor(random(side, section, line) * 5);
    const edgeDistance = distance - dryReach;
    // Keep the underlying width in the gap so it can be closed in the workshop.
    const bankScale = edgeDistance <= 0 ? 1 : ease(clamp((edgeDistance - 1) / 8, 0, 1));
    return {bridge: false, dry: edgeDistance <= 0, bankScale};
  }

  function rawMain(x: number, river: number) {
    const adjacent = reserveColony && (river === -1 || river === 0);
    const freedom = adjacent ? lerp(.62, 1, ease(clamp((Math.abs(x) - 25) / 140, 0, 1))) : 1;
    const drift = noise(x, 0, 100, 103) * 11;
    const bend = meander(x, river, 103, 27) * 18 + meander(x, river, 105, 12) * 2.4;
    let offset = 26 * Math.tanh((drift + bend) * freedom / 26);
    if (adjacent && Math.abs(x) < 44) {
      const colonyCourse = .55 * offset + (river < 0 ? -6 : 6);
      offset = lerp(colonyCourse, offset, ease(clamp((Math.abs(x) - 21) / 23, 0, 1)));
    }
    return river * reach + halfReach + offset;
  }

  function mainCourse(x: number, river: number) {
    const target = rawMain(x, river) * (6 / 16) + (rawMain(x - 3, river) + rawMain(x + 3, river)) / 4
      + (rawMain(x - 6, river) + rawMain(x + 6, river)) / 16;
    if (seed === 'riviere-atelier' && river === 0 && x >= -24 && x <= 71) {
      // The workshop reference shares its endpoints with the classic profile.
      const distance = Math.min(Math.abs(x), Math.abs(x - 47));
      return lerp(classicAxis(x, river), target, ease(clamp(distance / 24, 0, 1)));
    }
    return target;
  }

  const mainCenters = new Map<number, Map<number, number>>();
  function mainCenter(x: number, river: number) {
    let line = mainCenters.get(river);
    if (!line) { line = new Map(); mainCenters.set(river, line); }
    const previous = line.get(x);
    if (previous !== undefined) return previous;
    const column = Math.floor(x / reach);
    const center = usesBridge(column, river, riverPassageSalt)
      ? bridgeApproach(x, crossingX(column, river), at => mainCourse(at, river)) : mainCourse(x, river);
    line.set(x, center);
    return center;
  }

  type CrossSection = ReturnType<typeof riverBanks> & {center: number; dry: boolean; bridge: boolean};
  type MainSection = CrossSection & {basinCenter: boolean};
  const mainProfiles = new Map<number, Map<number, MainSection>>();
  const bankOffset = (axis: number, line: number, salt: number, width: number) => (width - 3) * .16 * noise(axis, line, salt, 27);

  function mainProfile(x: number, river: number) {
    let line = mainProfiles.get(river);
    if (!line) { line = new Map(); mainProfiles.set(river, line); }
    const previous = line.get(x);
    if (previous) return previous;
    const center = mainCenter(x, river);
    const column = Math.floor(x / reach);
    const {bridge, dry, bankScale} = passageAt(x, crossingX(column, river), column, river, riverPassageSalt);
    const before = mainCenter(x - 1, river), after = mainCenter(x + 1, river);
    const basin = confluenceBasin(river, Math.round(x / reach));
    const distance = basin ? (x - basin.center) / (x < basin.center ? basin.west : basin.east) : 1;
    const basinSwell = swellAt(distance);
    const north = basinSwell * (basin?.north ?? 0), south = basinSwell * (basin?.south ?? 0);
    const width = lerp(3, Math.min(maxWaterWidth, mainWidthAt(x, river) + north + south), bankScale);
    const offset = bankOffset(x, river, 109, width) + (south - north) * .5 * bankScale;
    const colonyClearance = reserveColony ? ease(clamp((Math.abs(x) - 24) / 16, 0, 1)) : 1;
    // Keep room for the dry approaches between neighbouring main rivers.
    const lower = river * reach + 7, upper = (river + 1) * reach - 7;
    const safeLower = river === 0 ? Math.ceil(lerp(24, lower, colonyClearance)) : lower;
    const safeUpper = river === -1 ? Math.floor(lerp(-25, upper, colonyClearance)) : upper;
    const profile = {...riverBanks(center, before, after, width, offset, safeLower, safeUpper), center, bridge, dry,
      basinCenter: basin?.center === x};
    line.set(x, profile);
    return profile;
  }

  type Channel = CrossSection & {column: number};
  const channelRows = new Map<number, Map<number, Map<number, Channel>>>();
  function channelCourse(y: number, column: number) {
    // Consecutive bands on the same column sample a single north–south course.
    const drift = noise(y, column, 115, 93) * 9;
    const amplitude = lerp(12, 21, random(21, column, 0));
    const bends = meander(y, column, 116, 35) * amplitude + meander(y, column, 120, 17) * 3.8;
    return column * reach + 19 * Math.tanh((drift + bends) / 19);
  }

  function channelAt(y: number, band: number, column: number) {
    let bandRows = channelRows.get(band);
    if (!bandRows) { bandRows = new Map(); channelRows.set(band, bandRows); }
    let row = bandRows.get(y);
    if (!row) { row = new Map(); bandRows.set(y, row); }
    const old = row.get(column);
    if (old) return old;
    const middle = (band + 1) * reach;
    const crossingY = middle + Math.round((random(31, column, band) - .5) * 10);
    const {bridge, dry, bankScale} = passageAt(y, crossingY, column, band, channelPassageSalt);
    const course = (at: number) => channelCourse(at, column);
    const centerAt = usesBridge(column, band, channelPassageSalt)
      ? (at: number) => bridgeApproach(at, crossingY, course) : course;
    const center = centerAt(y);
    const before = centerAt(y - 1), after = centerAt(y + 1);
    const width = lerp(3, channelWidthAt(y, column), bankScale);
    const offset = bankOffset(y, column, 166, width);
    // Leave room either side of the channel for the crossings of the main rivers.
    const nominal = column * reach, clearance = halfReach - 8;
    const channel = {...riverBanks(center, before, after, width, offset, nominal - clearance, nominal + clearance),
      column, center, bridge, dry};
    row.set(column, channel);
    return channel;
  }

  type Basin = {center: number; west: number; east: number; north: number; south: number};
  const basins = new Map<number, Map<number, Basin | null>>();
  function channelMouth(river: number, band: number, column: number) {
    // Find where the channel meets the river axis before expanding either bank.
    let low = column * reach - 29, high = column * reach + 29;
    while (low < high) {
      const x = low + Math.floor((high - low) / 2);
      const channel = channelAt(Math.round(mainCenter(x, river)), band, column);
      if (x < channel.center) low = x + 1;
      else high = x;
    }
    return low;
  }

  function confluenceBasin(river: number, column: number) {
    let line = basins.get(river);
    if (!line) { line = new Map(); basins.set(river, line); }
    const previous = line.get(column);
    if (previous !== undefined) return previous;

    let basin: Basin | null = null;
    const byColony = reserveColony && column === 0 && (river === -1 || river === 0);
    if (!byColony && random(140, column, river) < basinChance) {
      const bands = random(142, column, river) < .5 ? [river - 1, river] : [river, river - 1];
      for (const band of bands) {
        if (!hasChannel(column, band)) continue;
        const junction = channelMouth(river, band, column);
        const crossing = crossingX(Math.floor(junction / reach), river);
        const channel = channelAt(Math.round(mainCenter(junction, river)), band, column);
        if (Math.abs(junction - crossing) < 11 || channel.dry || junction < channel.first || junction > channel.last) continue;
        basin = {
          center: junction,
          west: 8 + random(143, column, river) * 4,
          east: 8 + random(144, column, river) * 4,
          north: 2 + random(145, column, river) * 2 + (band < river ? 2 : 0),
          south: 2 + random(146, column, river) * 2 + (band === river ? 2 : 0)
        };
        break;
      }
    }
    line.set(column, basin);
    return basin;
  }

  function isConfluence(x: number, y: number, river: number) {
    const column = Math.round(x / reach);
    for (const band of [river - 1, river]) {
      if (!hasChannel(column, band)) continue;
      const channel = channelAt(y, band, column);
      if (!channel.dry && x >= channel.first && x <= channel.last) return true;
    }
    return false;
  }

  return (x: number, y: number): RiverCell => {
    const river = Math.round((y - halfReach) / reach);
    const main = mainProfile(x, river);
    const offset = y - main.center;
    let feature = 0;
    if (y >= main.first && y <= main.last) {
      if (y === Math.round(main.center)) feature = RIVER_FEATURE.axis | RIVER_FEATURE.main;
      if (!main.dry) {
        if (feature && isConfluence(x, y, river)) feature |= RIVER_FEATURE.confluence;
        if (feature && main.basinCenter) feature |= RIVER_FEATURE.basin;
        return {water: true, bridge: main.bridge ? BRIDGE.northSouth : BRIDGE.none, region: 0, feature};
      }
      feature |= RIVER_FEATURE.passage;
    }
    const band = offset < 0 ? river - 1 : river;
    const column = Math.floor(x / reach);
    let west = regionAtColumn(column - 1, band).west;
    for (let candidate = column; candidate <= column + 1; candidate++) {
      if (!hasChannel(candidate, band)) continue;
      const channel = channelAt(y, band, candidate);
      const lateral = x - channel.center;
      if (x >= channel.first && x <= channel.last) {
        const axis = x === Math.round(channel.center) ? RIVER_FEATURE.axis : 0;
        if (!channel.dry) return {water: true, bridge: channel.bridge ? BRIDGE.eastWest : BRIDGE.none, region: 0, feature: axis};
        feature |= RIVER_FEATURE.passage | axis;
      }
      if (lateral > 0) west = channel.column;
    }
    return {water: false, bridge: BRIDGE.none, region: Math.floor(random(301, west, band) * 0xffffffff) + 1,
      regionWest: west, regionBand: band, feature};
  };
}
