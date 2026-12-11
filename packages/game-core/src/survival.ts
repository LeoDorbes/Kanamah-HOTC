import type { SURVIVAL, SurvivalPhase } from '@kanamah/protocol';

export type SurvivalSettings = typeof SURVIVAL;

export function phaseAt(elapsedMs: number, settings: SurvivalSettings): {
  phase: SurvivalPhase; untilMs: number; invasionNumber: number;
} {
  if (elapsedMs < settings.preparationMs) {
    return { phase: 'preparation', untilMs: settings.preparationMs, invasionNumber: 0 };
  }
  const activeMs = elapsedMs - settings.preparationMs;
  const cycleMs = settings.defenseBetweenInvasionsMs + settings.invasionMs;
  const completedCycles = Math.floor(activeMs / cycleMs);
  const cycleStart = settings.preparationMs + completedCycles * cycleMs;
  const invasionStart = cycleStart + settings.defenseBetweenInvasionsMs;
  if (elapsedMs < invasionStart) {
    return { phase: 'defense', untilMs: invasionStart, invasionNumber: completedCycles };
  }
  return { phase: 'invasion', untilMs: cycleStart + cycleMs, invasionNumber: completedCycles + 1 };
}

export function spawnRatePerMs(elapsedMs: number, players: number, phase: SurvivalPhase, settings: SurvivalSettings) {
  if (phase === 'preparation') return 0;
  const activeMs = Math.max(0, elapsedMs - settings.preparationMs);
  const growth = 1 + activeMs / settings.spawnRateDoubleAfterMs;
  const multiplier = phase === 'invasion' ? settings.invasionMultiplier : 1;
  return players * growth * multiplier / settings.baseSpawnIntervalPerPlayerMs;
}

// Accumulate partial spawns so the rate stays proportional at every player count.
export function spawnCreditBetween(fromMs: number, toMs: number, players: number, settings: SurvivalSettings) {
  let credit = 0;
  let from = fromMs;
  while (from < toMs) {
    const period = phaseAt(from, settings);
    const to = Math.min(toMs, period.untilMs);
    // The rate is linear within a phase, so its midpoint gives the exact average.
    credit += (to - from) * spawnRatePerMs((from + to) / 2, players, period.phase, settings);
    from = to;
  }
  return credit;
}
