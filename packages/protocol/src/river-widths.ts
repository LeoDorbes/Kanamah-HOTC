import { ORGANIC_REACH } from './organic-regions.ts';

const blockLength = 16 * ORGANIC_REACH;
const minLength = 2 * ORGANIC_REACH;
const maxLength = 6 * ORGANIC_REACH;
const transition = ORGANIC_REACH / 3;
type Reach = {start: number; end: number; width: number};

export function createRiverWidths(random: (salt: number, x: number, y: number) => number, salt: number) {
  const lines = new Map<number, Map<number, Reach[]>>();

  function reachesAt(axis: number, line: number) {
    let blocks = lines.get(line);
    if (!blocks) { blocks = new Map(); lines.set(line, blocks); }
    const phase = Math.floor(random(salt, line, 0) * blockLength);
    const block = Math.floor((axis - phase) / blockLength);
    const cached = blocks.get(block);
    if (cached) return cached;

    const reaches: Reach[] = [];
    let start = block * blockLength + phase;
    const end = start + blockLength;
    while (start < end) {
      const remaining = end - start;
      const limit = Math.min(maxLength, remaining - minLength);
      const index = reaches.length;
      const length = remaining <= maxLength ? remaining
        : minLength + Math.floor(random(salt + 1 + index, block, line) * (limit - minLength + 1));
      const width = 3 + Math.floor(random(salt + 16 + index, block, line) * 13);
      reaches.push({start, end: start + length, width});
      start += length;
    }
    blocks.set(block, reaches);
    return reaches;
  }

  function interpolate(left: number, right: number, distanceFromBoundary: number) {
    const t = (distanceFromBoundary + transition) / (2 * transition);
    return left + (right - left) * t * t * (3 - 2 * t);
  }

  return (axis: number, line: number) => {
    const reaches = reachesAt(axis, line);
    const index = reaches.findIndex(reach => axis < reach.end);
    const {start, end, width} = reaches[index];
    if (axis - start < transition) {
      const before = reaches[index - 1] ?? reachesAt(start - 1, line).at(-1)!;
      return interpolate(before.width, width, axis - start);
    }
    if (end - axis <= transition) {
      const after = reaches[index + 1] ?? reachesAt(end, line)[0];
      return interpolate(width, after.width, axis - end);
    }
    return width;
  };
}
