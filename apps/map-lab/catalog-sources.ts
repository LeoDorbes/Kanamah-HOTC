import { catalogSheetKey } from '@kanamah/protocol';

const pngUrls = import.meta.glob<string>('../../Graphics/Tilesets/*.[pP][nN][gG]', {eager: true, import: 'default', query: '?url'});
export const catalogSources = new Map(Object.entries(pngUrls).sort(([a], [b]) => a.localeCompare(b)).map(([path, url]) => {
  const file = path.slice(path.lastIndexOf('/') + 1);
  return [catalogSheetKey(file), {file, url}] as const;
}));

const loading = new Map<string, Promise<HTMLImageElement>>();
export const catalogImages = new Map<string, HTMLImageElement>();

export function loadCatalogImage(id: string) {
  const current = loading.get(id);
  if (current) return current;
  const source = catalogSources.get(id);
  if (!source) return Promise.reject(new Error('Planche source introuvable.'));
  const image = new Image();
  image.src = source.url;
  const request = image.decode().then(() => {
    catalogImages.set(id, image);
    return image;
  }).catch((error: unknown) => {
    loading.delete(id);
    throw error;
  });
  loading.set(id, request);
  return request;
}
