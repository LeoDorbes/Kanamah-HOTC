import { DECOR_HABITATS, elementRefKey, emptyBiomeRecipe, PATCH_HABITATS, terrainCatalogSheet,
  type ElementRef, type SheetElement, type TerrainBiome, type TerrainCatalog } from '@kanamah/protocol';
import {settingField} from './setting-help.ts';

type Choice = {ref: ElementRef; element: SheetElement; label: string};

export function mountBiomeRecipe(options: {draft(): TerrainCatalog; biome(): TerrainBiome | undefined; changed(): void}) {
  const details = document.getElementById('catalog-recipe')!;
  const fields = document.getElementById('catalog-recipe-fields')!;
  const openSections = new Set<string>();

  function select(label: string, help: string, entries: [string, string][], value: string, changed: (key: string) => void) {
    const field = document.createElement('select');
    for (const [key, name] of entries) field.add(new Option(name, key));
    field.value = value;
    field.addEventListener('change', () => changed(field.value));
    return settingField(label, field, help);
  }
  function number(label: string, help: string, value: number, min: number, max: number, changed: (value: number) => void) {
    const field = document.createElement('input');
    field.type = 'number';
    field.min = String(min);
    field.max = String(max);
    field.step = '1';
    field.value = String(value);
    field.addEventListener('change', () => {
      if (field.value && field.checkValidity()) { value = field.valueAsNumber; changed(value); }
      else field.value = String(value);
    });
    return settingField(label, field, help);
  }
  function button(label: string, action: () => void, disabled = false) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = label;
    control.disabled = disabled;
    control.addEventListener('click', action);
    return control;
  }
  function section(key: string, title: string, ...children: Node[]) {
    const node = document.createElement('details'), summary = document.createElement('summary');
    const body = document.createElement('div');
    body.className = 'catalog-rule-options';
    summary.textContent = title;
    node.className = 'catalog-rule-section';
    node.open = openSections.has(key);
    node.addEventListener('toggle', () => {
      if (node.open) openSections.add(key);
      else openSections.delete(key);
    });
    body.append(...children);
    node.append(summary, body);
    return node;
  }

  function render() {
    const biome = options.biome();
    details.hidden = !biome;
    fields.replaceChildren();
    if (!biome) return;
    const current = biome.recipe ?? emptyBiomeRecipe();
    const update = () => { biome.recipe = current; options.changed(); };
    const choices: Choice[] = biome.sheets.flatMap(sheet => {
      const source = terrainCatalogSheet(sheet, options.draft());
      return (source?.elements ?? []).map(element => ({ref: {sheet, element: element.id}, element, label: `${element.name} · ${source!.name}`}));
    });
    const grounds = choices.filter(({element}) => element.layout === 'tile' && element.kind !== 'water');
    const waters = choices.filter(({element}) => element.kind === 'water');
    const patches = choices.filter(({element}) => element.layout !== 'sprite' && element.kind !== 'water');
    const decors = choices.filter(({element}) => element.layout === 'sprite');

    function choose(label: string, help: string, entries: Choice[], value: ElementRef | undefined,
      change: (source?: ElementRef) => void, empty?: string) {
      const names = entries.map(({ref, label}) => [elementRefKey(ref), label] as [string, string]);
      if (empty) names.unshift(['', empty]);
      return select(label, help, names, value ? elementRefKey(value) : '', key => {
        change(entries.find(({ref}) => elementRefKey(ref) === key)?.ref);
        update();
      });
    }
    function group(title: string, ...children: Node[]) {
      const node = document.createElement('fieldset'), legend = document.createElement('legend');
      node.className = 'catalog-rule';
      legend.textContent = title;
      node.append(legend, ...children);
      return node;
    }
    function remove<T>(rules: T[], rule: T) {
      return button('Retirer la règle', () => { rules.splice(rules.indexOf(rule), 1); update(); render(); });
    }

    fields.append(
      choose('Sol principal', 'Motif de base posé sur la terre avant les variantes de sol et les décors.',
        grounds, current.ground, source => { current.ground = source; }, 'Prairie de référence'),
      choose('Eau et berges', 'Choisit le raccord qui dessine l’eau et ses bords dans le biome.',
        waters, current.water, source => { current.water = source; }, 'Eau de référence'),
      number('Largeur des transitions (cases)', 'Distance sur laquelle les sols voisins se mêlent à la lisière. À 0, la limite du biome reste franche.',
        current.transition, 0, 8, value => { current.transition = value; update(); }),
      number('Seuil des bosquets (%)', 'Une valeur basse étend les zones classées en bosquet. Une valeur haute agrandit le terrain ouvert. La densité de chaque décor se règle dans sa propre règle.',
        Math.round((current.groveThreshold ?? .51) * 100), 25, 75, value => { current.groveThreshold = value / 100; update(); }),
    );
    for (const [index, rule] of current.patches.entries()) {
      fields.append(group(`Variante de sol ${index + 1}`,
        choose('Élément', 'Motif ou raccord à appliquer par plaques sur le sol principal.',
          patches, rule.source, source => { if (source) rule.source = source; }),
        select('Zone', 'Limite cette variante aux cases de rive, aux lisières de biome ou à tout le terrain admissible.',
          Object.entries(PATCH_HABITATS), rule.habitat, key => { rule.habitat = key as typeof rule.habitat; update(); }),
        number('Échelle des plaques (cases)', 'Taille caractéristique des plaques. Une valeur élevée produit de grandes zones continues.',
          rule.scale, 4, 80, value => { rule.scale = value; update(); }),
        number('Couverture cible (%)', 'Part souhaitée de la zone admissible couverte par ce motif. Le résultat varie avec le terrain et les autres variantes.',
          Math.round(rule.coverage * 100), 0, 100, value => { rule.coverage = value / 100; update(); }),
        remove(current.patches, rule),
      ));
    }
    fields.append(button('Ajouter une variante de sol', () => {
      current.patches.push({id: crypto.randomUUID(), source: patches[0].ref, habitat: 'any', scale: 24, coverage: .25});
      update(); render();
    }, !patches.length || current.patches.length >= 16));
    for (const [index, rule] of current.decor.entries()) {
      const variants = rule.variants ?? [];
      const companions = rule.companions ?? [];
      const weightHelp = 'Poids relatif dans le tirage des variantes de cette règle. Un poids de 60 compte deux fois plus qu’un poids de 30.';
      const variantFields = section(`${rule.id}/variants`, `Variantes (${variants.length})`,
        ...(variants.length ? [
          number('Poids du décor principal', weightHelp, rule.weight ?? 50, 1, 100, value => { rule.weight = value; update(); }),
          ...variants.map((item, index) => group(`Variante ${index + 1}`,
            choose('Élément', 'Sprite qui peut remplacer le décor principal au même emplacement et avec la même densité.',
              decors, item.source, source => { if (source) item.source = source; }),
            number('Poids', weightHelp, item.weight, 1, 100, value => { item.weight = value; update(); }),
            button('Retirer cette variante', () => { variants.splice(index, 1); update(); render(); }),
          )),
        ] : []),
        button('Ajouter une variante de décor', () => {
          const used = new Set([rule.source, ...variants.map(item => item.source)].map(elementRefKey));
          const source = decors.find(item => !used.has(elementRefKey(item.ref)))?.ref ?? decors[0].ref;
          variants.push({source, weight: 25});
          rule.variants = variants;
          update(); render();
        }, !decors.length || variants.length >= 8),
      );
      const companionFields = section(`${rule.id}/companions`, `Décors associés (${companions.length})`,
        ...companions.map((item, index) => group(`Décor associé ${index + 1}`,
          choose('Élément', 'Sprite que le générateur essaie de placer près d’un décor déjà accepté par cette règle.',
            decors, item.source, source => { if (source) item.source = source; }),
          number('Rayon (cases)', 'Distance maximale au décor principal. Le placement reste dans la même région.',
            item.radius, 2, 6, value => { item.radius = value; update(); }),
          number('Chance (%)', 'Probabilité de chercher un emplacement pour ce décor associé autour du décor principal.',
            Math.round(item.chance * 100), 0, 100, value => { item.chance = value / 100; update(); }),
          button('Retirer ce décor associé', () => { companions.splice(index, 1); update(); render(); }),
        )),
        button('Ajouter un décor associé', () => {
          const source = decors.find(item => item.element.kind === 'plant')?.ref ?? decors[0].ref;
          companions.push({id: crypto.randomUUID(), source, radius: 4, chance: .45});
          rule.companions = companions;
          update(); render();
        }, !decors.length || companions.length >= 4),
      );
      fields.append(group(`Placement de décor ${index + 1}`,
        choose('Élément', 'Sprite que le générateur placera avec son pied, sa collision et son feuillage éventuels.',
          decors, rule.source, source => { if (source) rule.source = source; }),
        select('Répartition', 'Choisit où chercher des emplacements pour le décor : bosquets, terrain ouvert, rives ou lisières.',
          Object.entries(DECOR_HABITATS), rule.habitat, key => { rule.habitat = key as typeof rule.habitat; update(); }),
        choose('Support', 'Réserve le placement aux cases qui utilisent ce sol. « Tous les sols » accepte tous les terrains secs admissibles.',
          patches, rule.support, source => { rule.support = source; }, 'Tous les sols'),
        number('Espacement (cases)', 'Taille de la grille de recherche des emplacements. Une valeur élevée espace les décors de cette règle.',
          rule.spacing, 2, 16, value => { rule.spacing = value; update(); }),
        number('Densité (%)', 'Probabilité de placer un décor à chaque emplacement candidat, si le terrain et les collisions le permettent.',
          Math.round(rule.density * 100), 0, 100, value => { rule.density = value / 100; update(); }),
        variantFields, companionFields,
        remove(current.decor, rule),
      ));
    }
    fields.append(button('Ajouter un placement de décor', () => {
      current.decor.push({id: crypto.randomUUID(), source: decors[0].ref, habitat: 'grove', density: .55, spacing: 5});
      update(); render();
    }, !decors.length || current.decor.length >= 24));
  }
  return {render};
}
