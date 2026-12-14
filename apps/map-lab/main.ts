import {BIOME_NAMES, BRIDGE, CHUNK_SIZE, MAX_CHUNKS, PLACEMENT_ZONE, RIVER_FEATURE, TILE, animationForSheet, blockedWithClosedPassages,
  bundledTerrainCatalog, composeBiomeTerrain, createNavigation, decorCoversPoint, generateWorldWindow, paintTerrainStroke,
  terrainChunks, tileAnimationFrame, updateTerrainCatalog, waterAnimation,
  type BiomeComposition, type BiomeId, type Point, type RiverProfile, type TerrainTile, type TileAnimation} from '@kanamah/protocol';
import {createTerrainPainter, TILE_PIXELS} from '../web/src/terrain-render.ts';
import {mountCatalogEditor} from './catalog-editor.ts';
import {loadCatalogImage} from './catalog-sources.ts';
import {createBiomePainter} from './biome-render.ts';
import {findBiomeWindow} from './biome-locator.ts';
import {mountStaticSettingHelp} from './setting-help.ts';
import './style.css';

mountStaticSettingHelp();

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const form = byId<HTMLFormElement>('parameters');
const columns = byId<HTMLInputElement>('columns'), rows = byId<HTMLInputElement>('rows');
const chunkX = byId<HTMLInputElement>('chunk-x'), chunkY = byId<HTMLInputElement>('chunk-y');
const seed = byId<HTMLInputElement>('seed'), colony = byId<HTMLInputElement>('colony');
const canvas = byId<HTMLCanvasElement>('map'), ctx = canvas.getContext('2d')!;
const status = byId('status'), inspection = byId('inspection');
const routeToggle = byId<HTMLButtonElement>('route');
const paintTool = byId<HTMLSelectElement>('paint-tool');
const profileControl = byId<HTMLSelectElement>('river-profile');
const closedPassages = byId<HTMLInputElement>('closed-passages');
const biomes = byId<HTMLInputElement>('biomes');
const renderMode = byId<HTMLSelectElement>('biome-render-mode');
const foliageTest = byId<HTMLInputElement>('foliage-test');
const toggles = Object.fromEntries(['chunks', 'grid', 'collision', 'regions', 'river-axes'].map(id => [id, byId<HTMLInputElement>(id)]));
const biomeHsl = {plaine: [74, 61, 57], foret: [157, 61, 34], desert: [32, 80, 60], neige: [205, 73, 80]};
const bounds = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const zoom = {scale: 1, x: 0, y: 0};
const query = new URLSearchParams(location.search);
biomes.checked = query.get('biomes') === '1';
const requestedMode = query.get('composition');
if (requestedMode === 'ground' || requestedMode === 'zones') renderMode.value = requestedMode;
const dimension = (key: string, fallback: number) => {
  const parsed = Number(query.get(key));
  return String(Number.isInteger(parsed) && parsed >= 1 && parsed <= MAX_CHUNKS ? parsed : fallback);
};
columns.value = dimension('l', 8);
rows.value = dimension('h', 6);
seed.value = query.get('graine')?.slice(0, 96) || seed.value;
colony.checked = query.get('colonie') !== '0';

let blank = query.get('vierge') === '1';
function originParameter(name: string, count: number) {
  const raw = query.get(name);
  const parsed = Number(raw);
  return raw !== null && Number.isSafeInteger(parsed) && Math.abs(parsed) < Number.MAX_SAFE_INTEGER / CHUNK_SIZE - 100
    ? parsed : -Math.floor(count / 2);
}
chunkX.value = String(originParameter('x', +columns.value));
chunkY.value = String(originParameter('y', +rows.value));
const edits = new Map<string, TerrainTile>();
let reserveColony = colony.checked;
let map = generateWorldWindow(+chunkX.value, +chunkY.value, +columns.value, +rows.value, seed.value,
  {blank, reserveColony, edits, riverProfile: query.get('rivieres') === 'classic' ? 'classic' : 'organic'});
let collision = map.blocked;
let navigation = createNavigation(map);
let origin: Point | null = null, destination: Point | null = null;
let selection: Point | null = null;
let foliagePoint: Point | null = null;
let path: Point[] = [];
let routing = false;
let needsRender = false;
let needsFit = true;
let renderedAnimation = '';
let hasWater = false;
const animationStart = performance.now();
let painter: ReturnType<typeof createTerrainPainter>;
let catalog = bundledTerrainCatalog;
let composition: BiomeComposition | undefined;
let biomePainter: ReturnType<typeof createBiomePainter> | undefined;
let animations: TileAnimation[] = [];

