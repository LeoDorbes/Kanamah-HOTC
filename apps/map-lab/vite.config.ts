import { fileURLToPath } from 'node:url';
import { defineConfig, normalizePath } from 'vite';
import { catalogStorage } from './catalog-storage.ts';

const catalog = fileURLToPath(new URL('../../packages/protocol/src/terrain-catalog.json', import.meta.url));

export default defineConfig({
  build: {assetsInlineLimit: 0},
  plugins: [{
    name: 'map-lab-catalog',
    configureServer(server) {
      server.middlewares.use(catalogStorage(catalog));
    },
    handleHotUpdate(context) {
      if (normalizePath(context.file) === normalizePath(catalog)) return [];
    },
  }],
});
