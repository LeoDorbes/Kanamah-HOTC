import { z } from 'zod';
import storedCatalog from './terrain-catalog.json' with { type: 'json' };
import { MAP } from './settings.ts';
import { biomeRecipeSchema, catalogId, catalogName, DECOR_KINDS, recipeSources, sheetElementSchema, type ElementRef } from './terrain-recipe.ts';
export * from './terrain-recipe.ts';

export enum TilesetType {
  SOL = 'SOL',
  DECOR = 'DECOR',
}

export const CATALOG_ENDPOINT = '/__map-lab/terrain-catalog';
export const DEFAULT_WATER_ANIMATION = {frameCount: 4, columnStride: 3, delayMs: 500} as const;
const animation = z.object({
  frameCount: z.number().int().min(2),
  columnStride: z.number().int().min(1),
  delayMs: z.number().int().min(16).max(60_000),
}).strict();
export type TileAnimation = z.infer<typeof animation>;

const sheetMetadata = z.object({
  file: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}\.png$/i),
  name: catalogName,
  columns: z.number().int().positive(),
  rows: z.number().int().positive(),
  type: z.enum(TilesetType),
  animation: animation.optional(),
  elements: z.array(sheetElementSchema).max(200).optional(),
}).strict();
export type CatalogSheetMetadata = z.infer<typeof sheetMetadata>;

const sourceAliases = new Map([
  ['001-Grassland01.png', 'meadow'], ['003-Forest01.png', 'forest'], ['001-G_Water01.png', 'water'],
  ['002-G_Shadow01.png', 'shadow'], ['007-G_Undulation01.png', 'relief'], ['008-G_Undulation02.png', 'reliefCorners'],
]);

export function catalogSheetKey(file: string) {
  return sourceAliases.get(file) ?? file.replace(/\.png$/i, '');
}

const biomeSchema = z.object({id: catalogId, name: catalogName, sheets: z.array(catalogId), recipe: biomeRecipeSchema.optional()}).strict();
export type TerrainBiome = z.infer<typeof biomeSchema>;

export const terrainCatalogSchema = z.object({
  version: z.literal(2),
  sheets: z.record(catalogId, sheetMetadata),
  biomes: z.array(biomeSchema),
}).strict().superRefine(({sheets, biomes}, context) => {
  if (sheets.meadow?.file !== '001-Grassland01.png' || sheets.water?.file !== '001-G_Water01.png') {
    context.addIssue({code: 'custom', path: ['sheets'], message: 'Les planches prairie et eau sont requises pour la carte actuelle.'});
  }
  for (const [key, sheet] of Object.entries(sheets)) {
    if (catalogSheetKey(sheet.file) !== key) {
      context.addIssue({code: 'custom', path: ['sheets', key, 'file'], message: 'Le fichier doit correspondre à la planche sélectionnée.'});
    }
    const sequence = key === 'water' ? sheet.animation ?? DEFAULT_WATER_ANIMATION : sheet.animation;
    if (sequence && (sheet.type !== TilesetType.SOL || sequence.frameCount * sequence.columnStride > sheet.columns
      || (key === 'water' && (sequence.columnStride < 3 || sheet.rows < 4)))) {
      context.addIssue({code: 'custom', path: ['sheets', key, 'animation'], message: 'Les images doivent tenir dans une planche de sol.'});
    }
    const elementIds = new Set<string>();
    for (const [index, element] of (sheet.elements ?? []).entries()) {
      const {x, y, width, height} = element.rect;
      const path = ['sheets', key, 'elements', index];
      if (x + width > (sequence?.columnStride ?? sheet.columns) || y + height > sheet.rows) {
        context.addIssue({code: 'custom', path, message: 'La découpe doit tenir dans la planche ou dans la première image animée.'});
      }
      if (Object.hasOwn(DECOR_KINDS, element.kind) !== (sheet.type === TilesetType.DECOR)) {
        context.addIssue({code: 'custom', path, message: 'La catégorie doit correspondre au type Sol ou Décor de la planche.'});
      }
      if (elementIds.has(element.id)) context.addIssue({code: 'custom', path, message: 'Deux éléments ont le même identifiant sur cette planche.'});
      elementIds.add(element.id);
    }
  }
  const biomeIds = new Set<string>();
  for (const [index, biome] of biomes.entries()) {
    if (biomeIds.has(biome.id)) {
      context.addIssue({code: 'custom', path: ['biomes', index, 'id'], message: 'Deux biomes ont le même identifiant.'});
    }
    biomeIds.add(biome.id);
    const members = new Set<string>();
    for (const key of biome.sheets) {
      if (!Object.hasOwn(sheets, key) || members.has(key)) {
        context.addIssue({code: 'custom', path: ['biomes', index, 'sheets'], message: 'Chaque planche du biome doit exister et être ajoutée une seule fois.'});
        break;
      }
      members.add(key);
    }
    if (!biome.recipe) continue;
    for (const {source, role} of recipeSources(biome.recipe)) {
      const element = members.has(source.sheet) ? sheets[source.sheet].elements?.find(item => item.id === source.element) : undefined;
      const valid = element && (role === 'water' ? element.kind === 'water' : role === 'decor' ? element.layout === 'sprite'
        : element.layout !== 'sprite' && element.kind !== 'water' && (role !== 'ground' || element.layout === 'tile'));
      if (!valid) context.addIssue({code: 'custom', path: ['biomes', index, 'recipe'], message: `${biome.name} référence un élément absent ou incompatible.`});
    }
    const rules = [...biome.recipe.patches, ...biome.recipe.decor];
    if (new Set(rules.map(rule => rule.id)).size !== rules.length) {
      context.addIssue({code: 'custom', path: ['biomes', index, 'recipe'], message: `${biome.name} contient deux règles avec le même identifiant.`});
    }
  }
});

