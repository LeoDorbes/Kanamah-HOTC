import { EQUIPMENT_SLOTS, INVENTORY, acceptsItem, itemAt, type Command, type InventoryView, type ItemId, type ItemLocation } from '@kanamah/protocol';

const starterItems: ItemId[] = ['pendant', 'band', 'cap', 'armor', 'leggings', 'boots', 'sword'];

export function createInventory(): InventoryView {
  const cells = Array.from({ length: INVENTORY.capacity }, (_, index) => starterItems[index] ?? null);
  const equipment = Object.fromEntries(EQUIPMENT_SLOTS.map(slot => [slot.id, null])) as InventoryView['equipment'];
  return { revision: 0, cells, equipment };
}

function setItem(inventory: InventoryView, location: ItemLocation, item: ItemId | null) {
  if (location.area === 'bag') inventory.cells[location.index] = item;
  else inventory.equipment[location.slot] = item;
}

export function transferItem(inventory: InventoryView, { from, to, revision }: Extract<Command, { type: 'transferItem' }>) {
  if (inventory.revision !== revision) throw new Error('Votre inventaire a changé. Réessayez.');
  const item = itemAt(inventory, from);
  if (!item) throw new Error('Cet emplacement est vide.');

  if (to.area === 'discard') {
    setItem(inventory, from, null);
  } else {
    const other = itemAt(inventory, to);
    if (!acceptsItem(to, item) || (other && !acceptsItem(from, other))) {
      throw new Error('Cet objet ne correspond pas à cet emplacement d’équipement.');
    }
    if (other === item) return;
    setItem(inventory, from, other);
    setItem(inventory, to, item);
  }
  inventory.revision++;
}
