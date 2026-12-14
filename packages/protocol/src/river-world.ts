// Coordinates and distances here are in world tiles.
const spacing = 72;
const halfSpacing = spacing / 2;
export const BRIDGE = { none: 0, eastWest: 1, northSouth: 2 } as const;
type Bridge = typeof BRIDGE[keyof typeof BRIDGE];
export const RIVER_FEATURE = { axis: 1, confluence: 2, main: 4, passage: 8, basin: 16 } as const;
export type RiverCell = {water: boolean; bridge: Bridge; region: number; feature?: number; regionWest?: number; regionBand?: number};

function hash(seed: number, x: number, y: number) {
  let value = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77)
    ^ Math.imul(Math.floor(x / 0x100000000), 0x7feb352d) ^ Math.imul(Math.floor(y / 0x100000000), 0x846ca68b);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return (value ^ (value >>> 16)) >>> 0;
}

export function createRiverRandom(seed: string) {
  const key = Array.from(seed).reduce((state, char) => Math.imul(state ^ char.codePointAt(0)!, 16777619), 2166136261);
  return (salt: number, x: number, y: number) => hash(key + salt, x, y) / 0x100000000;
}

function createRiverNoise(random: ReturnType<typeof createRiverRandom>) {
  return (salt: number, axis: number, line: number, interval: number) => {
    const index = Math.floor(axis / interval), t = axis / interval - index;
    const mix = t * t * (3 - 2 * t);
    return (random(salt, index, line) * (1 - mix) + random(salt, index + 1, line) * mix) * 2 - 1;
  };
}

export function createClassicRiverAxis(random: ReturnType<typeof createRiverRandom>, reserveColony: boolean) {
  const noise = createRiverNoise(random);
  return (x: number, river: number) => {
    const nearBase = reserveColony && (river === -1 || river === 0);
    const transition = nearBase ? Math.min(1, Math.max(0, (Math.abs(x) - 70) / 100)) : 1;
    const offset = river < 0 ? -9 : 12;
    const nearColony = nearBase ? Math.max(0, 1 - Math.abs(x - offset) / 52) : 0;
    const bend = river < 0 ? -9 * nearColony * nearColony : 5 * nearColony * nearColony;
    return river * spacing + halfSpacing + bend + noise(10, x, river, 54) * (3 + 12 * transition) + noise(11, x, river, 19);
  };
}

export function createRiverWorld(seed: string, reserveColony: boolean) {
  const random = createRiverRandom(seed);
  const noise = createRiverNoise(random);
  const mainY = createClassicRiverAxis(random, reserveColony);
  const hasChannel = (column: number, band: number) => {
    // The reserve opens onto the middle band on foot. Keep the four corners of the first match dry.
    if (reserveColony && ((band === -1 && column === 0) || ((band === 0 || band === -2) && Math.abs(column) <= 1))) return false;
    if (reserveColony && band === -1 && Math.abs(column) === 1) return true;
    return column % 2 === 0 || random(20, column, band) > .42;
  };
  const channelX = (y: number, column: number, band: number) => {
    const offset = reserveColony && band === -1 && column === 1 ? 8 : 0;
    const bankY = (band + 1) * spacing;
    const tilt = random(24, column, band) < .5 ? -1 : 1;
    const sweep = tilt * 16 * Math.sin((y - bankY) * Math.PI / (spacing * 1.15));
    return column * spacing + offset + (random(21, column, band) - .5) * 24 + sweep + noise(22 + band, y, column, 30) * 8;
  };
  const groundRegion = (band: number, westChannel: number) => Math.floor(random(301, westChannel, band) * 0x100000000) % 0xffffffff + 1;

  return (x: number, y: number): RiverCell => {
    const nearestRiver = Math.round((y - halfSpacing) / spacing);
    const center = mainY(x, nearestRiver);
    const column = Math.floor(x / spacing);
    const crossingX = column * spacing + halfSpacing + Math.round((random(30, column, nearestRiver) - .5) * 12);
    const bankClearance = reserveColony && (nearestRiver === -1 || nearestRiver === 0)
      ? Math.min(1, Math.max(0, (Math.abs(Math.abs(x) - 72) - 7) / 10)) : 1;
    const pool = Math.max(0, noise(15, x, nearestRiver, 41)) * bankClearance;
    const halfWidth = 1.7 + noise(12, x, nearestRiver, 24) * .42 + pool * 1.1;
    const mainSpan = Math.abs(x - crossingX) <= 1;
    const roadY = mainSpan ? mainY(crossingX, nearestRiver) : center;
    const onMainRiver = Math.abs(y - roadY) <= (mainSpan ? Math.min(2, halfWidth) : halfWidth);
    if (onMainRiver) return {water: true, bridge: mainSpan ? BRIDGE.northSouth : BRIDGE.none, region: 0,
      feature: y === Math.round(roadY) ? RIVER_FEATURE.axis | RIVER_FEATURE.main : 0};
    const band = y < roadY ? nearestRiver - 1 : nearestRiver;

    // Channels are confined to the band and run into the main rivers at both ends.
    // The nearest channel to the west also gives this piece of land its stable identity.
    let west = column - 5;
    for (let candidate = column - 4; candidate <= column + 1; candidate++) {
      if (!hasChannel(candidate, band)) continue;
      const crossingY = (band + 1) * spacing + Math.round((random(31, candidate, band) - .5) * 16);
      const spans = Math.abs(y - crossingY) <= 1;
      const channel = channelX(spans ? crossingY : y, candidate, band);
      if (Math.abs(x - channel) <= 1.4 + (spans ? 0 : noise(23 + band, y, candidate, 24) * .4)) {
        return {water: true, bridge: spans ? BRIDGE.eastWest : BRIDGE.none, region: 0,
          feature: x === Math.round(channel) ? RIVER_FEATURE.axis : 0};
      }
      if (channel < x) west = candidate;
    }
    return {water: false, bridge: BRIDGE.none, region: groundRegion(band, west)};
  };
}
