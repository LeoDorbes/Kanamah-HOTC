import { animationForSheet, DECOR_KINDS, MAP, recipeSources, sheetElementSchema, SOL_KINDS, terrainCatalogSchema,
  tileAnimationFrame, TilesetType, type CatalogSheetMetadata, type SheetElement, type TerrainCatalog } from '@kanamah/protocol';
import {settingField} from './setting-help.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const params = ['X', 'Y', 'Width', 'Height'] as const;
const rectLabels = {X: 'Colonne', Y: 'Ligne', Width: 'Largeur', Height: 'Hauteur'};
const rectHelp = {
  X: 'Colonne du bord gauche, en cases de 32 pixels. La première colonne vaut 0.',
  Y: 'Ligne du bord supérieur, en cases de 32 pixels. La première ligne vaut 0.',
  Width: 'Nombre de cases de la découpe de gauche à droite.',
  Height: 'Nombre de cases de la découpe de haut en bas.',
};
const zoneHelp = {
  X: 'Distance du bord gauche de la découpe au début de la zone, en cases. 0,5 représente une demi-case.',
  Y: 'Distance du bord supérieur de la découpe au début de la zone, en cases. 0,5 représente une demi-case.',
  Width: 'Largeur de la zone, en cases. Elle doit tenir dans la découpe.',
  Height: 'Hauteur de la zone, en cases. Elle doit tenir dans la découpe.',
};

