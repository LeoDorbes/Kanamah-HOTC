import assert from 'node:assert/strict';
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { animationForSheet, bundledTerrainCatalog, CATALOG_ENDPOINT, catalogSheetKey, DEFAULT_WATER_ANIMATION,
  defaultCatalogSheet, emptyBiomeRecipe, parseStoredTerrainCatalog, terrainCatalogElement, terrainCatalogSchema, tileAnimationFrame, TilesetType } from '@kanamah/protocol';
import { catalogStorage } from './catalog-storage.ts';
import { TERRAIN_PUBLICATION_ENDPOINT } from '../../packages/protocol/src/terrain-publication.ts';
import { newTerrainRelease, readPublication, writePublication } from '../server/src/terrain-release.ts';

const legacy = {
  version: 1,
  entries: [{id: 'ancien-chene'}],
  sheets: {forest: {...bundledTerrainCatalog.sheets.forest, name: 'Forêt sombre', type: 'BIOME'}},
  animations: {water: {...DEFAULT_WATER_ANIMATION, delayMs: 650}},
};

test('les quatre biomes de référence ont des planches de sol et de décor et peuvent partager une planche', () => {
  const defaults = ['plaine', 'foret', 'desert', 'neige'];
  assert.deepEqual(defaults.map(id => bundledTerrainCatalog.biomes.find(biome => biome.id === id)?.name), ['Plaine', 'Forêt', 'Désert', 'Neige']);
  assert.equal('entries' in bundledTerrainCatalog, false);
  const draft = structuredClone(bundledTerrainCatalog);
  for (const biome of draft.biomes.filter(item => defaults.includes(item.id))) {
    const types = biome.sheets.map(key => draft.sheets[key].type);
    assert.ok(types.includes(TilesetType.SOL) && types.includes(TilesetType.DECOR), biome.name);
  }
  draft.biomes[1].sheets.push('water');
  assert.equal(terrainCatalogSchema.safeParse(draft).success, true);
  draft.biomes[1].sheets.push('water');
  assert.equal(terrainCatalogSchema.safeParse(draft).success, false);
  draft.biomes[1].sheets.pop();
  draft.biomes[1].sheets.push('planche-inconnue');
  assert.equal(terrainCatalogSchema.safeParse(draft).success, false);
});

test('la migration retire les éléments et conserve les paramètres de planche et de l’eau animée', () => {
  const catalog = parseStoredTerrainCatalog(legacy);
  assert.equal(catalog.version, 2);
  assert.equal('entries' in catalog, false);
  assert.equal(catalog.sheets.forest.name, 'Forêt sombre');
  assert.equal(catalog.sheets.forest.type, TilesetType.DECOR);
  assert.equal(animationForSheet('water', catalog)?.delayMs, 650);
  assert.deepEqual([0, 499, 500, 999, 1000, 1500, 1999, 2000].map(ms => tileAnimationFrame(DEFAULT_WATER_ANIMATION, ms)),
    [0, 0, 1, 1, 2, 3, 3, 0]);
});

