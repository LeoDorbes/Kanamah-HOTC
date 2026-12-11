import { useEffect, useRef } from 'react';
import { createWorld } from './world.ts';

export default function WorldCanvas() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const game = createWorld(ref.current!);
    return () => game.destroy(true);
  }, []);
  return (
    <div
      ref={ref}
      className="world-canvas"
      aria-label="Carte de la colonie. Cliquez pour vous déplacer. Approchez les vendeurs pour leur parler."
    />
  );
}