export function mountSheetElements(options: {
  draft(): TerrainCatalog;
  sheet(): {key: string; source?: CatalogSheetMetadata; image?: HTMLImageElement};
  update(catalog: TerrainCatalog): void;
  status(message: string): void;
  redraw(): void;
}) {
  const pane = byId('catalog-elements');
  const atlas = byId<HTMLCanvasElement>('catalog-atlas');
  const form = byId<HTMLFormElement>('catalog-element-form');
  const list = byId('catalog-element-list');
  const search = byId<HTMLInputElement>('catalog-element-search');
  const create = byId<HTMLButtonElement>('catalog-element-new');
  const remove = byId<HTMLButtonElement>('catalog-element-delete');
  const cut = byId<HTMLButtonElement>('catalog-element-cut');
  const exclude = byId<HTMLButtonElement>('catalog-element-omit');
  const quarterGrid = byId<HTMLInputElement>('catalog-quarter-grid');
  const preview = byId<HTMLCanvasElement>('catalog-element-canvas');
  const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const kind = form.elements.namedItem('kind') as HTMLSelectElement;
  const layout = form.elements.namedItem('layout') as HTMLSelectElement;

  let selectedSheet = '', selected = '';
  let working: SheetElement | undefined;
  let tool: 'cut' | 'omit' | undefined, drag: {id: number; x: number; y: number} | undefined;
  let renderedFrame = -1;

  function numberField(parent: HTMLElement, label: string, help: string, name: string, min: number, step: number) {
    const field = document.createElement('input');
    field.name = name;
    field.type = 'number';
    field.min = String(min);
    field.step = String(step);
    field.required = true;
    parent.append(settingField(label, field, help));
  }
  for (const suffix of params) numberField(byId('catalog-element-rect'), rectLabels[suffix], rectHelp[suffix], `rect${suffix}`, suffix === 'X' || suffix === 'Y' ? 0 : 1, 1);
  numberField(byId('catalog-element-anchor'), 'Pied X', 'Position horizontale du point posé au sol, en cases depuis la gauche du sprite.', 'anchorX', 0, .01);
  numberField(byId('catalog-element-anchor'), 'Pied Y', 'Position verticale du point posé au sol, en cases depuis le haut du sprite.', 'anchorY', 0, .01);
  for (const field of ['collision', 'foliage'] as const) {
    for (const suffix of params) numberField(byId(`catalog-element-${field}`), suffix === 'X' || suffix === 'Y' ? suffix : rectLabels[suffix],
      zoneHelp[suffix], `${field}${suffix}`, suffix === 'X' || suffix === 'Y' ? 0 : .01, .01);
  }

  function users(id: string) {
    return options.draft().biomes.filter(biome => biome.recipe && recipeSources(biome.recipe)
      .some(({source}) => source.sheet === selectedSheet && source.element === id)).map(biome => biome.name);
  }

  function showFields() {
    const decor = layout.value === 'sprite';
    byId('catalog-element-decor').hidden = !decor;
    input('anchorX').disabled = input('anchorY').disabled = !decor;
    for (const field of ['collision', 'foliage'] as const) {
      const on = decor && input(`${field}On`).checked;
      byId(`catalog-element-${field}`).hidden = !on;
      for (const suffix of params) input(`${field}${suffix}`).disabled = !on;
    }
    exclude.disabled = layout.value === 'autotile';
    if (exclude.disabled && tool === 'omit') setTool(undefined);
  }

  function fill(element: SheetElement | undefined) {
    working = element ? structuredClone(element) : undefined;
    form.hidden = !element;
    if (!element) return;
    const {source} = options.sheet();
    const isDecor = source?.type === TilesetType.DECOR;
    kind.replaceChildren(...Object.entries(isDecor ? DECOR_KINDS : SOL_KINDS).map(([key, label]) => new Option(label, key)));
    layout.replaceChildren(...(isDecor ? [new Option('Sprite', 'sprite')] : [new Option('Motif de sol', 'tile'), new Option('Raccord 3 × 4', 'autotile')]));
    kind.value = element.kind;
    layout.value = element.layout;
    input('name').value = element.name;
    fillRect(element.rect);
    input('anchorX').value = String(element.anchor?.x ?? element.rect.width / 2);
    input('anchorY').value = String(element.anchor?.y ?? element.rect.height);
    for (const field of ['collision', 'foliage'] as const) {
      input(`${field}On`).checked = !!element[field];
      const box = element[field] ?? {x: 0, y: 0, width: 1, height: 1};
      for (const suffix of params) input(`${field}${suffix}`).value = String(box[suffix.toLowerCase() as keyof typeof box]);
    }
    const used = users(element.id);
    byId('catalog-element-usage').textContent = used.length ? `Utilisé par ${used.join(', ')}.` : '';
    remove.disabled = used.length > 0 || !source?.elements?.some(item => item.id === element.id);
    showFields();
    renderedFrame = -1;
  }

  function fillRect(rect: SheetElement['rect']) {
    for (const suffix of params) input(`rect${suffix}`).value = String(rect[suffix.toLowerCase() as keyof typeof rect]);
  }

  function box(prefix: string) {
    return {x: input(`${prefix}X`).valueAsNumber, y: input(`${prefix}Y`).valueAsNumber,
      width: input(`${prefix}Width`).valueAsNumber, height: input(`${prefix}Height`).valueAsNumber};
  }

  function read(): SheetElement | undefined {
    if (!working) return;
    const sprite = layout.value === 'sprite';
    return {...working, name: input('name').value, kind: kind.value as SheetElement['kind'], layout: layout.value as SheetElement['layout'],
      rect: box('rect'), omit: layout.value === 'autotile' ? undefined : working.omit,
      anchor: sprite ? {x: input('anchorX').valueAsNumber, y: input('anchorY').valueAsNumber} : undefined,
      collision: sprite && input('collisionOn').checked ? box('collision') : undefined,
      foliage: sprite && input('foliageOn').checked ? box('foliage') : undefined};
  }

  function refresh() {
    const {key, source, image} = options.sheet();
    const elements = source?.elements ?? [];
    if (key !== selectedSheet) {
      selectedSheet = key;
      search.value = '';
      selected = elements[0]?.id ?? '';
      fill(elements[0]);
      setTool(undefined);
    } else if (selected) {
      fill(elements.find(element => element.id === selected) ?? working);
    }
    create.disabled = !source || !image;
    renderList(elements);
    drawPreview();
  }

  function renderList(elements: SheetElement[]) {
    const words = (value: string) => value.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{Diacritic}/gu, '');
    const query = words(search.value.trim());
    const labels = {...SOL_KINDS, ...DECOR_KINDS};
    const results = elements.filter(element => words(`${element.name} ${labels[element.kind]}`).includes(query));
    list.replaceChildren(...results.map(element => {
      const li = document.createElement('li'), button = document.createElement('button');
      button.type = 'button';
      button.className = 'catalog-select-row';
      button.textContent = element.name;
      const type = document.createElement('small');
      type.textContent = labels[element.kind];
      button.append(type);
      if (selected === element.id) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => {
        selected = element.id;
        fill(element);
        setTool(undefined);
        list.querySelector('[aria-current]')?.removeAttribute('aria-current');
        button.setAttribute('aria-current', 'true');
        options.redraw();
        drawPreview();
        const board = atlas.parentElement!;
        const tileHeight = atlas.clientHeight / atlas.height * MAP.tile;
        if (tileHeight) {
          const top = element.rect.y * tileHeight;
          const bottom = top + element.rect.height * tileHeight;
          if (top < board.scrollTop || bottom > board.scrollTop + board.clientHeight) board.scrollTop = Math.max(0, top - 12);
        }
      });
      li.append(button);
      return li;
    }));
    if (query && !results.length) {
      const empty = document.createElement('li');
      empty.className = 'catalog-source';
      empty.textContent = 'Aucun élément correspondant.';
      list.append(empty);
    }
  }
  search.addEventListener('input', () => renderList(options.sheet().source?.elements ?? []));

  function setTool(next: typeof tool) {
    tool = next;
    atlas.dataset.tool = tool ?? '';
    cut.setAttribute('aria-pressed', String(tool === 'cut'));
    exclude.setAttribute('aria-pressed', String(tool === 'omit'));
  }

  function drawPreview() {
    if (pane.hidden || form.hidden) return;
    const {key, image} = options.sheet(), element = read();
    if (!image || !element || !sheetElementSchema.safeParse({...element, name: element.name.trim() || 'Aperçu'}).success) {
      preview.hidden = true;
      return;
    }
    const animation = animationForSheet(key, options.draft());
    const frame = animation ? tileAnimationFrame(animation, performance.now()) : 0;
    if (frame === renderedFrame) return;
    renderedFrame = frame;
    const {rect, omit, collision, foliage, anchor} = element, tile = MAP.tile;
    const x = rect.x + frame * (animation?.columnStride ?? 0);
    preview.hidden = x + rect.width > image.naturalWidth / tile || rect.y + rect.height > image.naturalHeight / tile;
    if (preview.hidden) return;
    preview.width = rect.width * tile;
    preview.height = rect.height * tile;
    const ctx = preview.getContext('2d')!;
    ctx.drawImage(image, x * tile, rect.y * tile, preview.width, preview.height, 0, 0, preview.width, preview.height);
    for (const cell of omit ?? []) ctx.clearRect(cell % rect.width * tile, Math.floor(cell / rect.width) * tile, tile, tile);
    for (const [area, color] of [[collision, '#f08074'], [foliage, '#90da93']] as const) if (area) {
      ctx.strokeStyle = color;
      ctx.strokeRect(area.x * tile, area.y * tile, area.width * tile, area.height * tile);
    }
    if (anchor) {
      ctx.fillStyle = '#ffdb91';
      ctx.fillRect(anchor.x * tile - 2, Math.min(preview.height - 4, anchor.y * tile - 2), 4, 4);
    }
  }

  function overlay(ctx: CanvasRenderingContext2D) {
    if (pane.hidden) return;
    const tile = MAP.tile;
    if (quarterGrid.checked) {
      ctx.strokeStyle = '#bcdbe06b';
      ctx.beginPath();
      for (let x = tile / 2; x < atlas.width; x += tile) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, atlas.height); }
      for (let y = tile / 2; y < atlas.height; y += tile) { ctx.moveTo(0, y + .5); ctx.lineTo(atlas.width, y + .5); }
      ctx.stroke();
    }
    const element = read();
    if (!element) return;
    const {x, y, width, height} = element.rect;
    ctx.fillStyle = '#e0c58d36';
    ctx.fillRect(x * tile, y * tile, width * tile, height * tile);
    ctx.fillStyle = '#a64c55a0';
    for (const cell of element.omit ?? []) ctx.fillRect((x + cell % width) * tile, (y + Math.floor(cell / width)) * tile, tile, tile);
    ctx.strokeStyle = '#ffe3a2';
    ctx.strokeRect(x * tile + .5, y * tile + .5, width * tile - 1, height * tile - 1);
  }

  function redraw() { renderedFrame = -1; options.redraw(); drawPreview(); }
  quarterGrid.addEventListener('change', redraw);
  cut.addEventListener('click', () => setTool(tool === 'cut' ? undefined : 'cut'));
  exclude.addEventListener('click', () => setTool(tool === 'omit' ? undefined : 'omit'));
  form.addEventListener('input', () => {
    showFields();
    redraw();
  });
  kind.addEventListener('change', () => {
    if (kind.value === 'water') layout.value = 'autotile';
    if (layout.value === 'autotile') fillRect({...box('rect'), width: 3, height: 4});
    showFields();
    redraw();
  });
  layout.addEventListener('change', () => {
    if (layout.value === 'autotile') fillRect({...box('rect'), width: 3, height: 4});
    if (working) working.omit = undefined;
    showFields();
    redraw();
  });

  function gridPoint(event: PointerEvent) {
    const bounds = atlas.getBoundingClientRect();
    return {x: Math.floor((event.clientX - bounds.left) * atlas.width / bounds.width / MAP.tile),
      y: Math.floor((event.clientY - bounds.top) * atlas.height / bounds.height / MAP.tile)};
  }
  atlas.addEventListener('pointerdown', event => {
    const element = read();
    if (pane.hidden || event.button !== 0 || !element || !tool || !working) return;
    const {x, y} = gridPoint(event);
    if (tool === 'omit') {
      const {rect} = element;
      if (x < rect.x || y < rect.y || x >= rect.x + rect.width || y >= rect.y + rect.height) return;
      const cell = (y - rect.y) * rect.width + x - rect.x;
      const omitted = new Set(working.omit);
      if (omitted.has(cell)) omitted.delete(cell);
      else if (omitted.size + 1 < rect.width * rect.height) omitted.add(cell);
      working.omit = [...omitted].sort((a, b) => a - b);
      redraw();
      return;
    }
    drag = {id: event.pointerId, x, y};
    working.omit = undefined;
    atlas.setPointerCapture(event.pointerId);
    updateDrag(event);
  });
  function updateDrag(event: PointerEvent) {
    if (!drag || drag.id !== event.pointerId) return;
    const last = gridPoint(event);
    const {source} = options.sheet();
    if (!source) return;
    const columns = animationForSheet(selectedSheet, options.draft())?.columnStride ?? source.columns;
    const bound = (n: number, end: number) => Math.max(0, Math.min(n, end - 1));
    const ax = bound(drag.x, columns), ay = bound(drag.y, source.rows);
    const bx = bound(last.x, columns), by = bound(last.y, source.rows);
    const rect = layout.value === 'autotile' ? {x: bound(ax, columns - 2), y: bound(ay, source.rows - 3), width: 3, height: 4}
      : {x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.min(12, Math.abs(ax - bx) + 1), height: Math.min(12, Math.abs(ay - by) + 1)};
    fillRect(rect);
    if (layout.value === 'sprite') { input('anchorX').value = String(rect.width / 2); input('anchorY').value = String(rect.height); }
    redraw();
  }
  atlas.addEventListener('pointermove', updateDrag);
  atlas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    updateDrag(event);
    drag = undefined;
    setTool(undefined);
  });
  atlas.addEventListener('lostpointercapture', () => { drag = undefined; });

  create.addEventListener('click', () => {
    const {source} = options.sheet();
    if (!source) return;
    const sprite = source.type === TilesetType.DECOR;
    selected = crypto.randomUUID();
    fill({id: selected, name: 'Nouvel élément', kind: sprite ? 'prop' : 'surface', layout: sprite ? 'sprite' : 'tile', rect: {x: 0, y: 0, width: 1, height: 1}});
    setTool('cut');
    input('name').focus();
    input('name').select();
    redraw();
  });

  function saveElements(elements: SheetElement[], message: string) {
    const {key, source} = options.sheet(), draft = options.draft();
    if (!source) return;
    const parsed = terrainCatalogSchema.safeParse({...draft, sheets: {...draft.sheets, [key]: {...source, elements}}});
    if (!parsed.success) { options.status(parsed.error.issues[0].message); return; }
    options.update(parsed.data);
    refresh();
    redraw();
    options.status(message);
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const element = read(), source = options.sheet().source;
    if (!element || !source) return;
    const all = source.elements ?? [];
    const elements = all.some(item => item.id === element.id) ? all.map(item => item.id === element.id ? element : item) : [...all, element];
    saveElements(elements, 'Découpe appliquée au brouillon. Enregistre le JSON pour la conserver.');
  });
  remove.addEventListener('click', () => {
    const source = options.sheet().source;
    if (!source || users(selected).length) return;
    const elements = (source.elements ?? []).filter(item => item.id !== selected);
    selected = elements[0]?.id ?? '';
    fill(elements[0]);
    saveElements(elements, 'Élément retiré du brouillon.');
  });
  window.setInterval(drawPreview, 60);
  return {refresh, overlay};
}