export type TerrainCatalog = z.infer<typeof terrainCatalogSchema>;
export const bundledTerrainCatalog = terrainCatalogSchema.parse(storedCatalog);
let activeCatalog = bundledTerrainCatalog;

const legacyCatalogSchema = z.object({
  version: z.literal(1),
  sheets: z.record(catalogId, sheetMetadata.extend({type: z.enum(['SOL', 'BIOME'])})).optional(),
  animations: z.object({water: animation.optional()}).optional(),
});

export function parseStoredTerrainCatalog(data: unknown): TerrainCatalog {
  const legacy = legacyCatalogSchema.safeParse(data);
  if (!legacy.success) return terrainCatalogSchema.parse(data);
  const catalog = structuredClone(bundledTerrainCatalog);
  for (const biome of catalog.biomes) delete biome.recipe;
  for (const sheet of Object.values(catalog.sheets)) delete sheet.elements;
  for (const [key, sheet] of Object.entries(legacy.data.sheets ?? {})) {
    catalog.sheets[key] = {...sheet, type: sheet.type === 'SOL' ? TilesetType.SOL : TilesetType.DECOR};
  }
  catalog.sheets.water.type = TilesetType.SOL;
  catalog.sheets.water.animation = legacy.data.animations?.water ?? DEFAULT_WATER_ANIMATION;
  return terrainCatalogSchema.parse(catalog);
}

export function terrainCatalogSheet(key: string, catalog = activeCatalog): CatalogSheetMetadata | undefined {
  return Object.hasOwn(catalog.sheets, key) ? catalog.sheets[key] : undefined;
}

export function terrainCatalogElement(ref: ElementRef, catalog = activeCatalog) {
  return terrainCatalogSheet(ref.sheet, catalog)?.elements?.find(element => element.id === ref.element);
}

export function defaultCatalogSheet(file: string, width: number, height: number): CatalogSheetMetadata {
  const key = catalogSheetKey(file);
  const base = terrainCatalogSheet(key, bundledTerrainCatalog);
  return {file, name: base?.name ?? key, columns: Math.floor(width / MAP.tile), rows: Math.floor(height / MAP.tile),
    type: base?.type ?? (/^\d+-[A-Z][A-Z0-9]*_/i.test(file) ? TilesetType.SOL : TilesetType.DECOR),
    animation: base?.animation};
}

export function animationForSheet(key: string, catalog = activeCatalog) {
  return terrainCatalogSheet(key, catalog)?.animation ?? (key === 'water' ? DEFAULT_WATER_ANIMATION : undefined);
}

export function waterAnimation() { return animationForSheet('water')!; }

export function tileAnimationFrame(animation: TileAnimation, elapsedMs: number) {
  return Math.floor(Math.max(0, elapsedMs) / animation.delayMs) % animation.frameCount;
}

export function updateTerrainCatalog(catalog: TerrainCatalog) { activeCatalog = catalog; }
