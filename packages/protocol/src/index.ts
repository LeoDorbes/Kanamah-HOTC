import { z } from 'zod';
import { COLONY_SERVICES, COLONY_WALLS, HEART_FOOTPRINT, type Point, type VendorId } from './colony.ts';
import { ItemDestinationSchema, ItemLocationSchema } from './items.ts';
import { MAP, RULES } from './settings.ts';
import { ACTION_IDS, CLASS_IDS, type ActionKind, type ClassId } from './combat.ts';
import type { MonsterType } from './monsters.ts';
import type { Stats } from './stats.ts';
import { gameTerrain } from './terrain.ts';
import { createNavigation } from './navigation.ts';
export * from './colony.ts';
export * from './items.ts';
export * from './combat.ts';
export * from './monsters.ts';
export * from './stats.ts';
export * from './progression.ts';
export * from './terrain.ts';
export * from './terrain-catalog.ts';
export * from './biome-composition.ts';
export * from './terrain-publication.ts';
export * from './world-stream.ts';
export { createNavigation, createWorldNavigation } from './navigation.ts';
export { INVENTORY, MAP, RULES, SURVIVAL } from './settings.ts';
export type Phase = 'lobby' | 'loading' | 'playing' | 'defeat' | 'abandoned';
export type SurvivalPhase = 'preparation' | 'defense' | 'invasion';
export type Context = 'world' | 'combat' | 'respawning';
export interface PlayerView extends Point {
  id: string; name: string; avatar: ClassId; level: number; hp: number; maxHp: number; mp: number; maxMp: number;
  xp: number; skillPoints: number;
  context: Context; combatId: string; deaths: number; respawnAt: number;
  connected: boolean; ready: boolean; loaded: boolean; order: number;
}
export interface MonsterView extends Point { id: string; type: MonsterType; level: number; hp: number; maxHp: number }
export interface FightMarker extends Point { id: string; count: number; turn: number; phase: string }
export interface WorldView {
  code: string; phase: Phase; hostId: string; heartHp: number; heartMaxHp: number;
  survivalPhase: SurvivalPhase; phaseEndsAt: number; invasionNumber: number; startedAt: number;
  serverNow: number; endsAt: number;
  players: Record<string, PlayerView>; monsters: Record<string, MonsterView>;
  fights: Record<string, FightMarker>;
}
export interface Choice { kind: ActionKind; target: string }
export type CombatActor = {
  id: string; name: string; level: number; hp: number; maxHp: number; mp: number; maxMp: number;
  stats: Stats; initiative: number; guarded: boolean; connected: boolean;
} & ({ side: 'player'; avatar: ClassId } | { side: 'monster'; monsterType: MonsterType });
export interface CombatEvent { text: string; source?: string; target?: string; amount?: number; kind: string }
export interface VictoryReward { xp: number; bonusXp: number; newLevel?: number }
export interface CombatView {
  id: string; turn: number; phase: 'planning' | 'resolving'; deadline: number;
  actors: CombatActor[]; choices: Record<string, Choice>; events: CombatEvent[];
  outcome: '' | 'victory' | 'defeat'; revision: number;
  rewards?: Record<string, VictoryReward>;
}
const direction = z.number().int().min(-1).max(1);
const base = { commandId: z.string().min(1).max(100) };
export const CommandSchema = z.discriminatedUnion('type', [
  z.object({ ...base, type: z.literal('move'), x: z.number(), y: z.number() }),
  z.object({ ...base, type: z.literal('steer'), dx: direction, dy: direction }),
  z.object({ ...base, type: z.literal('join'), combatId: z.string().max(80) }),
  z.object({ ...base, type: z.literal('talk'), vendorId: z.enum(COLONY_SERVICES.map(service => service.id)) }),
  z.object({ ...base, type: z.literal('act'), combatId: z.string().max(80), turn: z.number().int().positive(), kind: z.enum(ACTION_IDS), target: z.string().max(80) }),
  z.object({ ...base, type: z.literal('chooseClass'), classId: z.enum(CLASS_IDS) }),
  z.object({ ...base, type: z.literal('ready'), ready: z.boolean() }),
  z.object({ ...base, type: z.literal('start') }),
  z.object({ ...base, type: z.literal('loaded') }),
  z.object({ ...base, type: z.literal('repair') }),
  z.object({ ...base, type: z.literal('transferItem'), from: ItemLocationSchema, to: ItemDestinationSchema, revision: z.number().int().nonnegative() }),
]);
export type Command = z.infer<typeof CommandSchema>;
export interface Ack { commandId: string; ok: boolean; error?: string; vendorId?: VendorId }
export const JoinOptionsSchema = z.object({
  name: z.string().trim().min(1).max(18), avatar: z.enum(CLASS_IDS).default('fighter'),
  visibility: z.enum(['public', 'private']).default('private'),
});
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export const colonyObstacles = [
  HEART_FOOTPRINT,
  ...COLONY_SERVICES.filter(service => service.id !== 'walls').map(service => service.footprint),
  ...COLONY_WALLS,
].map(({left, right, top, bottom}) => ({
  left: left - MAP.bodyRadius, right: right + MAP.bodyRadius,
  top: top - MAP.bodyRadius, bottom: bottom + MAP.bodyRadius,
}));

export const gameNavigation = createNavigation(gameTerrain, colonyObstacles);
export const { walkable } = gameNavigation;
