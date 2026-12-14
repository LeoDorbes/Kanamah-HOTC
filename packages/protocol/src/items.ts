import { z } from 'zod';
import { INVENTORY } from './settings.ts';
import type { Stats } from './stats.ts';

const itemTypes = {
  necklace: 'Collier',
  ring: 'Anneau',
  hat: 'Chapeau',
  armor: 'Armure',
  leggings: 'Jambières',
  boots: 'Bottes',
  weapon: 'Arme',
} as const;
export type ItemType = keyof typeof itemTypes;
export type ItemIcon = string | { file: string; x: number; y: number; size: number };

export const ITEMS = {
  pendant: { name: 'Pendentif de cuivre', type: 'necklace', icon: '017-Accessory02.png', bonuses: { willpower: 2 } },
  band: { name: 'Anneau de fer', type: 'ring', icon: '016-Accessory01.png', bonuses: { intelligence: 2 } },
  cap: { name: 'Chapeau de cuir', type: 'hat', icon: '011-Head02.png', bonuses: { concentration: 2 } },
  armor: { name: 'Armure de recrue', type: 'armor', icon: '014-Body02.png', bonuses: { robustness: 2, defense: 2 } },
  leggings: { name: 'Jambières de recrue', type: 'leggings', icon: { file: 'items.png', x: 32, y: 480, size: 32 }, bonuses: { defense: 1 } },
  boots: { name: 'Bottes de marche', type: 'boots', icon: '020-Accessory05.png', bonuses: { precision: 2 } },
  sword: { name: 'Épée d’entraînement', type: 'weapon', icon: '004-Weapon04.png', bonuses: { strength: 3 } },
} as const satisfies Record<string, { name: string; type: ItemType; icon: ItemIcon; bonuses: Partial<Stats> }>;
export type ItemId = keyof typeof ITEMS;

export const EQUIPMENT_SLOTS = [
  { id: 'necklace', type: 'necklace', label: itemTypes.necklace },
  { id: 'hat', type: 'hat', label: itemTypes.hat },
  { id: 'ring1', type: 'ring', label: 'Anneau 1' },
  { id: 'ring2', type: 'ring', label: 'Anneau 2' },
  { id: 'armor', type: 'armor', label: itemTypes.armor },
  { id: 'leggings', type: 'leggings', label: itemTypes.leggings },
  { id: 'boots', type: 'boots', label: itemTypes.boots },
  { id: 'weapon', type: 'weapon', label: itemTypes.weapon },
] as const;
export type EquipmentSlot = typeof EQUIPMENT_SLOTS[number]['id'];

const bagLocation = z.object({ area: z.literal('bag'), index: z.number().int().min(0).max(INVENTORY.capacity - 1) });
const equipmentLocation = z.object({ area: z.literal('equipment'), slot: z.enum(EQUIPMENT_SLOTS.map(slot => slot.id)) });
const discardLocation = z.object({ area: z.literal('discard') });
export const ItemLocationSchema = z.discriminatedUnion('area', [bagLocation, equipmentLocation]);
export const ItemDestinationSchema = z.discriminatedUnion('area', [bagLocation, equipmentLocation, discardLocation]);
export type ItemLocation = z.infer<typeof ItemLocationSchema>;
export type ItemDestination = z.infer<typeof ItemDestinationSchema>;

export interface InventoryView {
  revision: number;
  cells: Array<ItemId | null>;
  equipment: Record<EquipmentSlot, ItemId | null>;
}

export function itemAt(inventory: InventoryView, location: ItemLocation): ItemId | null {
  return location.area === 'bag' ? inventory.cells[location.index] : inventory.equipment[location.slot];
}

export function acceptsItem(location: ItemLocation, item: ItemId): boolean {
  return location.area === 'bag' || EQUIPMENT_SLOTS.some(slot => slot.id === location.slot && slot.type === ITEMS[item].type);
}

export function equipmentSlotFor(inventory: InventoryView, item: ItemId, preferred?: EquipmentSlot): EquipmentSlot | undefined {
  const slots = EQUIPMENT_SLOTS.filter(slot => slot.type === ITEMS[item].type);
  return slots.find(slot => !inventory.equipment[slot.id])?.id
    ?? slots.find(slot => slot.id === preferred)?.id
    ?? slots[0]?.id;
}
