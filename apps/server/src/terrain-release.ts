import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  GENERATOR_VERSION, terrainPublicationSchema, type TerrainPublication, type TerrainRelease,
} from '../../../packages/protocol/src/terrain-publication.ts';
import type { TerrainCatalog } from '../../../packages/protocol/src/terrain-catalog.ts';

export const publicationFile = fileURLToPath(new URL('../../../packages/protocol/src/terrain-publication.json', import.meta.url));

export async function readPublication(file = publicationFile): Promise<TerrainPublication> {
  const publication = terrainPublicationSchema.parse(JSON.parse(await readFile(file, 'utf8')));
  return publication;
}

export function newTerrainRelease(catalog: TerrainCatalog): TerrainRelease {
  const id = createHash('sha256').update(GENERATOR_VERSION).update(JSON.stringify(catalog)).digest('hex');
  return {id, generator: GENERATOR_VERSION, catalog};
}

export async function writePublication(publication: TerrainPublication, file = publicationFile) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(publication, null, 2) + '\n', {encoding: 'utf8', flag: 'wx'});
    await rename(temp, file);
  } finally {
    try { await unlink(temp); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
}
