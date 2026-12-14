let nextHelpId = 0;
const tooltip = document.createElement('div');
tooltip.className = 'setting-tooltip';
tooltip.hidden = true;
tooltip.setAttribute('aria-hidden', 'true');
document.body.append(tooltip);

let active: HTMLButtonElement | undefined;
let pinned = false;
let hideTimer: number;

function hide() {
  window.clearTimeout(hideTimer);
  active = undefined;
  pinned = false;
  tooltip.hidden = true;
}

function position() {
  if (!active) return;
  if (!active.getClientRects().length) { hide(); return; }
  const anchor = active.getBoundingClientRect();
  const width = tooltip.offsetWidth, height = tooltip.offsetHeight;
  tooltip.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, anchor.left - 10))}px`;
  tooltip.style.top = `${anchor.bottom + height + 12 < window.innerHeight ? anchor.bottom + 5 : Math.max(8, anchor.top - height - 5)}px`;
}

function closeLater(button: HTMLButtonElement) {
  window.clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    if (active === button && !pinned && document.activeElement !== button) hide();
  }, 160);
}

tooltip.addEventListener('pointerenter', () => window.clearTimeout(hideTimer));
tooltip.addEventListener('pointerleave', () => { if (active) closeLater(active); });
document.addEventListener('pointerdown', event => {
  if (active && !active.contains(event.target as Node) && !tooltip.contains(event.target as Node)) hide();
});
document.addEventListener('keydown', event => {
  if (active && event.key === 'Escape') hide();
});
window.addEventListener('scroll', position, {capture: true, passive: true});
window.addEventListener('resize', position);
window.addEventListener('hashchange', hide);

function infoButton(field: HTMLElement, label: string, text: string) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'setting-help';
  button.textContent = '?';
  button.setAttribute('aria-label', `Aide · ${label}`);
  const description = document.createElement('span');
  description.hidden = true;
  description.id = `setting-help-${++nextHelpId}`;
  description.textContent = text;
  button.setAttribute('aria-describedby', description.id);
  field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), description.id].filter(Boolean).join(' '));
  function show() {
    window.clearTimeout(hideTimer);
    if (active !== button) pinned = false;
    active = button;
    tooltip.textContent = text;
    tooltip.hidden = false;
    position();
  }
  button.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') show(); });
  button.addEventListener('pointerleave', () => closeLater(button));
  button.addEventListener('focus', show);
  button.addEventListener('blur', () => { if (active === button) hide(); });
  button.addEventListener('click', () => {
    if (active === button && pinned) { hide(); return; }
    show();
    pinned = true;
  });
  return [button, description] as const;
}

export function addSettingHelp(field: HTMLElement, text: string, label = field instanceof HTMLInputElement
  || field instanceof HTMLSelectElement ? field.labels?.[0] ?? null : null) {
  const labelText = label && Array.from(label.childNodes).filter(node => node !== field).map(node => node.textContent).join('').trim();
  const name = labelText || field.getAttribute('aria-label') || field.textContent?.trim() || 'réglage';
  const hint = infoButton(field, name, text);
  const line = document.createElement('div');
  line.className = 'setting-label';
  if (label?.classList.contains('catalog-visually-hidden')) {
    field.replaceWith(line);
    line.classList.add('setting-inline');
    line.append(field, ...hint);
  } else if (label && label.contains(field) && !(field instanceof HTMLInputElement && field.type === 'checkbox')) {
    if (!field.id) field.id = `setting-field-${nextHelpId}`;
    label.htmlFor = field.id;
    label.replaceWith(line);
    const caption = document.createElement('div');
    caption.className = 'setting-caption';
    caption.append(label, ...hint);
    line.append(caption, field);
  } else {
    (label ?? field).replaceWith(line);
    line.classList.add('setting-inline');
    line.append(label ?? field, ...hint);
  }
  return line;
}

export function settingField(label: string, field: HTMLInputElement | HTMLSelectElement, help: string) {
  const node = document.createElement('label');
  node.append(label, field);
  return addSettingHelp(field, help, node);
}

const mapHelp = {
  columns: 'Nombre de chunks affichés d’ouest en est. Ce réglage agrandit ou réduit la fenêtre d’exploration.',
  rows: 'Nombre de chunks affichés du nord au sud.',
  'chunk-x': 'Coordonnée du bord ouest de la fenêtre. Une valeur négative déplace le départ vers l’ouest.',
  'chunk-y': 'Coordonnée du bord nord de la fenêtre. Une valeur négative déplace le départ vers le nord.',
  seed: 'À réglages identiques, la même graine reproduit le même terrain. La flèche propose une nouvelle graine.',
  colony: 'Réserve les quatre chunks centraux pour l’implantation de la colonie.',
  chunks: 'Trace les limites des blocs générés pour vérifier les raccords entre chunks.',
  grid: 'Trace la grille des cases de 32 pixels du terrain.',
  collision: 'Colore les cases impraticables pour vérifier les obstacles et les passages.',
  regions: 'Affiche les régions délimitées par le réseau de rivières.',
  biomes: 'Colore les biomes et affiche les groupes de régions qui les composent.',
  'river-axes': 'Affiche les axes de rivière et les emplacements des passages qui relient les régions.',
  'closed-passages': 'Simule les passages fermés pour tester la séparation des régions et le calcul des trajets.',
  'biome-render-mode': 'Affiche la composition complète, masque les décors ou colore les zones que les règles de placement utilisent.',
  'foliage-test': 'Place un repère au clic pour voir s’il passe derrière le feuillage des décors.',
  'river-profile': 'Applique le réseau de rivières organiques ou le profil précédent à la carte affichée.',
  'paint-tool': 'Déplace la vue ou peint de l’eau et de la prairie sur la carte de test.',
  'catalog-sheet-search': 'Filtre les planches par leur nom affiché ou le nom du fichier PNG.',
  'catalog-sheet': 'Choisit la planche affichée et celle à ajouter au biome sélectionné.',
  'catalog-quarter-grid': 'Ajoute une grille de 16 pixels pour lire les quarts des raccords. Les découpes se font sur la grille de 32 pixels.',
  'catalog-element-search': 'Filtre les éléments de cette planche par nom ou catégorie.',
  'catalog-element-cut': 'Trace le rectangle de l’élément sur la planche en faisant glisser sur les cases. Un raccord garde sa taille de 3 × 4 cases.',
  'catalog-element-omit': 'Clique sur les cases à masquer dans la découpe pour écarter des tuiles voisines. Un second clic les rétablit.',
};

const formHelp = {
  'catalog-biome-properties': {name: 'Modifie le nom affiché du biome. Ses planches et sa recette restent associées à son identifiant.'},
  'catalog-biome-create': {name: 'Donne un nom au nouveau biome, puis ajoute les planches dont il pourra utiliser les éléments.'},
  'catalog-sheet-properties': {
    name: 'Nom utilisé dans la liste des planches et dans les recettes de biome.',
    type: 'Un sol définit le terrain et ses raccords. Un décor fournit des sprites à placer. Le type peut changer quand la planche est vide.',
    animated: 'Fait défiler des images de même taille, alignées de gauche à droite. Les éléments se découpent sur la première image.',
    frameCount: 'Nombre d’images qui défilent en boucle, dans l’ordre de gauche à droite.',
    columnStride: 'Largeur d’une image en cases de 32 pixels. Pour l’eau standard, chaque image fait 3 cases de large.',
    delayMs: 'Temps d’affichage de chaque image en millisecondes. 500 ms correspondent à une demi-seconde.',
  },
  'catalog-element-form': {
    name: 'Nom utilisé dans la liste des éléments et dans les règles du biome.',
    kind: 'Classe l’élément par usage sur le terrain. La catégorie Eau et berges impose un raccord automatique.',
    layout: 'Un motif se répète, un raccord de 3 × 4 choisit ses bords selon ses voisins et un sprite se place comme un objet.',
    collisionOn: 'Ajoute la zone qui empêche le passage, par exemple autour du tronc d’un arbre.',
    foliageOn: 'Ajoute la zone où le sprite passe devant le joueur et le masque, par exemple sous la couronne d’un arbre.',
  },
};

export function mountStaticSettingHelp() {
  for (const [id, text] of Object.entries(mapHelp)) addSettingHelp(document.getElementById(id)!, text);
  for (const [id, fields] of Object.entries(formHelp)) {
    const form = document.getElementById(id) as HTMLFormElement;
    for (const [name, text] of Object.entries(fields)) addSettingHelp(form.elements.namedItem(name) as HTMLElement, text);
  }
}
