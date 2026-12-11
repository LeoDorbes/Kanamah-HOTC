const framesPerDirection = 4;
const stepFrameMs = 150;

export function characterFrame(row: number, walkTimeMs?: number): number {
  // The atlas starts each row with the standing pose; column 1 is a step.
  const column = walkTimeMs === undefined ? 0 : Math.floor(walkTimeMs / stepFrameMs) % framesPerDirection;
  return row * framesPerDirection + column;
}
