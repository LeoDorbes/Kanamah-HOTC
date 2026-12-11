import { WALKING_OBSTACLES, distance, walkable, type Point } from '@kanamah/protocol';

// Test the whole segment against the expanded collision rectangles.
export function clearPath(from: Point, to: Point): boolean {
  if (!walkable(to.x, to.y)) return false;
  return !WALKING_OBSTACLES.some(rect => {
    let enter = 0;
    let exit = 1;
    for (const [start, end, lower, upper] of [
      [from.x, to.x, rect.left, rect.right],
      [from.y, to.y, rect.top, rect.bottom],
    ]) {
      const delta = end - start;
      if (delta === 0) {
        if (start < lower || start > upper) return false;
        continue;
      }
      const first = (lower - start) / delta;
      const second = (upper - start) / delta;
      enter = Math.max(enter, Math.min(first, second));
      exit = Math.min(exit, Math.max(first, second));
      if (enter > exit) return false;
    }
    return true;
  });
}

// The terrain is static. Cache sight lines between the obstacle corners once.
const gap = 0.01;
const corners = WALKING_OBSTACLES.flatMap(({left, right, top, bottom}) => [
  {x: left - gap, y: top - gap}, {x: right + gap, y: top - gap},
  {x: left - gap, y: bottom + gap}, {x: right + gap, y: bottom + gap},
]).filter(point => walkable(point.x, point.y));
const edges = corners.map((from, index) => corners.flatMap((to, next) => (
  index !== next && clearPath(from, to) ? [{next, cost: distance(from, to)}] : []
)));

export function findPath(from: Point, destination: Point): Point[] {
  if (clearPath(from, destination)) return [destination];

  const remaining = new Set(corners.keys());
  const costs = corners.map(point => clearPath(from, point) ? distance(from, point) : Infinity);
  const parents = corners.map(() => -1);
  const canFinish = corners.map(point => clearPath(point, destination));
  let bestCost = Infinity;
  let last = -1;

  while (remaining.size) {
    let current = -1;
    let currentCost = bestCost;
    for (const index of remaining) {
      if (costs[index] < currentCost) {
        current = index;
        currentCost = costs[index];
      }
    }
    if (current === -1) break;
    remaining.delete(current);

    const finishCost = currentCost + distance(corners[current], destination);
    if (canFinish[current] && finishCost < bestCost) {
      bestCost = finishCost;
      last = current;
    }
    for (const { next, cost } of edges[current]) {
      if (currentCost + cost < costs[next]) {
        costs[next] = currentCost + cost;
        parents[next] = current;
      }
    }
  }

  if (last === -1) return [];
  const path = [destination];
  for (let index = last; index !== -1; index = parents[index]) path.push(corners[index]);
  return path.reverse();
}

export function followPath(position: Point, path: Point[], budget: number): void {
  while (path.length && budget > 0) {
    const next = path[0];
    const length = distance(position, next);
    if (length <= budget) {
      position.x = next.x;
      position.y = next.y;
      path.shift();
      budget -= length;
    } else {
      position.x += (next.x - position.x) * budget / length;
      position.y += (next.y - position.y) * budget / length;
      return;
    }
  }
}

export function steer(position: Point, direction: Point, budget: number): void {
  const length = Math.hypot(direction.x, direction.y);
  if (length === 0 || budget <= 0) return;
  const x = position.x + direction.x * budget / length;
  const y = position.y + direction.y * budget / length;
  if (clearPath(position, {x, y})) {
    Object.assign(position, {x, y});
  } else {
    // Keep a free axis when walking diagonally into an obstacle.
    if (clearPath(position, {x, y: position.y})) position.x = x;
    if (clearPath(position, {x: position.x, y})) position.y = y;
  }
}