function requestRender() {
  if (!needsRender) {
    needsRender = true;
    requestAnimationFrame(render);
  }
}

function fit() {
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (width <= 26 || height <= 26) { needsFit = true; return; }
  needsFit = false;
  zoom.scale = Math.min((width - 26) / (map.width * TILE_PIXELS), (height - 26) / (map.height * TILE_PIXELS), 1.1);
  zoom.x = (width - map.width * TILE_PIXELS * zoom.scale) / 2;
  zoom.y = (height - map.height * TILE_PIXELS * zoom.scale) / 2;
  requestRender();
}

function scaleAround(multiplier: number, x: number, y: number) {
  const next = bounds(zoom.scale * multiplier, .025, 3.5);
  zoom.x = x - (x - zoom.x) * next / zoom.scale;
  zoom.y = y - (y - zoom.y) * next / zoom.scale;
  zoom.scale = next;
  requestRender();
}

function configure(refit = true) {
  hasWater = map.tiles.includes(TILE.water);
  rebuildComposition();
  updateNavigation();
  foliagePoint = selection = origin = destination = null;
  path = [];
  chunkX.value = String(map.originColumn);
  chunkY.value = String(map.originRow);
  profileControl.value = map.riverProfile;
  byId('summary').textContent = `${map.columns} × ${map.rows} chunks · Origine (${map.originColumn}, ${map.originRow})`;
  inspection.textContent = 'Cliquez sur le terrain pour inspecter une tuile.';
  updateRiverDiagnostics();
  status.textContent = routing ? 'Choisissez un point de départ.' : mapStatus();
  updateBiomeOverlay();
  if (refit) fit();
  else requestRender();
}

function mapStatus() {
  const present = new Set<number>();
  for (let i = 0; i < map.tiles.length; i++) if (map.tiles[i] === TILE.grass) present.add(map.biomeGroupAt[i]);
  const names = [...new Set(map.biomeGroups.filter((_, index) => present.has(index + 1)).map(group => BIOME_NAMES[group.biomeId]))];
  return `${names.length ? names.join(' · ') : blank ? 'Plaine vierge' : 'Plaine et eau'} · Tuiles de ${TILE_PIXELS} px`;
}

function updateBiomeOverlay() {
  biomes.disabled = map.biomeGroups.length === 0;
  renderMode.disabled = !composition?.elements.length;
  byId('placement-legend').hidden = renderMode.disabled || renderMode.value !== 'zones';
  byId('biome-legend').hidden = !biomes.checked || biomes.disabled;
  byId('terrain-legend').hidden = biomes.checked && !biomes.disabled;
  const params = new URLSearchParams({l: String(map.columns), h: String(map.rows), graine: map.seed,
    x: String(map.originColumn), y: String(map.originRow), colonie: reserveColony ? '1' : '0', vierge: blank ? '1' : '0',
    rivieres: map.riverProfile});
  if (biomes.checked) params.set('biomes', '1');
  if (renderMode.value !== 'complete') params.set('composition', renderMode.value);
  history.replaceState(null, '', `?${params}${location.hash}`);
}

function updateNavigation() {
  const blocked = renderMode.value === 'complete' && composition ? composition.blocked : map.blocked;
  collision = closedPassages.checked ? blockedWithClosedPassages({...map, blocked}) : blocked;
  navigation = createNavigation({...map, blocked: collision});
}

function rebuildComposition() {
  composition = composeBiomeTerrain(map, catalog, {reserveColony, edits});
  biomePainter = createBiomePainter(composition, catalog);
  const sheets = new Set(composition.elements.map(element => element.sheet));
  if (hasWater) sheets.add('water');
  animations = [...sheets].flatMap(sheet => {
    const sequence = animationForSheet(sheet, catalog);
    return sequence ? [sequence] : [];
  });
  for (const sheet of sheets) void loadCatalogImage(sheet).then(requestRender).catch(() => undefined);
}

function animationState(elapsed: number) {
  return animations.map(animation => tileAnimationFrame(animation, elapsed)).join(',');
}

function isUnderFoliage(point: Point) {
  const world = {x: point.x + map.originColumn * CHUNK_SIZE, y: point.y + map.originRow * CHUNK_SIZE};
  return composition?.decor.some(item => decorCoversPoint(composition!.elements[item.element - 1].definition, item, world)) ?? false;
}

