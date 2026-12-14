import { createHash, randomUUID } from 'node:crypto';
import { open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOG_ENDPOINT, defaultCatalogSheet, parseStoredTerrainCatalog, terrainCatalogSchema, type CatalogSheetMetadata } from '../../packages/protocol/src/terrain-catalog.ts';
import { GENERATOR_VERSION, TERRAIN_PUBLICATION_ENDPOINT } from '../../packages/protocol/src/terrain-publication.ts';
import { newTerrainRelease, readPublication, writePublication } from '../server/src/terrain-release.ts';

const sourceDirectory = fileURLToPath(new URL('../../Graphics/Tilesets/', import.meta.url));

async function matchesSource(directory: string, source: CatalogSheetMetadata) {
  try {
    const file = await open(join(directory, source.file), 'r');
    try {
      const header = Buffer.alloc(24);
      const {bytesRead} = await file.read(header);
      if (bytesRead !== 24 || header.toString('hex', 0, 8) !== '89504e470d0a1a0a' || header.toString('ascii', 12, 16) !== 'IHDR') return false;
      const actual = defaultCatalogSheet(source.file, header.readUInt32BE(16), header.readUInt32BE(20));
      return source.columns === actual.columns && source.rows === actual.rows;
    } finally {
      await file.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

const etag = (content: string) => `"${createHash('sha256').update(content).digest('hex')}"`;

function reply(res: ServerResponse, status: number, body: unknown, version?: string) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...(version ? {ETag: version} : {}),
  });
  res.end(JSON.stringify(body));
}

export function catalogStorage(file: string, tilesets = sourceDirectory, publishedFile?: string) {
  let pending = Promise.resolve();

  async function handle(req: IncomingMessage, res: ServerResponse) {
    if (req.method === 'GET') {
      const source = await readFile(file, 'utf8');
      reply(res, 200, parseStoredTerrainCatalog(JSON.parse(source)), etag(source));
      return;
    }
    if (req.method !== 'PUT' || !req.headers['content-type']?.startsWith('application/json')) {
      reply(res, 405, {error: 'Le catalogue attend une lecture ou un enregistrement JSON.'});
      return;
    }

    let payload: unknown;
    try {
      let body = '', bytes = 0;
      req.setEncoding('utf8');
      for await (const chunk of req) {
        bytes += Buffer.byteLength(chunk);
        if (bytes <= 1_000_000) body += chunk;
      }
      if (bytes > 1_000_000) {
        reply(res, 413, {error: 'Le catalogue dépasse la taille maximale.'});
        return;
      }
      payload = JSON.parse(body);
    } catch {
      reply(res, 400, {error: 'Le contenu reçu est un JSON invalide.'});
      return;
    }
    const parsed = terrainCatalogSchema.safeParse(payload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      reply(res, 422, {error: `${issue.message} (${issue.path.join('.')})`});
      return;
    }
    const sources = Object.values(parsed.data.sheets);
    const checked = await Promise.all(sources.map(source => matchesSource(tilesets, source)));
    const missing = sources.find((_, index) => !checked[index]);
    if (missing) {
      reply(res, 422, {error: `La planche ${missing.file} est introuvable ou ses dimensions ont changé.`});
      return;
    }

    const job = pending.then(async () => {
      const current = await readFile(file, 'utf8');
      if (req.headers['if-match'] !== etag(current)) {
        reply(res, 409, {error: 'Le catalogue a changé sur le disque. Relis le fichier avant de poursuivre.'});
        return;
      }
      const next = JSON.stringify(parsed.data, null, 2) + '\n';
      if (current !== next) {
        const temporary = `${file}.${randomUUID()}.tmp`;
        try {
          await writeFile(temporary, next, {encoding: 'utf8', flag: 'wx'});
          await rename(temporary, file);
        } finally {
          try { await unlink(temporary); } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
          }
        }
      }
      reply(res, 200, parsed.data, etag(next));
    });
    pending = job.catch(() => {});
    await job;
  }

  async function handlePublication(req: IncomingMessage, res: ServerResponse) {
    if (req.method === 'GET') {
      const {active, previous} = await readPublication(publishedFile);
      const source = await readFile(file, 'utf8');
      const draft = newTerrainRelease(parseStoredTerrainCatalog(JSON.parse(source)));
      reply(res, 200, {active: active.id, generator: active.generator, draft: draft.id, previous: previous?.id, catalog: active.catalog});
      return;
    }
    if (req.method !== 'PUT' && req.method !== 'PATCH') {
      reply(res, 405, {error: 'Choisis de publier le brouillon ou de réactiver la publication précédente.'});
      return;
    }
    const job = pending.then(async () => {
      const {active, previous} = await readPublication(publishedFile);
      if (req.headers['if-match-publication'] !== active.id) {
        reply(res, 409, {error: 'La publication active a changé. Relis le catalogue.'});
        return;
      }
      let release = previous;
      if (req.method === 'PUT') {
        const source = await readFile(file, 'utf8');
        if (req.headers['if-match'] !== etag(source)) {
          reply(res, 409, {error: 'Le brouillon a changé sur le disque. Relis le catalogue.'});
          return;
        }
        const catalog = parseStoredTerrainCatalog(JSON.parse(source));
        const sheets = Object.values(catalog.sheets);
        const checked = await Promise.all(sheets.map(sheet => matchesSource(tilesets, sheet)));
        const missing = sheets.find((_, index) => !checked[index]);
        if (missing) {
          reply(res, 422, {error: `Planche introuvable ou modifiée : ${missing.file}.`});
          return;
        }
        release = newTerrainRelease(catalog);
      }
      if (!release || release.generator !== GENERATOR_VERSION) {
        reply(res, 409, {error: 'Cette version du générateur doit être disponible sur le serveur avant son activation.'});
        return;
      }
      if (release.id !== active.id) await writePublication({active: release, previous: active}, publishedFile);
      reply(res, 200, {active: release.id});
    });
    pending = job.catch(() => {});
    await job;
  }

  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const endpoint = req.url?.split('?')[0];
    if (endpoint !== CATALOG_ENDPOINT && endpoint !== TERRAIN_PUBLICATION_ENDPOINT) return next();
    void (endpoint === CATALOG_ENDPOINT ? handle(req, res) : handlePublication(req, res)).catch(() => {
      if (!res.headersSent) reply(res, 500, {error: 'Le fichier terrain-catalog.json est illisible ou inaccessible en écriture.'});
    });
  };
}
