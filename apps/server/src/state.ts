import { Schema, MapSchema, schema, t } from '@colyseus/schema';
import type { WorldView } from '@kanamah/protocol';

export const PlayerState=schema({
  id:t.string(),name:t.string(),avatar:t.string().default('fighter'),x:t.number(),y:t.number(),
  level:t.number(),xp:t.float64(),skillPoints:t.number(),hp:t.number(),maxHp:t.number(),mp:t.number(),maxMp:t.number(),
  context:t.string().default('world'),combatId:t.string(),
  deaths:t.number(),respawnAt:t.number(),connected:t.boolean().default(true),ready:t.boolean(),loaded:t.boolean(),order:t.number(),
},'PlayerState');
export const MonsterState=schema({id:t.string(),type:t.string().default('rampant'),x:t.number(),y:t.number(),level:t.number(),hp:t.number(),maxHp:t.number()},'MonsterState');
export const FightState=schema({id:t.string(),x:t.number(),y:t.number(),count:t.number(),turn:t.number(),phase:t.string()},'FightState');
export const SharedState=schema({
  code:t.string(),phase:t.string().default('lobby'),hostId:t.string(),heartHp:t.number(),heartMaxHp:t.number(),
  survivalPhase:t.string().default('preparation'),phaseEndsAt:t.number(),invasionNumber:t.number(),startedAt:t.number(),
  serverNow:t.number(),endsAt:t.number(),
  players:t.map(PlayerState),monsters:t.map(MonsterState),fights:t.map(FightState),
},'SharedState');
export type SharedState=InstanceType<typeof SharedState>;
function syncMap<T extends Schema>(map: MapSchema<T>, data: Record<string,object>, make: new()=>T) {
  for(const key of [...map.keys()]) if(!(key in data)) map.delete(key);
  for(const [key,value] of Object.entries(data)) {
    let target=map.get(key); if(!target) {target=new make();map.set(key,target);}
    Object.assign(target,value);
  }
}
export function mirror(target: SharedState,data: WorldView) {
  const {players,monsters,fights,...fields}=data; Object.assign(target,fields);
  syncMap(target.players,players,PlayerState); syncMap(target.monsters,monsters,MonsterState); syncMap(target.fights,fights,FightState);
}