function updateRiverDiagnostics() {
  const output = byId('river-diagnostics');
  output.hidden = true;
  if (map.originColumn !== 0 || map.originRow !== 0 || map.columns !== 2 || map.rows !== 2) return;
  const centers: Point[] = [];
  let low = Infinity, high = 0, passageWidth = 0;
  for (let x = 0; x < map.width; x++) {
    let y = map.height - 1;
    while (y >= 0 && !(map.riverFeatures[y * map.width + x] & RIVER_FEATURE.main)) y--;
    if (y < 0) return;
    centers.push({x, y});
    if (map.riverFeatures[y * map.width + x] & RIVER_FEATURE.passage) {
      passageWidth++;
      continue;
    }
    let top = y, bottom = y;
    while (top > 0 && map.tiles[(top - 1) * map.width + x] === TILE.water) top--;
    while (bottom + 1 < map.height && map.tiles[(bottom + 1) * map.width + x] === TILE.water) bottom++;
    low = Math.min(low, bottom - top + 1);
    high = Math.max(high, bottom - top + 1);
  }
  const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
  const length = centers.slice(1).reduce((sum, point, index) => sum + distance(point, centers[index]), 0);
  const sinuosity = new Intl.NumberFormat('fr-FR', {maximumFractionDigits: 2, minimumFractionDigits: 2})
    .format(length / distance(centers[0], centers[centers.length - 1]));
  const passage = passageWidth ? ` · Passage de ${passageWidth} tuiles` : '';
  output.textContent = `Sinuosité sur grille ${sinuosity} · Coupes nord-sud de ${low} à ${high} tuiles${passage}`;
  output.hidden = false;
}

function explore(x: number, y: number, refit = true) {
  if (x === map.originColumn && y === map.originRow) return;
  try {
    const shiftX = (x - map.originColumn) * CHUNK_SIZE * TILE_PIXELS * zoom.scale;
    const shiftY = (y - map.originRow) * CHUNK_SIZE * TILE_PIXELS * zoom.scale;
    const next = generateWorldWindow(x, y, map.columns, map.rows, map.seed,
      {blank, reserveColony, edits, riverProfile: map.riverProfile});
    map = next;
    if (!refit) {
      zoom.x += shiftX;
      zoom.y += shiftY;
      if (drag) { drag.ox += shiftX; drag.oy += shiftY; }
    }
    configure(refit);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'La fenêtre ne peut pas être déplacée.';
  }
}

function showBiome(target: BiomeId) {
  const name = BIOME_NAMES[target];
  try {
    const origin = findBiomeWindow(map, target, reserveColony, edits);
    if (!origin) {
      status.textContent = `Aucune région « ${name} » trouvée dans les environs pour cette graine.`;
      return;
    }
    map = generateWorldWindow(origin.x, origin.y, map.columns, map.rows, map.seed,
      {reserveColony, edits, riverProfile: 'organic'});
    blank = false;
    biomes.checked = false;
    renderMode.value = 'complete';
    configure();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : `Impossible d’afficher le biome « ${name} ».`;
  }
}

