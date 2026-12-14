import { z } from 'zod';
import { terrainCatalogSchema } from './terrain-catalog.ts';

export const GENERATOR_VERSION = 'organic-1';
export const TERRAIN_PUBLICATION_ENDPOINT = '/__map-lab/terrain-publication';

const releaseSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  generator: z.string(),
  catalog: terrainCatalogSchema,
}).strict();
export const terrainPublicationSchema = z.object({
  active: releaseSchema, previous: releaseSchema.optional(),
}).strict();
export type TerrainRelease = z.infer<typeof releaseSchema>;
export type TerrainPublication = z.infer<typeof terrainPublicationSchema>;
