import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';
import {
  CHUNK_SIZE, HEART_POSITION, WORLD_MAP_MAX_CHUNKS, chunkKey, discoveryColors,
  type DiscoveredChunk, type Point, type WorldMapArea, type WorldView,
} from '@kanamah/protocol';
import { requestWorldMap } from './network.ts';
import { discoveryPalette, discoveryStore, discoveredColor } from './streamed-terrain.ts';
import './world-map.css';

const initialColumns = 21, initialRows = 15;
const minZoom = .12, maxZoom = 7, zoomFactor = 1.35;
type View = Point & {zoom: number};
type Size = {width: number; height: number};
const palette = discoveryPalette.map(color => Number.parseInt(color.slice(1), 16));
const clampZoom = (value: number) => Math.min(maxZoom, Math.max(minZoom, value));

function scaleFor(view: View, size: Size) {
  const fit = Math.max(size.width / (initialColumns * CHUNK_SIZE), size.height / (initialRows * CHUNK_SIZE));
  const minimum = Math.max(size.width, size.height) / ((WORLD_MAP_MAX_CHUNKS - 4) * CHUNK_SIZE);
  return Math.max(minimum, fit * view.zoom);
}

function mapArea(view: View, {width, height}: Size, scale: number): WorldMapArea {
  const left = Math.floor((view.x - width / (2 * scale)) / CHUNK_SIZE) - 1;
  const top = Math.floor((view.y - height / (2 * scale)) / CHUNK_SIZE) - 1;
  const right = Math.ceil((view.x + width / (2 * scale)) / CHUNK_SIZE) + 1;
  const bottom = Math.ceil((view.y + height / (2 * scale)) / CHUNK_SIZE) + 1;
  return {column: left, row: top, columns: right - left, rows: bottom - top};
}

function within(chunk: DiscoveredChunk, area: WorldMapArea) {
  return chunk.column >= area.column && chunk.column < area.column + area.columns
    && chunk.row >= area.row && chunk.row < area.row + area.rows;
}

const bitmaps = new WeakMap<DiscoveredChunk, Map<number, HTMLCanvasElement>>();
function chunkBitmap(chunk: DiscoveredChunk, step: number) {
  let variants = bitmaps.get(chunk);
  if (!variants) { variants = new Map(); bitmaps.set(chunk, variants); }
  const existing = variants.get(step);
  if (existing) return existing;

  const canvas = document.createElement('canvas'), size = CHUNK_SIZE / step;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!, data = ctx.createImageData(size, size);
  const counts = new Uint8Array(palette.length);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    counts.fill(0);
    for (let dy = 0; dy < step; dy++) for (let dx = 0; dx < step; dx++) {
      counts[chunk.colors[(y * step + dy) * CHUNK_SIZE + x * step + dx]]++;
    }
    const revealed = step * step - counts[0];
    if (!revealed) continue;
    // Keep rivers and bridges legible in a small overview while retaining partial fog.
    let color = counts[6] ? 6 : counts[5] >= revealed / 3 ? 5 : 1;
    if (color === 1) {
      for (let candidate = 2; candidate <= 5; candidate++) if (counts[candidate] > counts[color]) color = candidate;
    }
    const index = (y * size + x) * 4, rgb = palette[color];
    data.data[index] = (rgb >> 16) & 255;
    data.data[index + 1] = (rgb >> 8) & 255;
    data.data[index + 2] = rgb & 255;
    data.data[index + 3] = Math.round(revealed / (step * step) * 255);
  }
  ctx.putImageData(data, 0, 0);
  variants.set(step, canvas);
  return canvas;
}