function render() {
  needsRender = false;
  if (!painter || byId('map-panel').hidden) return;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const dpr = devicePixelRatio || 1;
  const dw = Math.round(width * dpr), dh = Math.round(height * dpr);
  if (canvas.width !== dw || canvas.height !== dh) { canvas.width = dw; canvas.height = dh; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#101510';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = false;
  const x0 = bounds(Math.floor(-zoom.x / zoom.scale / TILE_PIXELS), 0, map.width);
  const y0 = bounds(Math.floor(-zoom.y / zoom.scale / TILE_PIXELS), 0, map.height);
  const x1 = bounds(Math.ceil((width - zoom.x) / zoom.scale / TILE_PIXELS), 0, map.width);
  const y1 = bounds(Math.ceil((height - zoom.y) / zoom.scale / TILE_PIXELS), 0, map.height);
  const elapsed = performance.now() - animationStart;
  const waterFrame = tileAnimationFrame(waterAnimation(), elapsed);
  renderedAnimation = animationState(elapsed);
  const worldX = map.originColumn * CHUNK_SIZE, worldY = map.originRow * CHUNK_SIZE;

  // Use the same device-pixel edge for both cells, including at a fractional zoom.
  const horizontal = Array.from({length: x1 - x0 + 1}, (_, i) => Math.round((zoom.x + (x0 + i) * TILE_PIXELS * zoom.scale) * dpr));
  const vertical = Array.from({length: y1 - y0 + 1}, (_, i) => Math.round((zoom.y + (y0 + i) * TILE_PIXELS * zoom.scale) * dpr));
  ctx.resetTransform();
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const index = y * map.width + x, col = x - x0, row = y - y0;
      const left = horizontal[col], top = vertical[row];
      const destination = {x: left, y: top, width: horizontal[col + 1] - left, height: vertical[row + 1] - top};
      if (map.tiles[index] === TILE.water) {
        if (composition && biomePainter) biomePainter.water(painter, ctx, composition.water[index], map, x, y, destination, waterFrame, elapsed);
        else painter.drawWaterCell(ctx, map, x, y, left, top, waterFrame, undefined, destination);
        continue;
      }
      if (!composition || !biomePainter?.ground(ctx, composition.ground[index], destination, worldX + x, worldY + y, 255, elapsed)) {
        painter.drawCell(ctx, map, x, y, left, top, waterFrame, destination);
      }
      if (composition?.patches[index]) biomePainter?.ground(ctx, composition.patches[index], destination,
        worldX + x, worldY + y, composition.patchMasks[index], elapsed);
    }
  }

  ctx.setTransform(dpr * zoom.scale, 0, 0, dpr * zoom.scale, zoom.x * dpr, zoom.y * dpr);
  if (biomes.checked && !biomes.disabled) {
    const colors = map.biomeGroups.map(group => {
      const [hue, saturation, light] = biomeHsl[group.biomeId];
      const tint = [...group.id].reduce((hash, character) => Math.imul(hash, 31) + character.charCodeAt(0), 0);
      return `hsl(${hue} ${saturation}% ${light + (tint >>> 0) % 17 - 8}% / .77)`;
    });
    const groupAt = (index: number) => map.tiles[index] === TILE.grass ? map.biomeGroupAt[index] : 0;
    ctx.beginPath();
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const index = y * map.width + x, current = groupAt(index);
        if (!current) continue;
        const left = x * TILE_PIXELS, top = y * TILE_PIXELS;
        ctx.fillStyle = colors[current - 1];
        ctx.fillRect(left, top, TILE_PIXELS, TILE_PIXELS);
        const east = x + 1 < map.width ? groupAt(index + 1) : 0;
        const south = y + 1 < map.height ? groupAt(index + map.width) : 0;
        if (east && east !== current) {
          ctx.moveTo(left + TILE_PIXELS, top);
          ctx.lineTo(left + TILE_PIXELS, top + TILE_PIXELS);
        }
        if (south && south !== current) {
          ctx.moveTo(left, top + TILE_PIXELS);
          ctx.lineTo(left + TILE_PIXELS, top + TILE_PIXELS);
        }
      }
    }
    ctx.strokeStyle = '#ece5c9';
    ctx.lineWidth = 1.4 / zoom.scale;
    ctx.stroke();
  }
  if (toggles.regions.checked) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const index = y * map.width + x, region = map.regions[index];
        if (map.bridges[index]) ctx.fillStyle = '#ffdb9170';
        else if (map.tiles[index] === TILE.grass && region) ctx.fillStyle = `hsla(${region % 360}, 65%, 55%, .32)`;
        else continue;
        ctx.fillRect(x * TILE_PIXELS, y * TILE_PIXELS, TILE_PIXELS, TILE_PIXELS);
      }
    }
  }
  if (toggles['river-axes'].checked) {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const feature = map.riverFeatures[y * map.width + x];
        if (!feature) continue;
        const confluence = Boolean(feature & RIVER_FEATURE.confluence);
        const passage = Boolean(feature & RIVER_FEATURE.passage);
        const basin = Boolean(feature & RIVER_FEATURE.basin);
        const mark = confluence || passage ? TILE_PIXELS : TILE_PIXELS / 2;
        ctx.fillStyle = passage ? '#e5e9899e' : basin ? '#72e1d7e8' : confluence ? '#efc391dc' : '#9bd8e0ad';
        ctx.fillRect(x * TILE_PIXELS + (TILE_PIXELS - mark) / 2, y * TILE_PIXELS + (TILE_PIXELS - mark) / 2, mark, mark);
      }
    }
  }
  if (composition && renderMode.value === 'zones') {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const zone = composition.zones[y * map.width + x];
      if (!zone) continue;
      ctx.fillStyle = zone & PLACEMENT_ZONE.shore ? '#43abbd85' : zone & PLACEMENT_ZONE.edge ? '#bc83cb85'
        : zone & PLACEMENT_ZONE.grove ? '#3a986485' : '#e8c87875';
      ctx.fillRect(x * TILE_PIXELS, y * TILE_PIXELS, TILE_PIXELS, TILE_PIXELS);
    }
    ctx.fillStyle = '#fff2bd';
    for (const item of composition.decor) ctx.fillRect((item.x - worldX) * TILE_PIXELS - 4, (item.y - worldY) * TILE_PIXELS - 4, 8, 8);
  }
  if (renderMode.value === 'complete') biomePainter?.decor(ctx, worldX, worldY, x0, y0, x1, y1);
  if (toggles.collision.checked) {
    ctx.fillStyle = 'rgba(217,70,72,.42)';
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const index = y * map.width + x;
        if (collision[index]) {
          ctx.fillRect(x * TILE_PIXELS, y * TILE_PIXELS, TILE_PIXELS, TILE_PIXELS);
        }
      }
    }
  }

  function grid(interval: number, color: string, weight: number) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = weight / zoom.scale;
    for (let x = Math.ceil(x0 / interval) * interval; x <= x1; x += interval) {
      ctx.moveTo(x * TILE_PIXELS, y0 * TILE_PIXELS);
      ctx.lineTo(x * TILE_PIXELS, y1 * TILE_PIXELS);
    }
    for (let y = Math.ceil(y0 / interval) * interval; y <= y1; y += interval) {
      ctx.moveTo(x0 * TILE_PIXELS, y * TILE_PIXELS);
      ctx.lineTo(x1 * TILE_PIXELS, y * TILE_PIXELS);
    }
    ctx.stroke();
  }
  if (toggles.grid.checked) grid(1, '#e2e8d34d', .65);
  if (toggles.chunks.checked) grid(CHUNK_SIZE, '#f3d9a3cc', 1.25);
  if (map.colony) {
    const {left, top, right, bottom} = map.colony;
    ctx.strokeStyle = '#ffd778';
    ctx.lineWidth = 1.5 / zoom.scale;
    ctx.setLineDash([6 / zoom.scale, 4 / zoom.scale]);
    ctx.strokeRect(left * TILE_PIXELS, top * TILE_PIXELS, (right - left) * TILE_PIXELS, (bottom - top) * TILE_PIXELS);
    ctx.setLineDash([]);
  }
  ctx.lineWidth = 2 / zoom.scale;
  ctx.strokeStyle = '#ffdb91';
  if (selection) ctx.strokeRect(Math.floor(selection.x) * TILE_PIXELS, Math.floor(selection.y) * TILE_PIXELS, TILE_PIXELS, TILE_PIXELS);
  if (foliageTest.checked && foliagePoint && (renderMode.value !== 'complete' || !isUnderFoliage(foliagePoint))) {
    const x = foliagePoint.x * TILE_PIXELS, y = foliagePoint.y * TILE_PIXELS;
    ctx.fillStyle = '#faebbc';
    ctx.beginPath();
    ctx.arc(x, y - 15, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 5, y - 9, 10, 12);
  }
  if (origin && path.length) {
    ctx.beginPath();
    ctx.moveTo(origin.x * TILE_PIXELS, origin.y * TILE_PIXELS);
    for (const point of path) ctx.lineTo(point.x * TILE_PIXELS, point.y * TILE_PIXELS);
    ctx.stroke();
  }
  for (const point of [origin, destination]) {
    if (!point) continue;
    ctx.beginPath();
    ctx.arc(point.x * TILE_PIXELS, point.y * TILE_PIXELS, 4.5 / zoom.scale, 0, Math.PI * 2);
    ctx.fillStyle = '#ffdb91';
    ctx.fill();
    ctx.strokeStyle = '#373322';
    ctx.stroke();
  }
  byId('zoom').textContent = `${Math.round(zoom.scale * 100)} %`;
}

