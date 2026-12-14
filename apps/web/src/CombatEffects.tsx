import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { CombatActor, CombatEvent, CombatView } from '@kanamah/protocol';
import { actorsAfterStep, COMBAT_ANIMATIONS, combatSteps, combatStepMs, type CombatStep } from './combatPlayback.ts';
import './combat-effects.css';

type ActiveStep = {
  step: CombatStep;
  index: number;
  total: number;
  duration: number;
  key: string;
};

type Playback = {
  turn: string;
  actors: CombatActor[];
  active: ActiveStep | null;
  events: CombatEvent[];
};

const sprites = new Map<string, HTMLImageElement>();
export function preloadCombatEffects() {
  for (const { file } of Object.values(COMBAT_ANIMATIONS)) {
    if (sprites.has(file)) continue;
    const image = new Image();
    image.src = `/graphics/Animations/${file}`;
    sprites.set(file, image);
  }
}

export function useCombatPlayback(combat: CombatView): Playback | null {
  const turn = `${combat.id}:${combat.turn}`;
  const before = useRef<{ turn: string; actors: CombatActor[] } | null>(null);
  const [played, setPlayed] = useState<Playback | null>(null);

  useLayoutEffect(() => {
    if (combat.phase === 'planning') before.current = { turn, actors: combat.actors };
  }, [combat, turn]);

  useLayoutEffect(() => {
    if (combat.phase !== 'resolving') return;
    const steps = combatSteps(combat);
    const duration = combatStepMs(steps.length);
    const initial = before.current?.turn === turn ? new Map(before.current.actors.map(actor => [actor.id, actor])) : null;
    const final = new Map(combat.actors.map(actor => [actor.id, actor]));
    let actors = combat.actors.map(actor => initial?.get(actor.id) ?? actor);
    const events: CombatEvent[] = [];
    let timer: ReturnType<typeof setTimeout>;

    function advance(index: number) {
      const step = steps[index];
      if (!step) {
        setPlayed({ turn, actors: combat.actors, active: null, events: combat.events });
        return;
      }
      if (initial) actors = actorsAfterStep(actors, final, step);
      events.push(...step.events);
      setPlayed({
        turn, actors, events: [...events],
        active: { step, duration, index, total: steps.length, key: `${turn}:${index}` },
      });
      timer = setTimeout(() => advance(index + 1), duration);
    }

    advance(0);
    return () => clearTimeout(timer);
    // A reconnect or a changed participant flag can resend the same report. Play it once per turn.
  }, [turn, combat.phase]);

  return combat.phase === 'resolving' && played?.turn === turn ? played : null;
}

export type CombatAnimation = NonNullable<Playback['active']>;

export function CombatEffect({ active }: { active: CombatAnimation }) {
  const { step, duration } = active;
  const { file, rows, frames } = COMBAT_ANIMATIONS[step.action];
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setIndex(Math.floor(frames.length / 2));
      return;
    }
    const timer = setInterval(() => setIndex(current => Math.min(current + 1, frames.length - 1)), duration / frames.length);
    return () => clearInterval(timer);
  }, [frames, duration]);

  const frame = frames[index];
  const x = (frame % 5) * 25;
  const y = rows > 1 ? Math.floor(frame / 5) * 100 / (rows - 1) : 0;
  const kind = step.action === 'heal' ? 'heal' : step.action === 'guard' ? 'guard' : 'hit';
  return <span className={`battle-effect ${kind}`} aria-hidden="true" style={{ '--effect-duration': `${duration}ms` } as CSSProperties}>
    <span className="battle-effect-sprite" style={{
      backgroundImage: `url(/graphics/Animations/${file})`,
      backgroundSize: `500% ${rows * 100}%`,
      backgroundPosition: `${x}% ${y}%`,
    }}/>
    <strong className="battle-effect-amount">
      {kind === 'guard' ? 'Garde' : step.amount !== undefined ? `${kind === 'heal' ? '+' : '−'}${step.amount} PV` : ''}
    </strong>
  </span>;
}
