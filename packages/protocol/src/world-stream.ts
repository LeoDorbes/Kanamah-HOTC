import { z } from 'zod';
import type { DecorPlacement, ComposedElement } from './biome-composition.ts';
import type { TileAnimation } from './terrain-catalog.ts';
import { CHUNK_SIZE } from './terrain.ts';

export const VIEW_CHUNK_RADIUS = 3;
export const MINIMAP_COLUMNS = 7;
export const MINIMAP_ROWS = 5;
export const DISCOVERY_RADIUS = 8;
export const WORLD_MOVE_RANGE = CHUNK_SIZE * 4;
export const WORLD_MAP_MAX_CHUNKS = 192;
export const WORLD_MAP_PROTOCOL = 1;
export type ChunkCoordinates = {column: number; row: number};
export const chunkKey = ({column, row}: ChunkCoordinates) => `${column},${row}`;
export const chunkAt = (x: number, y: number): ChunkCoordinates =>
  ({column: Math.floor(x / CHUNK_SIZE), row: Math.floor(y / CHUNK_SIZE)});
export const cellInChunk = (x: number, y: number) => {
  const {column, row} = chunkAt(x, y);
  return (Math.floor(y) - row * CHUNK_SIZE) * CHUNK_SIZE + Math.floor(x) - column * CHUNK_SIZE;
};

export function minimapWindow(x: number, y: number) {
  const center = chunkAt(x, y);
  return {column: center.column - Math.floor(MINIMAP_COLUMNS / 2), row: center.row - Math.floor(MINIMAP_ROWS / 2)};
}

export interface StreamManifest {
  release: string;
  generator: string;
  worldMapProtocol?: number;
  elements: ComposedElement[];
  sheets: Record<string, {file: string; animation?: TileAnimation}>;
}

export interface StreamChunk extends ChunkCoordinates {
  tiles: number[];
  bridges: number[];
  halo: number[];
  bridgeHalo: number[];
  ground: number[];
  patches: number[];
  patchMasks: number[];
  water: number[];
  decor: DecorPlacement[];
}

export interface DiscoveredChunk extends ChunkCoordinates {
  colors: number[];
}

const requestId = z.number().int().positive();
const coordinate = z.number().int().min(-1e12).max(1e12);
const size = z.number().int().min(1).max(WORLD_MAP_MAX_CHUNKS);
export const worldMapRequestSchema = z.discriminatedUnion('type', [
  z.object({type: z.literal('view'), id: requestId, column: coordinate, row: coordinate, columns: size, rows: size}).strict(),
  z.object({type: z.literal('close'), id: requestId}).strict(),
]);
export type WorldMapRequest = z.infer<typeof worldMapRequestSchema>;
export type WorldMapArea = Omit<Extract<WorldMapRequest, {type: 'view'}>, 'type' | 'id'>;

export interface WorldMapPage {
  id: number;
  done: boolean;
  chunks: (ChunkCoordinates & {runs: number[]})[];
}

export function discoveryRuns(colors: readonly number[]) {
  const runs: number[] = [];
  for (let start = 0; start < colors.length; ) {
    let end = start + 1;
    while (end < colors.length && colors[end] === colors[start]) end++;
    runs.push(end - start, colors[start]);
    start = end;
  }
  return runs;
}

export function discoveryColors(runs: readonly number[]) {
  const colors = new Array<number>(CHUNK_SIZE ** 2).fill(0);
  let start = 0;
  for (let i = 0; i + 1 < runs.length && start < colors.length; i += 2) {
    const end = Math.min(colors.length, start + runs[i]);
    colors.fill(runs[i + 1], start, end);
    start = end;
  }
  return colors;
}