export default function WorldMap({world, me, connection, worldMapAvailable, onClose}: {
  world: WorldView; me: string; connection: string; worldMapAvailable: boolean; onClose(): void;
}) {
  const player = world.players[me] ?? HEART_POSITION;
  const [view, setView] = useState<View>(() => ({x: player.x, y: player.y, zoom: 1}));
  const [size, setSize] = useState<Size>({width: 1, height: 1});
  const [history, setHistory] = useState(new Map<string, DiscoveredChunk>());
  const [loading, setLoading] = useState(true);
  const local = useSyncExternalStore(discoveryStore.subscribe, discoveryStore.snapshot);
  const panel = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{id: number; x: number; y: number} | null>(null);
  const scale = scaleFor(view, size);
  const area = mapArea(view, size, scale);
  const {column, row, columns, rows} = area;
  const measured = size.width > 1 && size.height > 1;
  const known = useMemo(() => new Map([...history, ...local]), [history, local]);

  useLayoutEffect(() => {
    const dialog = panel.current!, viewport = stage.current!;
    dialog.showModal();
    viewport.focus({preventScroll: true});
    const resize = () => setSize({width: viewport.clientWidth, height: viewport.clientHeight});
    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    resize();
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = viewport.getBoundingClientRect();
      const px = event.clientX - bounds.left - bounds.width / 2;
      const py = event.clientY - bounds.top - bounds.height / 2;
      const nextSize = {width: viewport.clientWidth, height: viewport.clientHeight};
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      setView(current => {
        const zoom = clampZoom(current.zoom * Math.exp(-Math.max(-160, Math.min(160, delta)) * .0025));
        const change = 1 / scaleFor(current, nextSize) - 1 / scaleFor({...current, zoom}, nextSize);
        return {x: current.x + px * change, y: current.y + py * change, zoom};
      });
    };
    viewport.addEventListener('wheel', wheel, {passive: false});
    return () => {
      observer.disconnect();
      viewport.removeEventListener('wheel', wheel);
      if (dialog.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    if (connection !== 'online' || !worldMapAvailable || !measured) return;
    const requested = {column, row, columns, rows};
    let cancel: (() => void) | undefined;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setHistory(current => new Map([...current].filter(([, chunk]) => within(chunk, requested))));
      cancel = requestWorldMap(requested, page => {
        if (page.chunks.length) {
          setHistory(current => {
            const next = new Map(current);
            for (const {column, row, runs} of page.chunks) {
              const chunk = {column, row, colors: discoveryColors(runs)};
              next.set(chunkKey(chunk), chunk);
            }
            return next;
          });
        }
        if (page.done) setLoading(false);
      });
    }, 100);
    return () => { window.clearTimeout(timer); cancel?.(); };
  }, [column, row, columns, rows, connection, measured, worldMapAvailable]);

  useLayoutEffect(() => {
    const bitmap = canvas.current!, ctx = bitmap.getContext('2d')!;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(size.width * ratio)), height = Math.max(1, Math.round(size.height * ratio));
    if (bitmap.width !== width || bitmap.height !== height) { bitmap.width = width; bitmap.height = height; }
    ctx.fillStyle = discoveryPalette[0];
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = false;
    const step = scale * ratio >= 1 ? 1 : scale * ratio >= .5 ? 2 : scale * ratio >= .25 ? 4 : 8;
    const visibleArea = {column, row, columns, rows};
    for (const chunk of known.values()) {
      if (!within(chunk, visibleArea)) continue;
      const x = (chunk.column * CHUNK_SIZE - view.x) * scale * ratio + width / 2;
      const y = (chunk.row * CHUNK_SIZE - view.y) * scale * ratio + height / 2;
      const span = CHUNK_SIZE * scale * ratio;
      const left = Math.round(x), top = Math.round(y);
      ctx.drawImage(chunkBitmap(chunk, step), left, top, Math.round(x + span) - left, Math.round(y + span) - top);
    }
  }, [known, scale, size, view.x, view.y, column, row, columns, rows]);

  const project = (point: Point) => ({
    x: (point.x - view.x) * scale + size.width / 2,
    y: (point.y - view.y) * scale + size.height / 2,
  });
  const visible = (point: Point) => {
    const {x, y} = project(point);
    return x >= 0 && y >= 0 && x < size.width && y < size.height && discoveredColor(point.x, point.y, known) > 0;
  };
  const base = project(HEART_POSITION);
  function move(event: PointerEvent<HTMLDivElement>) {
    const pointer = drag.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    drag.current = {id: pointer.id, x: event.clientX, y: event.clientY};
    setView(current => ({...current, x: current.x - dx / scale, y: current.y - dy / scale}));
  }
  const zoomBy = (factor: number) => setView(current => ({...current, zoom: clampZoom(current.zoom * factor)}));
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
    const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
    if (dx || dy) {
      event.preventDefault();
      setView(current => ({...current, x: current.x + dx * 64 / scale, y: current.y + dy * 64 / scale}));
    } else if (['+', '=', '-'].includes(event.key)) {
      event.preventDefault();
      zoomBy(event.key === '-' ? 1 / zoomFactor : zoomFactor);
    }
  }

  return <dialog id="world-map" className="world-map-dialog" ref={panel} aria-labelledby="world-map-title"
    onCancel={event => {event.preventDefault(); onClose();}}>
    <header className="world-map-header">
      <h2 id="world-map-title">Carte du monde</h2>
      <div className="world-map-tools">
        <button type="button" onClick={() => setView(current => ({...current, x: player.x, y: player.y}))}>Ma position</button>
        <button type="button" onClick={() => setView(current => ({...current, ...HEART_POSITION}))}>Base</button>
        <button type="button" aria-label="Dézoomer la carte" disabled={view.zoom <= minZoom} onClick={() => zoomBy(1 / zoomFactor)}>−</button>
        <button type="button" aria-label="Zoomer sur la carte" disabled={view.zoom >= maxZoom} onClick={() => zoomBy(zoomFactor)}>+</button>
        <button type="button" onClick={onClose} aria-label="Fermer la carte" aria-keyshortcuts="Escape M">Fermer <kbd>Échap</kbd></button>
      </div>
    </header>
    <div className="world-map-stage" ref={stage} tabIndex={0} aria-label="Déplacer la carte avec les flèches. Agrandir ou réduire avec plus et moins."
      onKeyDown={navigate}
      onPointerDown={event => {
        if (event.button !== 0 || drag.current) return;
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {id: event.pointerId, x: event.clientX, y: event.clientY};
      }}
      onPointerMove={move}
      onLostPointerCapture={event => { if (drag.current?.id === event.pointerId) drag.current = null; }}>
      <canvas ref={canvas} aria-hidden="true"/>
      <svg viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
        {visible(HEART_POSITION) && <g transform={`translate(${base.x} ${base.y})`}>
          <path d="M0 -7L7 0 0 7 -7 0Z" fill="#eed399" stroke="#252820" strokeWidth="2"/>
        </g>}
        {Object.values(world.fights).filter(visible).map(fight => {
          const {x, y} = project(fight);
          return <path key={fight.id} transform={`translate(${x} ${y})`} d="M-5 -5L5 5M-5 5L5 -5" fill="none" stroke="#ffcf70" strokeWidth="2.5"/>;
        })}
        {Object.values(world.players).filter(person => person.context === 'world' && visible(person)).map(person => {
          const {x, y} = project(person);
          return <circle key={person.id} cx={x} cy={y} r={person.id === me ? 5 : 4}
            fill={person.id === me ? '#ffffff' : '#78d2b5'} stroke="#21302a" strokeWidth="2"/>;
        })}
      </svg>
    </div>
    <footer className="world-map-footer">
      <div className="world-map-legend"><span>Vous</span><span>Alliés</span><span>Base</span><span>Combats</span></div>
      <span role="status">{connection !== 'online' ? 'Reconnexion…' : !worldMapAvailable
        ? 'Découverte locale affichée. La consultation à distance nécessite la nouvelle version du serveur.'
        : loading ? 'Lecture des zones découvertes…' : 'Glisser pour déplacer · Molette pour zoomer'}</span>
    </footer>
  </dialog>;
}
