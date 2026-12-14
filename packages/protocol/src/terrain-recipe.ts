import { z } from 'zod';

export const catalogId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/);
export const catalogName = z.string().trim().min(1).max(96);
export const SOL_KINDS = {surface: 'Surface', variation: 'Variante de sol', water: 'Eau et berges', relief: 'Relief'} as const;
export const DECOR_KINDS = {tree: 'Arbre', bush: 'Buisson', rock: 'Rocher', plant: 'Plante', prop: 'Objet'} as const;
export const PATCH_HABITATS = {any: 'Partout', shore: 'Rive', edge: 'Lisière'} as const;
export const DECOR_HABITATS = {grove: 'Bosquets', open: 'Terrain ouvert', shore: 'Rive', edge: 'Lisière'} as const;

const point = z.object({x: z.number().min(0).max(12), y: z.number().min(0).max(12)}).strict();
const area = point.extend({width: z.number().positive().max(12), height: z.number().positive().max(12)}).strict();
const rect = z.object({x: z.number().int().nonnegative(), y: z.number().int().nonnegative(),
  width: z.number().int().min(1).max(12), height: z.number().int().min(1).max(12)}).strict();

export const sheetElementSchema = z.object({
  id: catalogId, name: catalogName,
  kind: z.enum(['surface', 'variation', 'water', 'relief', 'tree', 'bush', 'rock', 'plant', 'prop']),
  layout: z.enum(['tile', 'autotile', 'sprite']), rect,
  omit: z.array(z.number().int().nonnegative()).max(143).optional(),
  anchor: point.optional(), collision: area.optional(), foliage: area.optional(),
}).strict().superRefine((element, ctx) => {
  const {kind, layout, rect, omit, anchor, collision, foliage} = element;
  if ((layout === 'sprite') !== Object.hasOwn(DECOR_KINDS, kind)) {
    ctx.addIssue({code: 'custom', path: ['layout'], message: 'Le type de découpe doit correspondre à la catégorie.'});
  }
  if (layout === 'autotile' && (rect.width !== 3 || rect.height !== 4 || omit?.length)) {
    ctx.addIssue({code: 'custom', path: ['rect'], message: 'Un raccord automatique utilise un bloc complet de 3 × 4 cases.'});
  }
  if (kind === 'water' && layout !== 'autotile') {
    ctx.addIssue({code: 'custom', path: ['layout'], message: 'L’eau utilise un raccord automatique.'});
  }
  const cells = rect.width * rect.height;
  if (omit && (new Set(omit).size !== omit.length || omit.length >= cells || omit.some(index => index >= cells))) {
    ctx.addIssue({code: 'custom', path: ['omit'], message: 'Les cases exclues doivent être dans la découpe et laisser au moins une case visible.'});
  }
  if (layout !== 'sprite' && (anchor || collision || foliage)) {
    ctx.addIssue({code: 'custom', path: ['layout'], message: 'L’ancrage, la collision et le feuillage sont réservés aux décors.'});
  }
  if (anchor && (anchor.x > rect.width || anchor.y > rect.height)) {
    ctx.addIssue({code: 'custom', path: ['anchor'], message: 'Le pied du décor doit rester dans la découpe.'});
  }
  for (const [key, box] of Object.entries({collision, foliage})) {
    if (box && (box.x + box.width > rect.width || box.y + box.height > rect.height)) {
      ctx.addIssue({code: 'custom', path: [key], message: 'La zone doit rester dans la découpe.'});
    }
  }
});
export type SheetElement = z.infer<typeof sheetElementSchema>;

const ref = z.object({sheet: catalogId, element: catalogId}).strict();
export type ElementRef = z.infer<typeof ref>;
export const elementRefKey = ({sheet, element}: ElementRef) => `${sheet}/${element}`;

const decorWeight = z.number().int().min(1).max(100);
const decorRule = z.object({
  id: catalogId, source: ref, habitat: z.enum(['grove', 'open', 'shore', 'edge']),
  spacing: z.number().int().min(2).max(16), density: z.number().min(0).max(1), support: ref.optional(),
  weight: decorWeight.optional(),
  variants: z.array(z.object({source: ref, weight: decorWeight}).strict()).max(8).optional(),
  companions: z.array(z.object({
    id: catalogId, source: ref, radius: z.number().int().min(2).max(6), chance: z.number().min(0).max(1),
  }).strict()).max(4).optional(),
}).strict().superRefine(({companions = []}, ctx) => {
  if (new Set(companions.map(item => item.id)).size !== companions.length) {
    ctx.addIssue({code: 'custom', path: ['companions'], message: 'Deux décors associés ont le même identifiant.'});
  }
});

export const biomeRecipeSchema = z.object({
  ground: ref.optional(), water: ref.optional(), transition: z.number().int().min(0).max(8),
  groveThreshold: z.number().min(.25).max(.75).optional(),
  patches: z.array(z.object({id: catalogId, source: ref, habitat: z.enum(['any', 'shore', 'edge']),
    scale: z.number().int().min(4).max(80), coverage: z.number().min(0).max(1)}).strict()).max(16),
  decor: z.array(decorRule).max(24),
}).strict();
export type BiomeRecipe = z.infer<typeof biomeRecipeSchema>;
export const emptyBiomeRecipe = (): BiomeRecipe => ({transition: 4, patches: [], decor: []});

export function recipeSources(recipe: BiomeRecipe) {
  return [
    ...(recipe.ground ? [{source: recipe.ground, role: 'ground' as const}] : []),
    ...(recipe.water ? [{source: recipe.water, role: 'water' as const}] : []),
    ...recipe.patches.map(({source}) => ({source, role: 'patch' as const})),
    ...recipe.decor.flatMap(({source, support, variants = [], companions = []}) => [
      ...[source, ...variants.map(item => item.source), ...companions.map(item => item.source)].map(source => ({source, role: 'decor' as const})),
      ...(support ? [{source: support, role: 'support' as const}] : []),
    ]),
  ];
}
