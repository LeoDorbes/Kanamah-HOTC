import { useMemo, useState, useSyncExternalStore, type MouseEvent } from 'react';
import {
  CHUNK_SIZE, HEART_FOOTPRINT, HEART_POSITION, MINIMAP_COLUMNS, MINIMAP_ROWS, MONSTERS, minimapWindow,
  type Point, type WorldView,
} from '@kanamah/protocol';
import { send } from './network.ts';
import { discoveryPalette as colors, discoveryStore, discoveredColor } from './streamed-terrain.ts';

const width = MINIMAP_COLUMNS * CHUNK_SIZE, height = MINIMAP_ROWS * CHUNK_SIZE;

export default function Minimap({world, me}: {world: WorldView; me: string}) {
  const [baseView, setBaseView] = useState(false);
  const known = useSyncExternalStore(discoveryStore.subscribe, discoveryStore.snapshot);
  const player = world.players[me];
  const center = baseView || !player ? HEART_POSITION : player;
  const focus = minimapWindow(center.x, center.y);
  const left = focus.column * CHUNK_SIZE, top = focus.row * CHUNK_SIZE;
  const layers = useMemo(() => {
    const paths = colors.map(() => '');
    for (let y = 0; y < height; y++) for (let x = 0; x < width; ) {
      const color = discoveredColor(left + x, top + y, known);
      let end = x + 1;
      while (end < width && discoveredColor(left + end, top + y, known) === color) end++;
      if (color) paths[color] += `M${x} ${y}h${end - x}v1H${x}Z`;
      x = end;
    }
    return paths;
  }, [known, left, top]);
  const visible = (point: Point) => point.x >= left && point.y >= top && point.x < left + width && point.y < top + height
    && discoveredColor(point.x, point.y, known) !== 0;
  const baseInWindow = HEART_POSITION.x >= left && HEART_POSITION.x < left + width
    && HEART_POSITION.y >= top && HEART_POSITION.y < top + height;
  const angle = Math.atan2(HEART_POSITION.y - center.y, HEART_POSITION.x - center.x);
  const compass = ['est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest', 'nord', 'nord-est'];
  const direction = compass[(Math.round(angle / (Math.PI / 4)) + 8) % 8];

  function moveToPoint(event: MouseEvent<SVGSVGElement>) {
    if (world.phase !== 'playing' || player?.context !== 'world') return;
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const x = left + point.x, y = top + point.y, color = discoveredColor(x, y, known);
    if (point.x >= 0 && point.x < width && point.y >= 0 && point.y < height && color && color !== 5) send({type: 'move', x, y});
  }

  return <>
    <svg className="minimap" viewBox={`0 0 ${width} ${height}`} role="img"
      aria-label="Minimap du terrain découvert. Alliés en vert, monstres en rouge, combats en doré." onClick={moveToPoint}>
      <rect width={width} height={height} fill={colors[0]}/>
      {layers.map((path, color) => path && <path key={color} fill={colors[color]} d={path} shapeRendering="crispEdges"/>)}
      {visible(HEART_POSITION) && <rect x={HEART_FOOTPRINT.left - left} y={HEART_FOOTPRINT.top - top}
        width={HEART_FOOTPRINT.right - HEART_FOOTPRINT.left} height={HEART_FOOTPRINT.bottom - HEART_FOOTPRINT.top} fill="#f1d08b"/>}
      {Object.values(world.monsters).filter(visible).map(monster => (
        <circle key={monster.id} cx={monster.x - left} cy={monster.y - top} r="1" fill="#ee8370">
          <title>{MONSTERS[monster.type].name} · Niv. {monster.level}</title>
        </circle>
      ))}
      {Object.values(world.fights).filter(visible).map(fight => (
        <path key={fight.id} transform={`translate(${fight.x - left} ${fight.y - top})`} d="M-1 -1l2 2m-2 0 2-2" stroke="#ffcf70" strokeWidth=".7"/>
      ))}
      {Object.values(world.players).filter(person => person.context === 'world' && visible(person)).map(person => (
        <circle key={person.id} cx={person.x - left} cy={person.y - top} r={person.id === me ? 1.5 : 1}
          fill={person.id === me ? '#ffffff' : '#78d2b5'}/>
      ))}
    </svg>
    <div className="minimap-controls">
      <button className="text-button" type="button" aria-pressed={baseView} onClick={() => setBaseView(!baseView)}>
        {baseView ? 'Ma position' : 'Base'}
      </button>
      {!baseInWindow && <span>Base vers le {direction}</span>}
    </div>
  </>;
}
