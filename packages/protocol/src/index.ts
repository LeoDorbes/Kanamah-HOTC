import { z } from 'zod';
import { COLONY_SERVICES, COLONY_WALLS, HEART_FOOTPRINT, type Point, type VendorId } from './colony.ts';
import { MAP, RULES } from './settings.ts';
export * from './colony.ts';
export { MAP, RULES, SURVIVAL } from './settings.ts';
export const AVATARS = [
  { id: 'fighter', name: 'Voyageur', file: '001-Fighter01.png', battler: '001-Fighter01.png' },
  { id: 'hunter', name: 'Éclaireur', file: '021-Hunter02.png', battler: '021-Hunter02.png' },
  { id: 'mage', name: 'Arcaniste', file: '036-Mage04.png', battler: '036-Mage04.png' },
  { id: 'cleric', name: 'Gardien', file: '030-Cleric06.png', battler: '030-Cleric06.png' },
] as const;
export type Avatar = typeof AVATARS[number]['id'];
export type Phase = 'lobby' | 'loading' | 'playing' | 'defeat' | 'abandoned';
export type SurvivalPhase = 'preparation' | 'defense' | 'invasion';
export type Context = 'world' | 'combat' | 'respawning';
export type ActionKind = 'attack' | 'strike' | 'heal' | 'guard';
export const ACTIONS: Record<ActionKind, { name: string; description: string; cost: number; icon: string }> = {
  attack: { name: 'Attaquer', description: '18 dégâts à un monstre.', cost: 0, icon: '001-Weapon01.png' },
  strike: { name: 'Frappe héroïque', description: '32 dégâts à un monstre. Coûte 2 PM.', cost: 2, icon: '044-Skill01.png' },
  heal: { name: 'Soin', description: 'Rend 30 PV à un allié. Coûte 2 PM.', cost: 2, icon: '021-Potion01.png' },
  guard: { name: 'Défendre', description: 'Dégâts divisés par deux jusqu’à votre prochaine action.', cost: 0, icon: '013-Body01.png' },
};
export interface PlayerView extends Point {
  id: string; name: string; avatar: Avatar; hp: number; maxHp: number; mp: number;
  context: Context; combatId: string; deaths: number; respawnAt: number;
  connected: boolean; ready: boolean; loaded: boolean; order: number;
}
export interface MonsterView extends Point { id: string; hp: number; maxHp: number }
export interface FightMarker extends Point { id: string; count: number; turn: number; phase: string }
export interface WorldView {
  code: string; phase: Phase; hostId: string; heartHp: number; heartMaxHp: number;
  survivalPhase: SurvivalPhase; phaseEndsAt: number; invasionNumber: number; startedAt: number;
  serverNow: number; endsAt: number;
  players: Record<string, PlayerView>; monsters: Record<string, MonsterView>;
  fights: Record<string, FightMarker>;
}
export interface Choice { kind: ActionKind; target: string }
export interface CombatActor {
  id: string; name: string; side: 'player' | 'monster'; hp: number; maxHp: number;
  mp: number; avatar: string; initiative: number; guarded: boolean; connected: boolean;
}
export interface CombatEvent { text: string; source?: string; target?: string; amount?: number; kind: string }
export interface CombatView {
  id: string; turn: number; phase: 'planning' | 'resolving'; deadline: number;
  actors: CombatActor[]; choices: Record<string, Choice>; events: CombatEvent[];
  outcome: '' | 'victory' | 'defeat'; revision: number;
}
const direction = z.number().int().min(-1).max(1);
const base = { commandId: z.string().min(1).max(100) };
export const CommandSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('move'), x: z.number().min(0).max(RULES.width), y: z.number().min(0).max(RULES.height) }),
  z.object({ ...base, type: z.literal('steer'), dx: direction, dy: direction }),
  z.object({ ...base, type: z.literal('join'), combatId: z.string().max(80) }),
  z.object({ ...base, type: z.literal('talk'), vendorId: z.enum(COLONY_SERVICES.map(service => service.id)) }),
  z.object({ ...base, type: z.literal('act'), combatId: z.string().max(80), turn: z.number().int().positive(), kind: z.enum(['attack', 'strike', 'heal', 'guard']), target: z.string().max(80) }),
  z.object({ ...base, type: z.literal('ready'), ready: z.boolean() }),
  z.object({ ...base, type: z.literal('start') }),
  z.object({ ...base, type: z.literal('loaded') }),
  z.object({ ...base, type: z.literal('repair') }),
]);
export type Command = z.infer<typeof CommandSchema>;
export interface Ack { commandId: string; ok: boolean; error?: string; vendorId?: VendorId }
export const JoinOptionsSchema = z.object({
  name: z.string().trim().min(1).max(18), avatar: z.enum(['fighter', 'hunter', 'mage', 'cleric']).default('fighter'),
  visibility: z.enum(['public', 'private']).default('private'),
});
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const centralForest = [
  {x: 8,y: 7},{x: 9,y: 7},{x: 8,y: 8},{x: 36,y: 7},{x: 37,y: 8},
  {x: 7,y: 24},{x: 8,y: 25},{x: 38,y: 24},{x: 39,y: 25},
  {x: 12,y: 10},{x: 38,y: 23},{x: 11,y: 24},{x: 37,y: 10},
].map(({x,y}) => ({x: x + RULES.heartX - 24.5, y: y + RULES.heartY - 16.5}));
const outerForest = [
  [-56,-32],[-54,-29],[-33,-18],[-33,23],[-36,25],[-57,17],[-52,31],
  [52,24],[55,26],[31,22],[37,-29],[40,-26],[58,-17],[-20,32],[17,34],
].map(([x,y]) => ({x: x + Math.floor(RULES.heartX), y: y + Math.floor(RULES.heartY)}))
  .filter(({x,y}) => x > MAP.border && x < RULES.width - 2 && y > MAP.border && y < RULES.height - 2);
export const FORESTS: Point[] = [...centralForest, ...outerForest];
export const WALKING_EDGE = MAP.border + MAP.bodyRadius;
export const WALKING_OBSTACLES = [
  HEART_FOOTPRINT,
  ...COLONY_SERVICES.filter(service => service.id !== 'walls').map(service => service.footprint),
  ...COLONY_WALLS,
  ...FORESTS.map(({x, y}) => ({ left: x, right: x + 1, top: y, bottom: y + 1 })),
].map(({left, right, top, bottom}) => ({
  left: left - MAP.bodyRadius, right: right + MAP.bodyRadius,
  top: top - MAP.bodyRadius, bottom: bottom + MAP.bodyRadius,
}));

export function walkable(x: number, y: number): boolean {
  return x >= WALKING_EDGE && y >= WALKING_EDGE
    && x <= RULES.width - WALKING_EDGE && y <= RULES.height - WALKING_EDGE
    && !WALKING_OBSTACLES.some(rect => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
}
