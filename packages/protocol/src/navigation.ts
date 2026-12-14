import type { Footprint, Point } from './colony.ts';
import type { Terrain } from './terrain.ts';
import { MAP } from './settings.ts';

const directions = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
const edgeCosts = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];
type Entry<T> = {cell: T; score: number};

class Frontier<T = number> {
  private readonly entries: Entry<T>[] = [];

  push(entry: Entry<T>) {
    let index = this.entries.length;
    this.entries.push(entry);
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.entries[parent].score <= entry.score) break;
      this.entries[index] = this.entries[parent];
      index = parent;
    }
    this.entries[index] = entry;
  }

  pop(): Entry<T> | undefined {
    const first = this.entries[0];
    const last = this.entries.pop();
    if (!last || !this.entries.length) return first;
    let index = 0;
    while (index * 2 + 1 < this.entries.length) {
      let child = index * 2 + 1;
      if (child + 1 < this.entries.length && this.entries[child + 1].score < this.entries[child].score) child++;
      if (this.entries[child].score >= last.score) break;
      this.entries[index] = this.entries[child];
      index = child;
    }
    this.entries[index] = last;
    return first;
  }
}

function intersects(from: Point, to: Point, rect: Footprint): boolean {
  const dx = to.x - from.x, dy = to.y - from.y;
  if ((!dx && (from.x < rect.left || from.x > rect.right)) || (!dy && (from.y < rect.top || from.y > rect.bottom))) return false;
  const minX = dx ? ((dx < 0 ? rect.right : rect.left) - from.x) / dx : -Infinity;
  const maxX = dx ? ((dx < 0 ? rect.left : rect.right) - from.x) / dx : Infinity;
  const minY = dy ? ((dy < 0 ? rect.bottom : rect.top) - from.y) / dy : -Infinity;
  const maxY = dy ? ((dy < 0 ? rect.top : rect.bottom) - from.y) / dy : Infinity;
  return Math.max(0, minX, minY) <= Math.min(1, maxX, maxY);
}

export function createWorldNavigation(blocked: (x: number, y: number) => boolean, obstacles: Footprint[]) {
  const radius = MAP.bodyRadius;
  const obstacleBetween = (a: Point, b: Point) => obstacles.some(rect => intersects(a, b, rect));
  const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const key = ({x, y}: Point) => `${x},${y}`;
  const center = (x: number, y: number) => ({x: x + .5, y: y + .5});
  const tileBox = (x: number, y: number) => ({left: x - radius, right: x + 1 + radius, top: y - radius, bottom: y + 1 + radius});

  function walkable(x: number, y: number) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    for (let j = Math.ceil(y - 1 - radius); j <= Math.floor(y + radius); j++) {
      for (let i = Math.ceil(x - 1 - radius); i <= Math.floor(x + radius); i++) if (blocked(i, j)) return false;
    }
    return !obstacleBetween({x, y}, {x, y});
  }

  function clearPath(from: Point, to: Point) {
    if (!walkable(to.x, to.y) || obstacleBetween(from, to)) return false;
    const steps = Math.max(1, Math.ceil(length(from, to) / .64));
    let lastX = Infinity, lastY = Infinity;
    for (let i = 0; i <= steps; i++) {
      const x = Math.floor(from.x + (to.x - from.x) * i / steps);
      const y = Math.floor(from.y + (to.y - from.y) * i / steps);
      if (x === lastX && y === lastY) continue;
      lastX = x;
      lastY = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (blocked(x + dx, y + dy) && intersects(from, to, tileBox(x + dx, y + dy))) return false;
      }
    }
    return true;
  }

  type Node = Point & {cost: number; previous?: Node};
  function anchors(point: Point) {
    const result: Point[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cell = center(Math.floor(point.x) + dx, Math.floor(point.y) + dy);
      if (clearPath(point, cell)) result.push(cell);
    }
    return result;
  }

  function findPath(from: Point, to: Point, budget = 32_000) {
    if (clearPath(from, to)) return [to];
    if (!walkable(from.x, from.y) || !walkable(to.x, to.y)) return [];
    const ends = new Set(anchors(to).map(key));
    if (!ends.size) return [];
    const frontier = new Frontier<Node>();
    const nodes = new Map<string, Node>();
    const accessible = new Map<string, boolean>();
    function open(x: number, y: number) {
      const id = key({x, y});
      const cached = accessible.get(id);
      if (cached !== undefined) return cached;
      const available = walkable(x, y);
      accessible.set(id, available);
      return available;
    }
    function push(node: Node) {
      const id = key(node);
      if ((nodes.get(id)?.cost ?? Infinity) <= node.cost) return;
      nodes.set(id, node);
      frontier.push({cell: node, score: node.cost + length(node, to)});
    }
    for (const point of anchors(from)) push({...point, cost: length(from, point)});
    for (let visited = 0; visited < budget; visited++) {
      const next = frontier.pop();
      if (!next) break;
      const node = next.cell, id = key(node);
      if (nodes.get(id) !== node) continue;
      if (ends.has(id)) {
        const path: Point[] = [];
        for (let current: Node | undefined = node; current; current = current.previous) {
          const previous = current.previous;
          const last = path.at(-1) ?? to;
          if (!previous || (last.x - current.x) * (current.y - previous.y) !== (last.y - current.y) * (current.x - previous.x)) {
            path.push({x: current.x, y: current.y});
          }
        }
        path.reverse().push(to);
        return path;
      }
      for (const [index, [dx, dy]] of directions.entries()) {
        const x = node.x + dx, y = node.y + dy;
        if (!open(x, y) || (dx && dy && (!open(x, node.y) || !open(node.x, y))) || obstacleBetween(node, {x, y})) continue;
        push({x, y, cost: node.cost + edgeCosts[index], previous: node});
      }
    }
    return [];
  }
  return {walkable, clearPath, findPath};
}

