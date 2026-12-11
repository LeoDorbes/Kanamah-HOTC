import { RULES } from './settings.ts';

export interface Point { x: number; y: number }
export interface Footprint { left: number; right: number; top: number; bottom: number }

const { heartX, heartY } = RULES;
export const HEART_POSITION: Point = { x: heartX, y: heartY };
export const HEART_FOOTPRINT: Footprint = { left: heartX - 1.5, right: heartX + 1.5, top: heartY - 3.5, bottom: heartY + 0.5 };
export const COLONY_PLAZA: Footprint = { left: heartX - 10.5, right: heartX + 10.5, top: heartY - 6, bottom: heartY + 8.5 };
export const PLAYER_RALLY: Point = { x: heartX, y: heartY + 4.75 };

function frontage(dx: number, dy: number, width: number, depth: number): Footprint {
  const x = heartX + dx, bottom = heartY + dy;
  return { left: x - width / 2, right: x + width / 2, top: bottom - depth, bottom };
}

export const COLONY_WALLS = [
  frontage(-7, -7, 7, 1),
  frontage(7, -7, 7, 1),
  frontage(-7, 9.5, 7, 1),
  frontage(7, 9.5, 7, 1),
];

const services = [
  { id: 'forge', name: 'Forge', vendor: 'La forgeronne', avatar: '001-Fighter01.png',
    footprint: frontage(-8.5, 3.25, 3.2, 2.4), dialogue: 'Les améliorations d’équipement arriveront bientôt.' },
  { id: 'counter', name: 'Comptoir', vendor: 'Le maître des quêtes', avatar: '036-Mage04.png',
    footprint: frontage(8.5, 3.25, 3.2, 2.4), dialogue: 'Les premières quêtes arriveront bientôt.' },
  { id: 'militia', name: 'Milice', vendor: 'La capitaine', avatar: '012-Lancer04.png',
    footprint: frontage(-5, -2.25, 3, 2.2), dialogue: 'Le recrutement et l’entraînement de la milice arriveront bientôt.' },
  { id: 'chest', name: 'Coffre commun', vendor: 'Le dépositaire', avatar: '030-Cleric06.png',
    footprint: frontage(5, -2.25, 3, 2.2), dialogue: 'Le coffre commun sera accessible bientôt.' },
  { id: 'walls', name: 'Murailles', vendor: 'L’intendant des remparts', avatar: '021-Hunter02.png',
    footprint: COLONY_WALLS[1], dialogue: 'La défense des murailles et les brèches arriveront bientôt.' },
] as const;

export type VendorId = typeof services[number]['id'];
export const COLONY_SERVICES = services.map(service => {
  const { left, right, bottom } = service.footprint;
  const x = service.id === 'walls' ? right - 1 : (left + right) / 2;
  return { ...service, position: { x, y: bottom + 1.1 } };
});

export function monsterSpawnZones(inset: number, size: number): Footprint[] {
  const { width, height } = RULES;
  const span = Math.min(size, Math.min(width, height) / 2 - inset);
  return [
    { left: inset, top: inset, right: inset + span, bottom: inset + span },
    { left: width - inset - span, top: inset, right: width - inset, bottom: inset + span },
    { left: inset, top: height - inset - span, right: inset + span, bottom: height - inset },
    { left: width - inset - span, top: height - inset - span, right: width - inset, bottom: height - inset },
  ];
}
