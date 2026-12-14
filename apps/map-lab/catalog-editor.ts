import { CATALOG_ENDPOINT, MAP, TilesetType, animationForSheet, bundledTerrainCatalog, defaultCatalogSheet,
  terrainCatalogSchema, terrainCatalogSheet, tileAnimationFrame, type TerrainCatalog } from '@kanamah/protocol';
import { GENERATOR_VERSION, TERRAIN_PUBLICATION_ENDPOINT } from '../../packages/protocol/src/terrain-publication.ts';
import { catalogImages, catalogSources, loadCatalogImage } from './catalog-sources.ts';
import { mountBiomeRecipe } from './biome-recipe-editor.ts';
import { mountSheetElements } from './sheet-elements-editor.ts';
import './catalog.css';

const element = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const typeLabels = {[TilesetType.SOL]: 'Sol', [TilesetType.DECOR]: 'Décor'};

function rowButton(label: string, detail: string, selected: boolean, action: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'catalog-select-row';
  if (selected) button.setAttribute('aria-current', 'true');
  const title = document.createElement('strong');
  const caption = document.createElement('small');
  title.textContent = label;
  caption.textContent = detail;
  button.append(title, caption);
  button.addEventListener('click', action);
  return button;
}

export function mountCatalogEditor(onSaved: (catalog: TerrainCatalog) => void) {
  const createBiome = element<HTMLFormElement>('catalog-biome-create');
  const editBiome = element<HTMLFormElement>('catalog-biome-properties');
  const biomeName = editBiome.elements.namedItem('name') as HTMLInputElement;
  const sheetForm = element<HTMLFormElement>('catalog-sheet-properties');
  const sheetInput = (name: string) => sheetForm.elements.namedItem(name) as HTMLInputElement;
  const sheetType = sheetForm.elements.namedItem('type') as HTMLSelectElement;
  const sheetSearch = element<HTMLInputElement>('catalog-sheet-search');
  const sheetSelect = element<HTMLSelectElement>('catalog-sheet');
  const attach = element<HTMLButtonElement>('catalog-sheet-add');
  const atlas = element<HTMLCanvasElement>('catalog-atlas');
  const atlasMessage = element('catalog-atlas-message');
  const details = element<HTMLDetailsElement>('catalog-sheet-details');
  const frameCanvas = element<HTMLCanvasElement>('catalog-animation-frame');
  const save = element<HTMLButtonElement>('catalog-save');
  const reload = element<HTMLButtonElement>('catalog-reload');
  const publish = element<HTMLButtonElement>('catalog-publish');
  const rollback = element<HTMLButtonElement>('catalog-rollback');
  const previewPublished = element<HTMLButtonElement>('catalog-preview-published');

  let saved = bundledTerrainCatalog;
  let draft = structuredClone(saved);
  let revision = '';
  let busy = false;
  let published: {active: string; draft: string; generator: string; previous?: string; catalog: TerrainCatalog} | undefined;
  let previewing = false;
  let selectedBiome = draft.biomes[0]?.id;
  let sheet = draft.biomes[0]?.sheets[0] ?? 'meadow';
  let lastFrame = -1;
  const biome = () => draft.biomes.find(item => item.id === selectedBiome);
  const dirty = () => JSON.stringify(saved) !== JSON.stringify(draft);
  const recipes = mountBiomeRecipe({draft: () => draft, biome, changed: () => showState()});
  const elements = mountSheetElements({draft: () => draft,
    sheet: () => ({key: sheet, source: sourceFor(sheet), image: catalogImages.get(sheet)}),
    update: catalog => { draft = catalog; recipes.render(); }, status: message => showState(message),
    redraw: () => { const image = catalogImages.get(sheet); if (image) drawAtlas(image); },
  });

  function showState(message?: string) {
    save.disabled = busy || !revision || !dirty();
    reload.disabled = busy;
    publish.disabled = busy || !published || !revision || dirty() || published.active === published.draft;
    rollback.disabled = busy || !published?.previous;
    previewPublished.disabled = busy || !published || published.generator !== GENERATOR_VERSION;
    previewPublished.setAttribute('aria-pressed', String(previewing));
    previewPublished.textContent = previewing ? 'Prévisualiser le brouillon' : 'Prévisualiser la version publiée';
    element('catalog-publication').textContent = published
      ? `Générateur de l’atelier ${GENERATOR_VERSION} · Jeu ${published.generator} · Publication ${published.active.slice(0, 8)}`
      : 'Publication locale indisponible.';
    element('catalog-columns').inert = busy;
    element('catalog-status').textContent = message ?? (dirty() ? 'Modifications à enregistrer.' : 'Catalogue local enregistré.');
  }

  function sourceFor(key: string) {
    const stored = terrainCatalogSheet(key, draft);
    const asset = catalogSources.get(key);
    if (!asset) return stored;
    const image = catalogImages.get(key);
    const source = defaultCatalogSheet(asset.file, image?.naturalWidth ?? 0, image?.naturalHeight ?? 0);
    if (!stored) return source;
    return image ? {...stored, columns: source.columns, rows: source.rows} : stored;
  }

  function renderBiomes() {
    element('catalog-biomes').replaceChildren(...draft.biomes.map(item => {
      const row = document.createElement('li');
      row.append(rowButton(item.name || 'Biome sans nom', `${item.sheets.length} planche${item.sheets.length === 1 ? '' : 's'}`,
        item.id === selectedBiome, () => {
          selectedBiome = item.id;
          showBiome();
        }));
      return row;
    }));
  }

  function renderMembers() {
    const selected = biome();
    element('catalog-members-title').textContent = selected?.name ? `Planches · ${selected.name}` : 'Planches du biome';
    element('catalog-biome-empty').hidden = !!selected;
    element('catalog-members-groups').hidden = !selected;
    for (const [type, listId] of [[TilesetType.SOL, 'catalog-members-sol'], [TilesetType.DECOR, 'catalog-members-decor']] as const) {
      const members = (selected?.sheets ?? []).filter(key => terrainCatalogSheet(key, draft)?.type === type);
      const rows = members.map(key => {
        const source = terrainCatalogSheet(key, draft)!;
        const row = document.createElement('li');
        row.className = 'catalog-member-row';
        const view = rowButton(source.name, source.file, key === sheet, () => selectSheet(key));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'Retirer';
        remove.setAttribute('aria-label', `Retirer ${source.name} du biome`);
        remove.addEventListener('click', () => {
          if (!selected) return;
          selected.sheets = selected.sheets.filter(member => member !== key);
          const recipe = selected.recipe;
          if (recipe) {
            if (recipe.ground?.sheet === key) delete recipe.ground;
            if (recipe.water?.sheet === key) delete recipe.water;
            recipe.patches = recipe.patches.filter(rule => rule.source.sheet !== key);
            recipe.decor = recipe.decor.filter(rule => {
              if (rule.support?.sheet === key) return false;
              if (rule.variants) rule.variants = rule.variants.filter(item => item.source.sheet !== key);
              if (rule.companions) rule.companions = rule.companions.filter(item => item.source.sheet !== key);
              if (rule.source.sheet !== key) return true;
              const replacement = rule.variants?.shift();
              if (!replacement) return false;
              rule.source = replacement.source;
              rule.weight = replacement.weight;
              return true;
            });
          }
          renderBiomes();
          renderMembers();
          recipes.render();
          updateAttach();
          showState(`« ${source.name} » retirée de « ${selected.name} ». Les références associées sont retirées de sa recette.`);
        });
        row.append(view, remove);
        return row;
      });
      if (rows.length === 0) {
        const row = document.createElement('li');
        row.className = 'catalog-source catalog-member-empty';
        row.textContent = 'Aucune planche.';
        rows.push(row);
      }
      element(listId).replaceChildren(...rows);
    }
  }

  function renderSources() {
    const query = sheetSearch.value.trim().toLocaleLowerCase('fr');
    const options: HTMLOptionElement[] = [];
    let matches = 0;
    for (const [key, {file}] of catalogSources) {
      const source = sourceFor(key)!;
      const label = source.name === key ? file : `${source.name} · ${file}`;
      const match = label.toLocaleLowerCase('fr').includes(query);
      if (match) matches++;
      if (match || key === sheet) options.push(new Option(`${label} · ${typeLabels[source.type]}`, key));
    }
    if (!catalogSources.has(sheet)) options.unshift(new Option(`${sheet} · fichier introuvable`, sheet));
    sheetSelect.replaceChildren(...options);
    sheetSelect.value = sheet;
    element('catalog-sheet-count').textContent = query ? `${matches} sur ${catalogSources.size} planches` : `${catalogSources.size} planches`;
  }

  function updateAttach() {
    const selected = biome();
    const assigned = selected?.sheets.includes(sheet);
    const name = selected?.name || 'Biome sans nom';
    attach.disabled = !selected || !!assigned || !catalogImages.has(sheet);
    attach.textContent = assigned ? `Déjà dans « ${name} »` : selected ? `Ajouter à « ${name} »` : 'Ajouter au biome';
  }

  function updateSequenceFields() {
    const enabled = sheetInput('animated').checked;
    element('catalog-sheet-sequence').hidden = !enabled;
    for (const name of ['frameCount', 'columnStride', 'delayMs']) sheetInput(name).disabled = !enabled;
  }

  function fillSheetProperties() {
    const source = sourceFor(sheet);
    const image = catalogImages.get(sheet);
    sheetForm.inert = !image || !source;
    if (!source) return;
    const size = image ? ` · ${image.naturalWidth} × ${image.naturalHeight} px · ${source.columns} × ${source.rows} cases` : '';
    element('catalog-sheet-source').textContent = source.file + size;
    sheetInput('name').value = source.name;
    sheetType.value = source.type;
    sheetType.disabled = sheet === 'water';
    const sequence = animationForSheet(sheet, draft);
    sheetInput('animated').checked = !!sequence;
    sheetInput('animated').disabled = sheet === 'water' || source.type !== TilesetType.SOL;
    sheetInput('frameCount').value = String(sequence?.frameCount ?? 4);
    sheetInput('columnStride').value = String(sequence?.columnStride ?? 3);
    sheetInput('delayMs').value = String(sequence?.delayMs ?? 500);
    sheetInput('columnStride').min = sheet === 'water' ? '3' : '1';
    updateSequenceFields();
  }

  function drawAnimation() {
    const image = catalogImages.get(sheet);
    const sequence = animationForSheet(sheet, draft);
    element('catalog-animation-preview').hidden = !image || !sequence;
    if (!image || !sequence || !details.open || element('catalog-panel').hidden) return;
    const frame = tileAnimationFrame(sequence, performance.now());
    if (frame === lastFrame) return;
    lastFrame = frame;
    const width = sequence.columnStride * MAP.tile;
    frameCanvas.width = width;
    frameCanvas.height = image.naturalHeight;
    frameCanvas.getContext('2d')!.drawImage(image, width * frame, 0, width, frameCanvas.height, 0, 0, width, frameCanvas.height);
    element('catalog-animation-counter').textContent = `Image ${frame + 1} sur ${sequence.frameCount}`;
  }

  function drawAtlas(image: HTMLImageElement) {
    atlas.width = image.naturalWidth;
    atlas.height = image.naturalHeight;
    const ctx = atlas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    ctx.strokeStyle = '#d7dfcd83';
    ctx.beginPath();
    for (let x = 0; x <= atlas.width; x += MAP.tile) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, atlas.height); }
    for (let y = 0; y <= atlas.height; y += MAP.tile) { ctx.moveTo(0, y + .5); ctx.lineTo(atlas.width, y + .5); }
    ctx.stroke();
    elements.overlay(ctx);
  }

  function selectSheet(key: string) {
    sheet = key;
    lastFrame = -1;
    renderSources();
    renderMembers();
    fillSheetProperties();
    elements.refresh();
    updateAttach();
    const show = (image: HTMLImageElement) => {
      if (sheet !== key) return;
      atlas.hidden = false;
      atlasMessage.hidden = true;
      fillSheetProperties();
      elements.refresh();
      drawAtlas(image);
      updateAttach();
      drawAnimation();
    };
    const image = catalogImages.get(key);
    if (image) { show(image); return; }
    atlas.hidden = true;
    atlasMessage.hidden = false;
    atlasMessage.textContent = 'Chargement de la planche…';
    void loadCatalogImage(key).then(show).catch(() => {
      if (sheet === key) atlasMessage.textContent = 'Impossible de charger cette planche.';
    });
  }

  function showBiome(pickMember = true) {
    const selected = biome();
    editBiome.hidden = !selected;
    biomeName.value = selected?.name ?? '';
    renderBiomes();
    recipes.render();
    selectSheet(pickMember && !selected?.sheets.includes(sheet) ? selected?.sheets[0] ?? sheet : sheet);
  }

  createBiome.addEventListener('submit', event => {
    event.preventDefault();
    const field = createBiome.elements.namedItem('name') as HTMLInputElement;
    const name = field.value.trim();
    if (!name) return;
    const slug = name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '').slice(0, 80) || 'biome';
    let id = slug;
    for (let suffix = 2; draft.biomes.some(item => item.id === id); suffix++) id = `${slug}-${suffix}`;
    draft.biomes.push({id, name, sheets: []});
    selectedBiome = id;
    createBiome.reset();
    showBiome();
    showState();
  });
  editBiome.addEventListener('submit', event => event.preventDefault());
  biomeName.addEventListener('input', () => {
    const selected = biome();
    if (!selected) return;
    selected.name = biomeName.value.trim();
    renderBiomes();
    renderMembers();
    updateAttach();
    showState();
  });
  element('catalog-biome-delete').addEventListener('click', () => {
    draft.biomes = draft.biomes.filter(item => item.id !== selectedBiome);
    selectedBiome = draft.biomes[0]?.id;
    showBiome();
    showState('Biome retiré du brouillon.');
  });
  sheetSearch.addEventListener('input', renderSources);
  sheetSelect.addEventListener('change', () => selectSheet(sheetSelect.value));
  attach.addEventListener('click', () => {
    const selected = biome();
    const source = sourceFor(sheet);
    if (!selected || !source || !catalogImages.has(sheet) || selected.sheets.includes(sheet)) return;
    if (!terrainCatalogSheet(sheet, draft)) draft.sheets = {...draft.sheets, [sheet]: source};
    selected.sheets.push(sheet);
    renderBiomes();
    renderMembers();
    recipes.render();
    updateAttach();
    showState(`« ${source.name} » ajoutée à « ${selected.name} ». Enregistre le JSON pour conserver l’ajout.`);
  });

  sheetType.addEventListener('change', () => {
    const toggle = sheetInput('animated');
    toggle.disabled = sheetType.value !== TilesetType.SOL;
    if (toggle.disabled) toggle.checked = false;
    updateSequenceFields();
  });
  sheetInput('animated').addEventListener('change', updateSequenceFields);
  sheetForm.addEventListener('submit', event => {
    event.preventDefault();
    const source = sourceFor(sheet);
    const name = sheetInput('name').value.trim();
    if (!source || !catalogImages.has(sheet) || !name) return;
    const animation = sheetInput('animated').checked ? {
      frameCount: sheetInput('frameCount').valueAsNumber, columnStride: sheetInput('columnStride').valueAsNumber,
      delayMs: sheetInput('delayMs').valueAsNumber,
    } : undefined;
    if (animation && animation.frameCount * animation.columnStride > source.columns) {
      showState('Les images de l’animation dépassent la largeur de la planche.');
      return;
    }
    if (sheetType.value !== source.type && source.elements?.length) {
      showState('Retire les éléments de la planche avant de changer son type.');
      return;
    }
    draft.sheets = {...draft.sheets, [sheet]: {...source, name, type: sheetType.value as TilesetType, animation}};
    selectSheet(sheet);
    recipes.render();
    showState('Paramètres appliqués au brouillon.');
  });
  window.setInterval(drawAnimation, 50);

  async function requestCatalog(method: 'GET' | 'PUT', payload?: TerrainCatalog) {
    busy = true;
    showState(method === 'GET' ? 'Lecture du fichier local…' : 'Enregistrement du JSON…');
    let message: string;
    try {
      const response = await fetch(CATALOG_ENDPOINT, method === 'GET' ? {cache: 'no-store'} : {
        method, headers: {'Content-Type': 'application/json', 'If-Match': revision}, body: JSON.stringify(payload),
      });
      const version = response.headers.get('ETag');
      const result = await response.json().catch(() => null);
      if (!response.ok || !version) throw new Error(result?.error ?? 'L’enregistrement local est disponible avec npm run dev:map.');
      saved = terrainCatalogSchema.parse(result);
      draft = structuredClone(saved);
      revision = version;
      selectedBiome = biome()?.id ?? draft.biomes[0]?.id;
      await refreshPublication();
      onSaved(previewing && published ? published.catalog : saved);
      showBiome(false);
      message = method === 'GET' ? 'Catalogue chargé depuis le fichier local.' : 'Catalogue enregistré dans terrain-catalog.json.';
    } catch (error) {
      message = error instanceof Error ? error.message : 'Le fichier local est inaccessible.';
    } finally {
      busy = false;
    }
    showState(message);
  }

  async function refreshPublication() {
    try {
      const response = await fetch(TERRAIN_PUBLICATION_ENDPOINT, {cache: 'no-store'});
      if (!response.ok) throw new Error('Publication indisponible.');
      const result = await response.json();
      published = {...result, catalog: terrainCatalogSchema.parse(result.catalog)};
    } catch {
      published = undefined;
    }
    if (published?.generator !== GENERATOR_VERSION) previewing = false;
  }

  async function activate(method: 'PUT' | 'PATCH') {
    if (!published || busy) return;
    busy = true;
    showState('Activation de la publication…');
    let message: string;
    try {
      const response = await fetch(TERRAIN_PUBLICATION_ENDPOINT, {
        method, headers: {'If-Match': revision, 'If-Match-Publication': published.active},
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error ?? 'La publication a échoué.');
      }
      await refreshPublication();
      if (previewing && published) onSaved(published.catalog);
      message = method === 'PATCH' ? 'Publication précédente réactivée pour les prochaines parties.'
        : 'Carte publiée pour les prochaines parties.';
    } catch (error) {
      message = error instanceof Error ? error.message : 'La publication a échoué.';
    } finally { busy = false; }
    showState(message);
  }

  publish.addEventListener('click', () => void activate('PUT'));
  rollback.addEventListener('click', () => void activate('PATCH'));
  previewPublished.addEventListener('click', () => {
    if (!published) return;
    previewing = !previewing;
    onSaved(previewing ? published.catalog : saved);
    showState(previewing ? 'La carte prévisualise la publication active.' : 'La carte prévisualise le brouillon enregistré.');
  });
  save.addEventListener('click', () => {
    const validated = terrainCatalogSchema.safeParse(draft);
    if (!validated.success) { showState(validated.error.issues[0].message); return; }
    void requestCatalog('PUT', validated.data);
  });
  reload.addEventListener('click', () => {
    if (dirty() && !window.confirm('Relire le fichier et abandonner les modifications en cours ?')) return;
    void requestCatalog('GET');
  });
  window.addEventListener('beforeunload', event => { if (dirty()) event.preventDefault(); });
  window.addEventListener('hashchange', () => {
    if (location.hash === '#planche') {
      elements.refresh();
      const image = catalogImages.get(sheet);
      if (image) drawAtlas(image);
    }
  });
  showBiome();
  void requestCatalog('GET');
}
