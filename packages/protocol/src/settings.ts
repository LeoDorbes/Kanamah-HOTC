const second = 1_000;
const minute = 60 * second;

const inventoryColumns = 6;
const inventoryRows = 4;
export const INVENTORY = {
  columns: inventoryColumns,
  rows: inventoryRows,
  capacity: inventoryColumns * inventoryRows,
};

export const MAP = {
  originalWidth: 48,
  originalHeight: 32,
  scale: 3,
  tile: 32,
  border: 1,
  bodyRadius: 0.18,
};

// Times are in milliseconds. Distances and speeds are in tiles and tiles per second.
export const SURVIVAL = {
  preparationMs: 90 * second,
  defenseBetweenInvasionsMs: 5 * minute,
  invasionMs: 90 * second,
  invasionMultiplier: 5,
  baseSpawnIntervalPerPlayerMs: 45 * second,
  firstSpawnIntervalFraction: 0.1,
  spawnRateDoubleAfterMs: 45 * minute,
  spawnJitter: 0.2,
  spawnCornerInset: 2,
  spawnCornerSize: 4,
  spawnClearanceFromPlayer: 2,
  spawnLocationAttempts: 24,
  maxActiveMonsters: 2_048,
  maxSpawnCatchupMs: second,
  monsterHeartDamage: 5,
  monsterHeartAttackRadius: 4,
};

export const RULES = {
  width: MAP.originalWidth * MAP.scale,
  height: MAP.originalHeight * MAP.scale,
  tile: MAP.tile,
  heartX: Math.floor(MAP.originalWidth * MAP.scale / 2) + 0.5,
  heartY: Math.floor(MAP.originalHeight * MAP.scale / 2) + 0.5,
  maxPlayers: 64,
  maxCombatPlayers: 6,
  turnMs: 20 * second,
  respawnStepMs: 15 * second,
  reconnectMs: minute,
  joinRadius: 3,
  vendorTalkRadius: 2,
  playerStartSpacing: 0.85,
  interceptRadius: 1,
  playerSpeed: second / 180,
  monsterSpeed: 0.4,
  monsterAttackMs: 2.5 * second,
  steeringRefreshMs: 150,
  steeringTimeoutMs: 400,
  worldPatchMs: 100,
  heartHp: 500,
  repairRadius: 5,
  repairHp: 15,
  repairCooldownMs: 8 * second,
} as const;