export function createNavigation(map: Terrain, obstacles: Footprint[] = []) {
  const {width, height, blocked} = map;
  const radius = MAP.bodyRadius;
  const edge = MAP.border + radius;
  const solids = new Uint8Array(blocked.length);
  const links = new Int16Array(blocked.length).fill(-1);
  const inside = (x: number, y: number) => x >= edge && y >= edge && x <= width - edge && y <= height - edge;
  const center = (cell: number): Point => ({x: cell % width + .5, y: Math.floor(cell / width) + .5});
  const tileBox = (x: number, y: number) => ({left: x - radius, right: x + 1 + radius, top: y - radius, bottom: y + 1 + radius});
  const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const extraCollision = (a: Point, b: Point) => obstacles.some(rect => intersects(a, b, rect));

  function walkable(x: number, y: number) {
    if (!inside(x, y)) return false;
    // The map border is handled by the continuous bound above.
    for (let j = Math.max(MAP.border, Math.ceil(y - 1 - radius)); j <= Math.min(height - 1 - MAP.border, Math.floor(y + radius)); j++) {
      for (let i = Math.max(MAP.border, Math.ceil(x - 1 - radius)); i <= Math.min(width - 1 - MAP.border, Math.floor(x + radius)); i++) {
        if (blocked[j * width + i]) return false;
      }
    }
    return !obstacles.some(rect => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
  }

  function clearPath(from: Point, to: Point) {
    if (!inside(from.x, from.y) || !walkable(to.x, to.y) || extraCollision(from, to)) return false;
    const steps = Math.max(1, Math.ceil(length(from, to) / .64));
    let lastX = -1, lastY = -1;
    for (let step = 0; step <= steps; step++) {
      const x = Math.floor(from.x + (to.x - from.x) * step / steps);
      const y = Math.floor(from.y + (to.y - from.y) * step / steps);
      if (x === lastX && y === lastY) continue;
      lastX = x;
      lastY = y;
      // Check exact intersections with the neighbouring cells of each sample.
      for (let j = Math.max(MAP.border, y - 1); j <= Math.min(height - 1 - MAP.border, y + 1); j++) {
        for (let i = Math.max(MAP.border, x - 1); i <= Math.min(width - 1 - MAP.border, x + 1); i++) {
          if (blocked[j * width + i] && intersects(from, to, tileBox(i, j))) return false;
        }
      }
    }
    return true;
  }

  for (let cell = 0; cell < blocked.length; cell++) {
    const point = center(cell);
    solids[cell] = Number(!walkable(point.x, point.y));
  }

  function neighbours(cell: number) {
    if (links[cell] >= 0) return links[cell];
    const from = center(cell);
    let mask = 0;
    for (const [direction, [dx, dy]] of directions.entries()) {
      const to = {x: from.x + dx, y: from.y + dy};
      const offset = dy * width + dx;
      if (solids[cell + offset] !== 0 || !inside(to.x, to.y)) continue;
      if (dx && dy && (solids[cell + dx] || solids[cell + dy * width])) continue;
      if (!extraCollision(from, to)) mask |= 1 << direction;
    }
    links[cell] = mask;
    return mask;
  }

  function anchor(point: Point) {
    if (!walkable(point.x, point.y)) return [];
    const anchors: number[] = [];
    const x = Math.floor(point.x), y = Math.floor(point.y);
    for (let j = y - 1; j <= y + 1; j++) {
      for (let i = x - 1; i <= x + 1; i++) {
        const cell = j * width + i;
        if (solids[cell] === 0 && clearPath(point, center(cell))) anchors.push(cell);
      }
    }
    return anchors;
  }

  function search(destination: Point, start?: Point) {
    const cost = new Float64Array(blocked.length).fill(Infinity);
    const previous = new Int32Array(blocked.length).fill(-1);
    const queue = new Frontier();
    const starts = start && new Set(anchor(start));
    const estimate = start ? (cell: number) => length(center(cell), start) : () => 0;
    for (const cell of anchor(destination)) {
      cost[cell] = length(destination, center(cell));
      queue.push({cell, score: cost[cell] + estimate(cell)});
    }
    let found = -1, best = Infinity;
    while (true) {
      const next = queue.pop();
      if (!next || next.score >= best) break;
      const {cell, score} = next;
      if (score > cost[cell] + estimate(cell)) continue;
      if (start && starts?.has(cell)) {
        const total = cost[cell] + length(start, center(cell));
        if (total < best) { best = total; found = cell; }
      }
      const mask = neighbours(cell);
      for (const [direction, [dx, dy]] of directions.entries()) {
        if (!(mask & (1 << direction))) continue;
        const nearby = cell + dy * width + dx;
        const total = cost[cell] + edgeCosts[direction];
        if (total >= cost[nearby]) continue;
        cost[nearby] = total;
        previous[nearby] = cell;
        queue.push({cell: nearby, score: total + estimate(nearby)});
      }
    }
    return {cost, previous, found};
  }

  function trace(from: Point, to: Point, first: number, previous: Int32Array) {
    if (first < 0) return [];
    const steps: Point[] = [];
    let lastDirection = 0;
    for (let cell = first; cell >= 0; cell = previous[cell]) {
      const direction = previous[cell] - cell;
      if (lastDirection !== direction && cell !== first) steps.push(center(cell));
      lastDirection = direction;
    }
    const firstPoint = center(first);
    if (length(from, firstPoint) > 0) steps.unshift(firstPoint);
    const last = steps.at(-1);
    if (!last || length(last, to) > 0) steps.push(to);
    return steps;
  }

  function findPath(from: Point, to: Point) {
    if (clearPath(from, to)) return [to];
    if (!walkable(from.x, from.y) || !walkable(to.x, to.y)) return [];
    const {found, previous} = search(to, from);
    const path = trace(from, to, found, previous);
    // Replace segments by straight lines when their full clearance permits it.
    const smooth: Point[] = [];
    let current = from;
    for (let i = 0; i < path.length; ) {
      let farthest = path.length - 1;
      while (farthest > i && !clearPath(current, path[farthest])) farthest--;
      current = path[farthest];
      smooth.push(current);
      i = farthest + 1;
    }
    return smooth;
  }

  function toward(to: Point) {
    const {cost, previous} = search(to);
    return (from: Point) => {
      if (clearPath(from, to)) return [to];
      let first = -1, best = Infinity;
      for (const cell of anchor(from)) {
        const total = length(from, center(cell)) + cost[cell];
        if (total < best) { best = total; first = cell; }
      }
      return trace(from, to, first, previous);
    };
  }

  return {walkable, clearPath, findPath, toward};
}
