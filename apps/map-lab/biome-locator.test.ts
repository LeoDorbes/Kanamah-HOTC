import assert from 'node:assert/strict';
import test from 'node:test';
import { bundledTerrainCatalog, composeBiomeTerrain, generateWorldWindow, TILE } from '@kanamah/protocol';
import { findBiomeWindow } from './biome-locator.ts';

test('les aperçus Neige et Désert trouvent des régions décorées depuis la base', () => {
  const seed = 'lisiere-de-kanamah';
  const options = {riverProfile: 'organic'} as const;
  const base = generateWorldWindow(-4, -3, 8, 6, seed, options);
  assert.ok(base.biomeGroups.every(group => group.biomeId === 'plaine'));

  for (const [biome, ground, water, tree] of [
    ['neige', 'neige-blanche', 'eau-a-berges-enneigees', 'grand-sapin-enneige'],
    ['desert', 'sable-clair', 'eau-a-berges-sablonneuses', 'grand-palmier'],
  ] as const) {
    const origin = findBiomeWindow(base, biome, true, new Map());
    assert.ok(origin, biome);
    const window = generateWorldWindow(origin.x, origin.y, base.columns, base.rows, seed, options);
    const composition = composeBiomeTerrain(window, bundledTerrainCatalog);
    const element = (id: number) => composition.elements[id - 1]?.element;
    assert.ok(composition.ground.some(id => element(id) === ground), biome);
    assert.ok(composition.water.some(id => element(id) === water), biome);
    assert.ok(composition.decor.some(item => element(item.element) === tree), biome);
    assert.ok(window.bridges.every((bridge, index) => !bridge || window.tiles[index] === TILE.water && !composition.blocked[index]), biome);
  }
});
