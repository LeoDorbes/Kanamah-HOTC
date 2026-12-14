import type { Client } from 'colyseus';
import {
  HEART_POSITION, MINIMAP_COLUMNS, MINIMAP_ROWS, VIEW_CHUNK_RADIUS, WORLD_MAP_PROTOCOL, chunkAt, chunkKey, discoveryRuns, minimapWindow,
  type ChunkCoordinates, type Point, type StreamChunk, type WorldMapPage, type WorldMapRequest,
} from '@kanamah/protocol';
import { Exploration, type Expedition } from './expedition.ts';

function rectangle(column: number, row: number, width: number, height: number) {
  const coordinates: ChunkCoordinates[] = [];
  for (let dy = 0; dy < height; dy++) for (let dx = 0; dx < width; dx++) coordinates.push({column: column + dx, row: row + dy});
  return coordinates;
}

const base = minimapWindow(HEART_POSITION.x, HEART_POSITION.y);
const baseKeys = rectangle(base.column, base.row, MINIMAP_COLUMNS, MINIMAP_ROWS).map(chunkKey);

export class TerrainStream {
  private readonly explorations = new Map<string, Exploration>();
  private readonly sessions = new Map<string, {
    chunks: Set<string>; discovered: Map<string, number>;
    center?: string; wanted: ChunkCoordinates[];
    worldMap?: {id: number; keys: string[]; cursor: number};
  }>();

  constructor(private readonly map: Expedition) {}

  subscribe(client: Client) {
    this.sessions.set(client.sessionId, {chunks: new Set(), discovered: new Map(), wanted: []});
    client.send('terrain-manifest', {...this.map.manifest, worldMapProtocol: WORLD_MAP_PROTOCOL});
  }

  disconnect(id: string) { this.sessions.delete(id); }
  forget(id: string) { this.disconnect(id); this.explorations.delete(id); }

  requestWorldMap(client: Client, request: WorldMapRequest) {
    const session = this.sessions.get(client.sessionId);
    if (!session) return;
    if (request.type === 'close') {
      if (session.worldMap?.id === request.id) delete session.worldMap;
      return;
    }
    const known = this.explorations.get(client.sessionId)?.chunks;
    const {column, row, columns, rows, id} = request;
    const middleX = column + columns / 2, middleY = row + rows / 2;
    let candidates: ChunkCoordinates[] = [];
    if (known && known.size > columns * rows) {
      candidates = rectangle(column, row, columns, rows).filter(candidate => known.has(chunkKey(candidate)));
    } else if (known) {
      candidates = [...known.values()].filter(chunk =>
        chunk.column >= column && chunk.column < column + columns && chunk.row >= row && chunk.row < row + rows);
    }
    const keys = candidates.sort((a, b) => (a.column - middleX) ** 2 + (a.row - middleY) ** 2 - (b.column - middleX) ** 2 - (b.row - middleY) ** 2)
      .map(chunkKey);
    session.worldMap = {id, keys, cursor: 0};
  }

  update(client: Client, point: Point, reveal: boolean) {
    const id = client.sessionId;
    const session = this.sessions.get(id);
    if (!session) return;
    let explorer = this.explorations.get(id);
    if (!explorer) {
      explorer = new Exploration(this.map);
      this.explorations.set(id, explorer);
    }
    if (reveal) explorer.reveal(point);
    const center = chunkAt(point.x, point.y), centerKey = chunkKey(center), radius = VIEW_CHUNK_RADIUS;
    let remove: string[] = [];
    if (session.center !== centerKey) {
      session.center = centerKey;
      session.wanted = rectangle(center.column - radius, center.row - radius, 2 * radius + 1, 2 * radius + 1)
        .sort((a, b) => Math.hypot(a.column - center.column, a.row - center.row) - Math.hypot(b.column - center.column, b.row - center.row));
      const wantedKeys = new Set(session.wanted.map(chunkKey));
      remove = [...session.chunks].filter(key => !wantedKeys.has(key));
      for (const key of remove) session.chunks.delete(key);
    }
    const chunks: StreamChunk[] = [];
    for (const coordinates of session.wanted) {
      const key = chunkKey(coordinates);
      if (session.chunks.has(key)) continue;
      chunks.push(this.map.chunk(coordinates));
      session.chunks.add(key);
      if (chunks.length === 4) break;
    }
    if (remove.length || chunks.length) client.send('terrain-chunks', {remove, chunks});

    const local = minimapWindow(point.x, point.y);
    const discoveryKeys = new Set([...baseKeys, ...rectangle(local.column, local.row, MINIMAP_COLUMNS, MINIMAP_ROWS).map(chunkKey)]);
    const forget = [...session.discovered.keys()].filter(key => !discoveryKeys.has(key));
    for (const key of forget) session.discovered.delete(key);
    const discovered = [];
    for (const key of discoveryKeys) {
      const chunk = explorer.chunks.get(key);
      if (!chunk || session.discovered.get(key) === chunk.revision) continue;
      session.discovered.set(key, chunk.revision);
      const {column, row, colors} = chunk;
      discovered.push({column, row, colors});
    }
    if (forget.length || discovered.length) client.send('terrain-discovery', {remove: forget, chunks: discovered});

    const map = session.worldMap;
    if (map) {
      const chunks = map.keys.slice(map.cursor, map.cursor + 24).flatMap(key => {
        const chunk = explorer.chunks.get(key);
        return chunk ? [{column: chunk.column, row: chunk.row, runs: discoveryRuns(chunk.colors)}] : [];
      });
      map.cursor += 24;
      const page: WorldMapPage = {id: map.id, chunks, done: map.cursor >= map.keys.length};
      client.send('world-map-page', page);
      if (page.done) delete session.worldMap;
    }
  }
}
