export const MAX_PLAYER_LEVEL = 60;
export const COOP_XP_PERCENT_PER_ALLY = 5;

export function xpForNextLevel(level: number): number | null {
  if (level >= MAX_PLAYER_LEVEL) return null;
  return 100 * (3 + Math.ceil((level - 1) / 8));
}
