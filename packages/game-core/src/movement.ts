import { distance, gameNavigation, type Point } from '@kanamah/protocol';

export const { clearPath, findPath } = gameNavigation;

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

export function steer(position: Point, direction: Point, budget: number, canCross = clearPath): void {
  const length = Math.hypot(direction.x, direction.y);
  if (length === 0 || budget <= 0) return;
  const x = position.x + direction.x * budget / length;
  const y = position.y + direction.y * budget / length;
  if (canCross(position, {x, y})) {
    Object.assign(position, {x, y});
  } else {
    // Keep a free axis when walking diagonally into an obstacle.
    if (canCross(position, {x, y: position.y})) position.x = x;
    if (canCross(position, {x: position.x, y})) position.y = y;
  }
}