test('les biomes et les planches sont enregistrés sur disque et les éditions concurrentes restent séparées', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'kanamah-catalog-'));
  const file = join(directory, 'terrain-catalog.json');
  const initial = JSON.stringify(legacy);
  await writeFile(file, initial, 'utf8');
  const storage = catalogStorage(file);
  const server = createServer((req, res) => storage(req, res, () => { res.writeHead(404).end(); }));
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const url = `http://127.0.0.1:${address.port}${CATALOG_ENDPOINT}`;
    const response = await fetch(url);
    assert.equal(response.status, 200);
    const version = response.headers.get('etag');
    assert.ok(version);
    const catalog = terrainCatalogSchema.parse(await response.json());
    assert.deepEqual(catalog, parseStoredTerrainCatalog(legacy));
    const write = (value: unknown, revision = version) => fetch(url, {
      method: 'PUT', headers: {'Content-Type': 'application/json', 'If-Match': revision}, body: JSON.stringify(value),
    });
    const invalid = structuredClone(catalog);
    invalid.biomes[0].sheets.push('introuvable');
    assert.equal((await write(invalid)).status, 422);

    const fileName = '004-Mountain01.png';
    const sheet = catalogSheetKey(fileName);
    const source = defaultCatalogSheet(fileName, 256, 896);
    const invalidSource = {...catalog, sheets: {...catalog.sheets, [sheet]: {...source, columns: 13}}};
    assert.equal((await write(invalidSource)).status, 422);
    assert.equal(await readFile(file, 'utf8'), initial);

    const first = structuredClone(catalog);
    const second = structuredClone(catalog);
    first.sheets[sheet] = {...source, name: 'Montagne claire'};
    second.sheets[sheet] = {...source, name: 'Montagne sombre'};
    first.biomes.push({id: 'montagne', name: 'Montagne', sheets: ['relief', sheet]});
    second.biomes.push({id: 'montagne', name: 'Haute montagne', sheets: ['reliefCorners', sheet]});
    const writes = await Promise.all([write(first), write(second)]);
    assert.deepEqual(writes.map(result => result.status).sort(), [200, 409]);
    const winner = writes[0].ok ? first : second;
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), JSON.parse(JSON.stringify(winner)));
    const reloaded = await fetch(url);
    const reloadedRevision = reloaded.headers.get('etag');
    assert.ok(reloadedRevision);
    assert.notEqual(reloadedRevision, version);
    const saved = terrainCatalogSchema.parse(await reloaded.json());
    assert.deepEqual(saved, JSON.parse(JSON.stringify(winner)));

    const forest = saved.biomes.find(biome => biome.id === 'foret')!;
    forest.sheets.push('water');
    const ref = {sheet: 'water', element: 'eau-test'};
    saved.sheets.water.elements = [{id: ref.element, name: 'Eau testée', kind: 'water', layout: 'autotile', rect: {x: 0, y: 0, width: 3, height: 4}}];
    forest.recipe = {...emptyBiomeRecipe(), water: ref};
    assert.equal((await write(saved, reloadedRevision)).status, 200);
    const withSharedSheet = await fetch(url);
    const attachedRevision = withSharedSheet.headers.get('etag');
    assert.ok(attachedRevision);
    const attached = terrainCatalogSchema.parse(await withSharedSheet.json());
    const savedForest = attached.biomes.find(biome => biome.id === 'foret')!;
    assert.ok(savedForest.sheets.includes('water'));
    assert.deepEqual(savedForest.recipe?.water, ref);
    assert.equal(terrainCatalogElement(ref, attached)?.name, 'Eau testée');

    savedForest.sheets = savedForest.sheets.filter(key => key !== 'water');
    assert.equal((await write(attached, attachedRevision)).status, 422);
    delete savedForest.recipe!.water;
    assert.equal((await write(attached, attachedRevision)).status, 200);
    const detached = terrainCatalogSchema.parse(JSON.parse(await readFile(file, 'utf8')));
    assert.ok(!detached.biomes.find(biome => biome.id === 'foret')!.sheets.includes('water'));
    assert.ok(detached.biomes.find(biome => biome.id === 'plaine')!.sheets.includes('water'));
    assert.deepEqual(detached.sheets.water, saved.sheets.water);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await unlink(file);
    await rmdir(directory);
  }
});

test('enregistrer le brouillon, publier et réactiver une carte sont des opérations distinctes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'kanamah-publication-'));
  const draftFile = join(directory, 'draft.json'), releaseFile = join(directory, 'release.json');
  const initial = newTerrainRelease(bundledTerrainCatalog);
  await writeFile(draftFile, JSON.stringify(bundledTerrainCatalog));
  await writePublication({active: initial}, releaseFile);
  const storage = catalogStorage(draftFile, undefined, releaseFile);
  const server = createServer((req, res) => storage(req, res, () => { res.writeHead(404).end(); }));
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}`;
    const response = await fetch(base + CATALOG_ENDPOINT);
    const draft = structuredClone(bundledTerrainCatalog);
    draft.biomes[0].name = 'Prairie de test';
    const saved = await fetch(base + CATALOG_ENDPOINT, {
      method: 'PUT', headers: {'Content-Type': 'application/json', 'If-Match': response.headers.get('etag')!}, body: JSON.stringify(draft),
    });
    assert.equal(saved.status, 200);
    assert.equal((await readPublication(releaseFile)).active.id, initial.id);
    const published = await fetch(base + TERRAIN_PUBLICATION_ENDPOINT, {
      method: 'PUT', headers: {'If-Match': saved.headers.get('etag')!, 'If-Match-Publication': initial.id},
    });
    assert.equal(published.status, 200);
    const next = newTerrainRelease(draft);
    assert.equal((await readPublication(releaseFile)).active.id, next.id);
    const rollback = (id: string) => fetch(base + TERRAIN_PUBLICATION_ENDPOINT, {
      method: 'PATCH', headers: {'If-Match-Publication': id},
    });
    assert.equal((await rollback(initial.id)).status, 409);
    assert.equal((await rollback(next.id)).status, 200);
    assert.equal((await readPublication(releaseFile)).active.id, initial.id);
    assert.equal(JSON.parse(await readFile(draftFile, 'utf8')).biomes[0].name, 'Prairie de test');
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await unlink(draftFile);
    await unlink(releaseFile);
    await rmdir(directory);
  }
});