function inspect(point: Point) {
  const x = Math.floor(point.x), y = Math.floor(point.y);
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return;
  const index = y * map.width + x;
  const passage = Boolean(map.riverFeatures[index] & RIVER_FEATURE.passage);
  const basin = Boolean(map.riverFeatures[index] & RIVER_FEATURE.basin);
  const material = map.bridges[index] !== BRIDGE.none ? 'Pont' : basin ? 'Bassin de confluence'
    : map.tiles[index] === TILE.water ? 'Eau' : passage ? 'Passage de terre' : 'Sol';
  const region = map.regions[index] ? ` · Région ${map.regions[index].toString(36)}` : '';
  const group = map.biomeGroups[map.biomeGroupAt[index] - 1];
  const biome = group ? ` · ${BIOME_NAMES[group.biomeId]} · Groupe ${group.id} de ${group.regions.length} régions` : '';
  const elementIndex = composition && (composition.patches[index] || composition.ground[index] || composition.water[index]);
  const element = elementIndex && composition?.elements[elementIndex - 1];
  inspection.textContent = `${material} · Tuile (${x + map.originColumn * CHUNK_SIZE}, ${y + map.originRow * CHUNK_SIZE}) · Chunk (${map.originColumn + Math.floor(x / CHUNK_SIZE)}, ${map.originRow + Math.floor(y / CHUNK_SIZE)})${region}${biome}${element ? ` · ${element.definition.name}` : ''}`;
  selection = point;
  if (foliageTest.checked) {
    foliagePoint = point;
    if (!routing) status.textContent = renderMode.value === 'complete' && isUnderFoliage(point) ? 'Silhouette masquée par le feuillage.' : 'Silhouette visible.';
  }

  if (routing) {
    if (!navigation.walkable(point.x, point.y)) {
      status.textContent = 'Ce point est bloqué. Sélectionnez une zone dégagée.';
    } else if (!origin || destination) {
      origin = point;
      destination = null;
      path = [];
      status.textContent = 'Choisissez un point d’arrivée.';
    } else {
      destination = point;
      path = navigation.findPath(origin, destination);
      let total = 0, previous = origin;
      for (const step of path) { total += Math.hypot(step.x - previous.x, step.y - previous.y); previous = step; }
      status.textContent = path.length ? `Trajet praticable · ${total.toFixed(1)} tuiles` : 'Aucun trajet praticable entre ces points.';
    }
  }
  requestRender();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const nextBlank = event.submitter?.id === 'blank-map';
    const nextSeed = seed.value.trim() || 'lisiere-de-kanamah';
    const reset = nextBlank || nextBlank !== blank || nextSeed !== map.seed || reserveColony !== colony.checked;
    map = generateWorldWindow(chunkX.valueAsNumber, chunkY.valueAsNumber, +columns.value, +rows.value, nextSeed,
      {blank: nextBlank, reserveColony: colony.checked, edits: reset ? undefined : edits, riverProfile: map.riverProfile});
    if (reset) edits.clear();
    blank = nextBlank;
    reserveColony = colony.checked;
    seed.value = map.seed;
    configure();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'La génération a échoué.';
  }
});
byId('random').addEventListener('click', () => {
  seed.value = `prairie-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
  form.requestSubmit();
});
byId('fit').addEventListener('click', fit);
profileControl.addEventListener('change', () => {
  map = generateWorldWindow(map.originColumn, map.originRow, map.columns, map.rows, map.seed,
    {blank, reserveColony, edits, riverProfile: profileControl.value as RiverProfile});
  configure(false);
});
byId('water-demo').addEventListener('click', () => {
  columns.value = rows.value = '2';
  chunkX.value = '0';
  chunkY.value = '0';
  seed.value = 'riviere-atelier';
  form.requestSubmit();
});
byId('window-desert').addEventListener('click', () => showBiome('desert'));
byId('window-snow').addEventListener('click', () => showBiome('neige'));
byId('window-west').addEventListener('click', () => explore(map.originColumn - Math.max(1, Math.floor(map.columns / 2)), map.originRow));
byId('window-east').addEventListener('click', () => explore(map.originColumn + Math.max(1, Math.floor(map.columns / 2)), map.originRow));
byId('window-north').addEventListener('click', () => explore(map.originColumn, map.originRow - Math.max(1, Math.floor(map.rows / 2))));
byId('window-south').addEventListener('click', () => explore(map.originColumn, map.originRow + Math.max(1, Math.floor(map.rows / 2))));
byId('window-home').addEventListener('click', () => {
  const x = -Math.floor(map.columns / 2), y = -Math.floor(map.rows / 2);
  if (map.originColumn === x && map.originRow === y) fit();
  else explore(x, y);
});
byId('minus').addEventListener('click', () => scaleAround(1 / 1.3, canvas.clientWidth / 2, canvas.clientHeight / 2));
byId('plus').addEventListener('click', () => scaleAround(1.3, canvas.clientWidth / 2, canvas.clientHeight / 2));
Object.values(toggles).forEach(toggle => toggle.addEventListener('change', requestRender));
biomes.addEventListener('change', () => {
  updateBiomeOverlay();
  requestRender();
});
renderMode.addEventListener('change', () => {
  updateBiomeOverlay();
  updateNavigation();
  origin = destination = null;
  path = [];
  requestRender();
});
foliageTest.addEventListener('change', () => {
  foliagePoint = null;
  if (foliageTest.checked) status.textContent = 'Clique sur le terrain pour placer la silhouette.';
  requestRender();
});
closedPassages.addEventListener('change', () => {
  updateNavigation();
  origin = destination = null;
  path = [];
  status.textContent = closedPassages.checked ? 'Passages fermés pour le test de trajet.' : 'Passages accessibles.';
  requestRender();
});
routeToggle.addEventListener('click', () => {
  routing = !routing;
  if (routing) paintTool.value = 'move';
  routeToggle.setAttribute('aria-pressed', String(routing));
  origin = destination = null;
  path = [];
  status.textContent = routing ? 'Choisissez un point de départ.' : mapStatus();
  requestRender();
});
paintTool.addEventListener('change', () => {
  if (paintTool.value === 'move') {
    status.textContent = mapStatus();
    return;
  }
  routing = false;
  routeToggle.setAttribute('aria-pressed', 'false');
  selection = origin = destination = null;
  path = [];
  status.textContent = paintTool.value === 'water' ? 'Glisse sur la carte pour dessiner l’eau.' : 'Glisse sur la carte pour remettre de l’herbe.';
  requestRender();
});

canvas.addEventListener('wheel', event => {
  event.preventDefault();
  scaleAround(Math.exp(-event.deltaY * .0016), event.offsetX, event.offsetY);
}, {passive: false});
let drag: {id: number; x: number; y: number; ox: number; oy: number; moved: boolean} | null = null;
let stroke: {id: number; point: Point; tile: TerrainTile; changed: boolean} | null = null;
function mapPoint(event: PointerEvent): Point {
  const rect = canvas.getBoundingClientRect();
  return {x: (event.clientX - rect.left - zoom.x) / zoom.scale / TILE_PIXELS,
    y: (event.clientY - rect.top - zoom.y) / zoom.scale / TILE_PIXELS};
}
function paint(event: PointerEvent) {
  if (stroke?.id !== event.pointerId) return;
  const raw = mapPoint(event);
  const point = {x: bounds(raw.x, 0, map.width - 1), y: bounds(raw.y, 0, map.height - 1)};
  if (paintTerrainStroke(map, stroke.point, point, stroke.tile, edits)) {
    stroke.changed = true;
    if (stroke.tile === TILE.water) hasWater = true;
    requestRender();
  }
  stroke.point = point;
}
canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || drag || stroke) return;
  if (paintTool.value !== 'move') {
    const point = mapPoint(event);
    if (point.x < 0 || point.y < 0 || point.x >= map.width || point.y >= map.height) return;
    stroke = {id: event.pointerId, point, tile: paintTool.value === 'water' ? TILE.water : TILE.grass, changed: false};
    canvas.setPointerCapture(event.pointerId);
    paint(event);
    return;
  }
  drag = {id: event.pointerId, x: event.clientX, y: event.clientY, ox: zoom.x, oy: zoom.y, moved: false};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if (stroke?.id === event.pointerId) { paint(event); return; }
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
  drag.moved ||= Math.hypot(dx, dy) > 4;
  if (!drag.moved) return;
  zoom.x = drag.ox + dx;
  zoom.y = drag.oy + dy;
  const pixelsPerChunk = zoom.scale * CHUNK_SIZE * TILE_PIXELS;
  const shift = (center: number, count: number) => center < count * .25 || center > count * .75
    ? Math.round(center - count / 2) : 0;
  const columnShift = shift((canvas.clientWidth / 2 - zoom.x) / pixelsPerChunk, map.columns);
  const rowShift = shift((canvas.clientHeight / 2 - zoom.y) / pixelsPerChunk, map.rows);
  if (columnShift || rowShift) explore(map.originColumn + columnShift, map.originRow + rowShift, false);
  canvas.classList.add('dragging');
  requestRender();
});
canvas.addEventListener('pointerup', event => {
  if (stroke?.id === event.pointerId) { paint(event); return; }
  if (drag?.id !== event.pointerId) return;
  if (!drag.moved) inspect(mapPoint(event));
  drag = null;
  canvas.classList.remove('dragging');
});
canvas.addEventListener('lostpointercapture', () => {
  if (stroke?.changed) {
    hasWater = map.tiles.includes(TILE.water);
    rebuildComposition();
    origin = destination = null;
    path = [];
    updateNavigation();
    updateRiverDiagnostics();
    status.textContent = 'Terrain mis à jour · Les coups de pinceau sont inclus dans l’export JSON.';
  }
  stroke = null;
  drag = null;
  canvas.classList.remove('dragging');
});
byId('export').addEventListener('click', () => {
  const {columns, rows, width, height, colony, seed} = map;
  const chunks = Array.from(terrainChunks(map), ({column, row, left, top, right, bottom}) => {
    const slice = (values: Uint8Array | Uint16Array | Uint32Array) => {
      const result: number[] = [];
      for (let y = top; y < bottom; y++) result.push(...values.subarray(y * width + left, y * width + right));
      return result;
    };
    return {
      column, row, tiles: slice(map.tiles), blocked: slice(composition?.blocked ?? map.blocked), bridges: slice(map.bridges), regions: slice(map.regions),
      biomeGroupAt: slice(map.biomeGroupAt), riverFeatures: slice(map.riverFeatures),
      ...(composition ? {ground: slice(composition.ground), patches: slice(composition.patches), patchMasks: slice(composition.patchMasks),
        water: slice(composition.water), decor: composition.decor.filter(item => Math.floor(item.x / CHUNK_SIZE) === column
          && Math.floor(item.y / CHUNK_SIZE) === row)} : {}),
    };
  });
  const data = {version: 6, chunkSize: CHUNK_SIZE, seed, riverProfile: map.riverProfile, columns, rows, width, height,
    originColumn: map.originColumn, originRow: map.originRow, colony, biomeGroups: map.biomeGroups, elements: composition?.elements, chunks};
  const href = URL.createObjectURL(new Blob([JSON.stringify(data)], {type: 'application/json'}));
  const file = document.createElement('a');
  file.href = href;
  file.download = 'kanamah-carte.json';
  file.click();
  setTimeout(() => URL.revokeObjectURL(href), 1_000);
});
new ResizeObserver(requestRender).observe(byId('viewport'));

function showPanel() {
  const sheet = location.hash === '#planche';
  const biome = location.hash === '#catalogue';
  const editor = sheet || biome;
  byId('map-panel').hidden = editor;
  byId('catalog-panel').hidden = !editor;
  byId('summary').hidden = editor;
  byId('catalog-elements').hidden = !sheet;
  byId('catalog-biome-library').hidden = byId('catalog-biome-members').hidden = byId('catalog-sheet-add').hidden
    = byId('catalog-edit-elements').hidden = sheet;
  byId('catalog-columns').dataset.view = sheet ? 'sheet' : 'biome';
  byId('catalog-heading').textContent = sheet ? 'Planche' : 'Biomes et planches';
  for (const [tab, active] of [['open-catalog', biome], ['open-sheet', sheet], ['open-map', !editor]] as const) {
    if (active) byId(tab).setAttribute('aria-current', 'page');
    else byId(tab).removeAttribute('aria-current');
  }
  if (!editor) {
    if (needsFit) fit();
    else requestRender();
  }
}
window.addEventListener('hashchange', showPanel);
showPanel();

try {
  const [meadow, water] = await Promise.all([loadCatalogImage('meadow'), loadCatalogImage('water')]);
  painter = createTerrainPainter({meadow, water});
  configure();
  mountCatalogEditor(saved => {
    if (JSON.stringify(saved) === JSON.stringify(catalog)) return;
    catalog = saved;
    updateTerrainCatalog(catalog);
    configure(false);
  });
  function animate() {
    const elapsed = performance.now() - animationStart;
    if (animations.length && !byId('map-panel').hidden && renderedAnimation !== animationState(elapsed)) requestRender();
    const next = animations.reduce((delay, animation) => Math.min(delay, animation.delayMs - elapsed % animation.delayMs), 500);
    window.setTimeout(animate, Math.max(16, next));
  }
  animate();
} catch {
  status.textContent = 'Impossible de charger les planches.';
  byId('catalog-status').textContent = status.textContent;
}
