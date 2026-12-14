import { cellInChunk, chunkAt, chunkKey, type DiscoveredChunk, type StreamChunk, type StreamManifest } from '@kanamah/protocol';

type ChunkUpdate<T> = {chunks: T[]; remove: string[]};
const listeners = new Set<() => void>();
let discovery = new Map<string, DiscoveredChunk>();
export const discoveryPalette = ['#172523', '#42583a', '#304c35', '#c4a477', '#dae7ed', '#3f7b87', '#be9b6b'];

export const streamedTerrain = {
  manifest: null as StreamManifest | null,
  chunks: new Map<string, StreamChunk>(),
  reset() {
    this.manifest = null;
    this.chunks.clear();
    discovery = new Map();
    listeners.forEach(callback => callback());
  },
  receiveManifest(manifest: StreamManifest) {
    this.reset();
    this.manifest = manifest;
  },
  receiveChunks(update: ChunkUpdate<StreamChunk>) {
    for (const key of update.remove) this.chunks.delete(key);
    for (const chunk of update.chunks) this.chunks.set(chunkKey(chunk), chunk);
  },
};

export const discoveryStore = {
  snapshot: () => discovery,
  subscribe(callback: () => void) {
    listeners.add(callback);
    return () => { listeners.delete(callback); };
  },
  receive(update: ChunkUpdate<DiscoveredChunk>) {
    discovery = new Map(discovery);
    for (const key of update.remove) discovery.delete(key);
    for (const chunk of update.chunks) discovery.set(chunkKey(chunk), chunk);
    listeners.forEach(callback => callback());
  },
};

export function discoveredColor(x: number, y: number, known = discovery) {
  return known.get(chunkKey(chunkAt(x, y)))?.colors[cellInChunk(x, y)] ?? 0;
}
