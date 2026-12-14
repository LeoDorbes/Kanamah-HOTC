import { useEffect, useId, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import {
  EQUIPMENT_SLOTS, INVENTORY, ITEMS, STAT_KEYS, STAT_LABELS, acceptsItem, characterStats, equipmentSlotFor, getClass, itemAt,
  maximumHp, maximumMp, xpForNextLevel,
  type EquipmentSlot, type InventoryView, type ItemDestination, type ItemId, type ItemLocation, type PlayerView, type Stat, type Stats,
} from '@kanamah/protocol';
import { notify, send } from './network.ts';
import { formatXp } from './experience.ts';
import './inventory.css';

type Selection = { from: ItemLocation; item: ItemId; revision: number };
type Drag = Selection & { pointer: number; startX: number; startY: number; moved: boolean };
type Preview = Selection & { x: number; y: number; target: ItemDestination | null };
type RingSlot = 'ring1' | 'ring2';
type BagClick = { key: string; revision: number; complete: boolean };
const discard = { area: 'discard' } as const;
const ringSlots: readonly RingSlot[] = ['ring1', 'ring2'];
const wornSlotOrder: readonly EquipmentSlot[] = ['hat', 'necklace', 'weapon', 'armor', 'ring1', 'ring2', 'leggings', 'boots'];
const slotLabels = Object.fromEntries(EQUIPMENT_SLOTS.map(({ id, label }) => [id, label])) as Record<EquipmentSlot, string>;
type InventoryStat = Stat | 'maxHp' | 'maxMp';
const inventoryStatLabels = { ...STAT_LABELS, maxHp: 'PV max', maxMp: 'PM max' };
const statDescriptions: Record<InventoryStat, string> = {
  robustness: 'Augmente vos points de vie maximum.',
  willpower: 'Augmente votre réserve maximale de mana.',
  strength: 'Augmente les dégâts physiques de vos attaques en mêlée.',
  intelligence: 'Augmente vos dégâts magiques et les soins que vous prodiguez.',
  precision: 'Augmente les dégâts physiques de vos attaques à distance.',
  defense: 'Réduit les dégâts physiques que vous subissez en mêlée ou à distance.',
  concentration: 'Réduit les dégâts magiques que vous subissez.',
  maxHp: 'Le maximum de points de vie que votre personnage peut avoir.',
  maxMp: 'Le maximum de mana disponible pour utiliser vos compétences.',
};

function slotKey(location: ItemDestination) {
  if (location.area === 'bag') return `bag-${location.index}`;
  if (location.area === 'equipment') return location.slot;
  return 'discard';
}

const signedBonus = (value: number) => value > 0 ? `+${value}` : String(value);

function itemBonusText(item: ItemId) {
  const bonuses: Partial<Stats> = ITEMS[item].bonuses;
  return STAT_KEYS.flatMap(stat => {
    const value = bonuses[stat];
    return value ? [`${signedBonus(value)} ${STAT_LABELS[stat]}`] : [];
  }).join(' · ');
}

function ItemPicture({ item }: { item: ItemId }) {
  const { icon } = ITEMS[item];
  if (typeof icon === 'string') return <img className="item-picture" src={`/graphics/Icons/${icon}`} alt="" draggable={false}/>;
  return <span className="item-picture item-picture-atlas" aria-hidden="true" style={{
    width: icon.size, height: icon.size, backgroundImage: `url(/graphics/Icons/${icon.file})`,
    backgroundPosition: `-${icon.x}px -${icon.y}px`,
  }}/>;
}

function changesToStats(before: Stats, after: Stats) {
  const rows = STAT_KEYS.map(stat => ({ stat, before: before[stat], after: after[stat] }));
  return [
    ...rows,
    { stat: 'maxHp' as const, before: maximumHp(before), after: maximumHp(after) },
    { stat: 'maxMp' as const, before: maximumMp(before), after: maximumMp(after) },
  ].filter(row => row.before !== row.after);
}

function StatHint({ stat, children }: { stat: InventoryStat; children?: ReactNode }) {
  const id = useId();
  const label = inventoryStatLabels[stat];
  return <>
    <span className="inventory-stat-trigger" tabIndex={0} aria-describedby={id}>{children ?? label}</span>
    <span className="inventory-stat-tip" role="tooltip" id={id}>
      <strong aria-hidden="true">{label}</strong>
      {statDescriptions[stat]}
    </span>
  </>;
}

export default function InventoryPanel({ inventory, player, notice, onClose }: {
  inventory: InventoryView; player: Pick<PlayerView, 'name' | 'avatar' | 'level' | 'xp' | 'skillPoints'>;
  notice: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dragging = useRef<Drag | null>(null);
  const suppressClick = useRef('');
  const bagClick = useRef<BagClick | null>(null);
  const [picked, setPicked] = useState<Selection | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [preferredRing, setPreferredRing] = useState<RingSlot>('ring1');
  const selected = picked?.revision === inventory.revision && itemAt(inventory, picked.from) === picked.item ? picked : null;
  const from = selected?.from;
  const object = selected ? ITEMS[selected.item] : null;
  const worn = from?.area === 'equipment';
  const equipSlot = selected && !worn ? equipmentSlotFor(inventory, selected.item, preferredRing) : undefined;
  const availableCell = inventory.cells.indexOf(null);
  const destination: ItemLocation | null = worn
    ? availableCell === -1 ? null : { area: 'bag', index: availableCell }
    : equipSlot ? { area: 'equipment', slot: equipSlot } : null;
  const replaced = equipSlot ? inventory.equipment[equipSlot] : null;
  const showRingChoice = !worn && object?.type === 'ring' && ringSlots.every(slot => inventory.equipment[slot]);
  const totals = characterStats(player.avatar, player.level, inventory.equipment);
  const comparedSlot = from?.area === 'equipment' ? from.slot : equipSlot;
  const effects = comparedSlot && selected
    ? changesToStats(totals, characterStats(player.avatar, player.level, {
      ...inventory.equipment, [comparedSlot]: worn ? null : selected.item,
    }))
    : [];
  const bonuses: Partial<Stats> | undefined = object?.bonuses;

  useEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => { panel.close(); };
  }, []);

  function canTransfer(selection: Selection, to: ItemDestination) {
    if (to.area === 'discard') return true;
    const other = itemAt(inventory, to);
    return acceptsItem(to, selection.item) && (!other || acceptsItem(selection.from, other));
  }

  function transfer(selection: Selection, to: ItemDestination) {
    if (selection.revision !== inventory.revision || itemAt(inventory, selection.from) !== selection.item
      || slotKey(selection.from) === slotKey(to) || !canTransfer(selection, to)) return;
    if (to.area !== 'discard' && itemAt(inventory, to) === selection.item) {
      setPicked({ ...selection, from: to });
      return;
    }

    notify('');
    send({ type: 'transferItem', from: selection.from, to, revision: selection.revision });
    setPicked(to.area === 'discard' ? null : { ...selection, from: to, revision: selection.revision + 1 });
  }

  function pointTarget(x: number, y: number): ItemDestination | null {
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-item-target]');
    if (!target || !dialog.current?.contains(target)) return null;
    const key = target.dataset.itemTarget;
    if (key === 'discard') return discard;
    if (key?.startsWith('bag-')) return { area: 'bag', index: Number(key.slice(4)) };
    const slot = EQUIPMENT_SLOTS.find(candidate => candidate.id === key);
    return slot ? { area: 'equipment', slot: slot.id } : null;
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, from: ItemLocation, item: ItemId | null) {
    suppressClick.current = '';
    if (event.button !== 0 || !item || dragging.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = {
      pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
      moved: false, from, item, revision: inventory.revision,
    };
  }

  function updateDrag(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragging.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
    drag.moved = true;
    setPreview({ from: drag.from, item: drag.item, revision: drag.revision,
      x: event.clientX, y: event.clientY, target: pointTarget(event.clientX, event.clientY) });
  }

  function endDrag(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragging.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    dragging.current = null;
    setPreview(null);
    if (!drag.moved) return;
    suppressClick.current = slotKey(drag.from);
    bagClick.current = null;
    const to = pointTarget(event.clientX, event.clientY);
    if (to) transfer(drag, to);
  }

  function cancelDrag(event: PointerEvent<HTMLButtonElement>) {
    if (dragging.current?.pointer !== event.pointerId) return;
    dragging.current = null;
    setPreview(null);
  }

  function slotStyle(location: ItemDestination) {
    const active = preview ?? selected;
    if (!active) return '';
    if (preview?.target && slotKey(preview.target) === slotKey(location)) {
      return canTransfer(preview, location) ? 'drop-hover' : 'drop-invalid';
    }
    return slotKey(active.from) === slotKey(location) ? 'item-selected' : '';
  }

  function clickSlot(event: MouseEvent<HTMLButtonElement>, location: ItemLocation, item: ItemId | null) {
    const key = slotKey(location);
    if (event.detail !== 0 && suppressClick.current === key) return;
    const first = bagClick.current;
    bagClick.current = null;
    if (location.area === 'bag' && item) {
      if (event.detail === 1) bagClick.current = { key, revision: inventory.revision, complete: false };
      if (event.detail === 2 && first?.key === key && first.revision === inventory.revision) {
        bagClick.current = { ...first, complete: true };
      }
    }
    setPicked(item ? { from: location, item, revision: inventory.revision } : null);
  }

  function equipByDoubleClick(location: ItemLocation, item: ItemId | null) {
    const clicks = bagClick.current;
    bagClick.current = null;
    if (location.area !== 'bag' || !item || !clicks?.complete || clicks.key !== slotKey(location)
      || clicks.revision !== inventory.revision) return;
    const slot = equipmentSlotFor(inventory, item, preferredRing);
    if (slot) transfer({ from: location, item, revision: inventory.revision }, { area: 'equipment', slot });
  }

  function slot(location: ItemLocation, label: string) {
    const item = itemAt(inventory, location);
    const description = item ? `${ITEMS[item].name} · ${itemBonusText(item)}` : 'Libre';
    const key = slotKey(location);
    const onAvatar = location.area === 'equipment';
    const target = onAvatar && equipSlot === location.slot;
    return <button key={key} type="button" data-item-target={key} data-slot={onAvatar ? location.slot : undefined}
      className={`item-slot ${item ? 'has-item' : ''} ${target ? 'equip-target' : ''} ${slotStyle(location)}`}
      aria-label={`${label} · ${description}`} title={`${label} · ${description}`}
      aria-pressed={item ? !!selected && slotKey(selected.from) === key : undefined}
      tabIndex={item ? 0 : -1}
      onPointerDown={event => startDrag(event, location, item)} onPointerMove={updateDrag}
      onPointerUp={endDrag} onPointerCancel={cancelDrag} onLostPointerCapture={cancelDrag}
      onClick={event => clickSlot(event, location, item)} onDoubleClick={() => equipByDoubleClick(location, item)}>
      {item && <ItemPicture item={item}/>}
      {onAvatar && !item && <span className="item-slot-empty" aria-hidden="true">–</span>}
      {onAvatar && <span className="item-slot-label">{label}</span>}
    </button>;
  }

  const occupied = inventory.cells.filter(Boolean).length;
  const equippedCount = Object.values(inventory.equipment).filter(Boolean).length;
  const profile = getClass(player.avatar);
  const nextLevelXp = xpForNextLevel(player.level);
  return <dialog ref={dialog} className="inventory-panel panel" aria-labelledby="inventory-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header className="inventory-heading">
      <div className="inventory-identity">
        <div className="inventory-portrait" aria-hidden="true">
          <span style={{backgroundImage: `url(/graphics/Characters/${profile.file})`}}/>
        </div>
        <div>
          <h2 id="inventory-title">Inventaire</h2>
          <p>{player.name} · {profile.name} niveau {player.level}</p>
        </div>
      </div>
      <button type="button" autoFocus className="text-button" onClick={onClose} aria-label="Fermer l’inventaire">×</button>
    </header>
    {notice && <p className="inventory-help" role="status">{notice}</p>}
    <div className="inventory-layout">
      <section className="inventory-pane inventory-bag" aria-labelledby="bag-title">
        <div className="inventory-pane-heading">
          <h3 id="bag-title">Sac</h3>
          <span aria-live="polite">{occupied} / {INVENTORY.capacity}</span>
        </div>
        <div className="inventory-slots" style={{ gridTemplateColumns: `repeat(${INVENTORY.columns}, minmax(0, 1fr))` }}>
          {inventory.cells.map((_, index) => slot({ area: 'bag', index }, `Case ${index + 1}`))}
        </div>
        <div className="inventory-bag-tools">
          <p><strong>Clic</strong> pour lire la fiche<br/><strong>Double-clic</strong> pour équiper ou remplacer</p>
          <button type="button" data-item-target="discard" className={`inventory-discard ${slotStyle(discard)}`}
            title="Retire l’objet de la partie" disabled={!selected && !preview}
            onClick={() => { if (selected) transfer(selected, discard); }}>
            Jeter l’objet
          </button>
        </div>
      </section>
      <section className="inventory-pane inventory-item" aria-labelledby="inventory-item-title">
        {selected && object ? <>
          <header className="inventory-item-heading">
            <div className="inventory-item-icon"><ItemPicture item={selected.item}/></div>
            <div>
              <p>{worn ? 'Équipé' : 'Dans le sac'}{comparedSlot && ` · ${slotLabels[comparedSlot]}`}</p>
              <h3 id="inventory-item-title">{object.name}</h3>
            </div>
          </header>
          <h4>Bonus de l’objet</h4>
          <dl className="inventory-values">
            {STAT_KEYS.map(stat => {
              const value = bonuses?.[stat];
              return value ? <div className="inventory-stat-line" key={stat}><dt><StatHint stat={stat}/></dt>
                <dd className={value > 0 ? 'stat-increase' : 'stat-decrease'}>{signedBonus(value)}</dd>
              </div> : null;
            })}
          </dl>
          {showRingChoice && <div role="group" aria-label="Anneau à remplacer" className="inventory-ring-choice">
            {ringSlots.map(ring => <button key={ring} type="button" aria-pressed={equipSlot === ring}
              onClick={() => setPreferredRing(ring)}>{slotLabels[ring]}</button>)}
          </div>}
          <div className="inventory-comparison">
            <h4>{worn ? 'Après retrait' : replaced ? 'Après remplacement' : 'Une fois équipé'}</h4>
            {effects.length > 0 ? <dl className="inventory-values">
              {effects.map(effect => <div className="inventory-stat-line" key={effect.stat}><dt><StatHint stat={effect.stat}/></dt>
                <dd>{effect.before} → <strong className={effect.after > effect.before ? 'stat-increase' : 'stat-decrease'}>{effect.after}</strong></dd>
              </div>)}
            </dl> : <p>Aucun changement de statistiques.</p>}
          </div>
          <button className={`inventory-action ${worn ? 'secondary' : 'primary'}`} type="button" disabled={!destination}
            onClick={() => { if (destination) transfer(selected, destination); }}>
            {worn ? 'Déséquiper' : 'Équiper'}
          </button>
          {worn && <p className="inventory-action-note">{destination
            ? 'L’objet revient dans la première case libre du sac.'
            : 'Sac plein. Libérez une case pour retirer cet objet.'}</p>}
          {!worn && replaced && <p className="inventory-action-note">{replaced === selected.item
            ? 'Un objet identique occupe déjà cet emplacement.'
            : <><strong>{ITEMS[replaced].name}</strong> revient dans la case libérée du sac.</>}</p>}
        </> : <>
          <h3 id="inventory-item-title">Fiche objet</h3>
          <p className="inventory-empty-detail">Sélectionnez un objet du sac ou de l’équipement pour voir ses bonus.</p>
        </>}
      </section>
      <section className="inventory-pane inventory-gear" aria-labelledby="equipment-title">
        <div className="inventory-pane-heading">
          <h3 id="equipment-title">Équipement</h3>
          <span>{equippedCount} / {EQUIPMENT_SLOTS.length}</span>
        </div>
        <div className="inventory-wear-map">
          <img className="inventory-wear-avatar" src={`/graphics/Battlers/${profile.file}`} alt="" draggable={false}/>
          <div className="equipment-slots">
            {wornSlotOrder.map(id => slot({ area: 'equipment', slot: id }, slotLabels[id]))}
          </div>
        </div>
        <section className="inventory-character" aria-labelledby="inventory-character-title">
          <h4 id="inventory-character-title">Statistiques du personnage</h4>
          <p className="inventory-resource-stats">
            <span className="inventory-stat-line"><StatHint stat="maxHp">{maximumHp(totals)} PV max</StatHint></span>
            <span className="inventory-stat-line"><StatHint stat="maxMp">{maximumMp(totals)} PM max</StatHint></span>
          </p>
          <div className="inventory-progress">
            <span>{nextLevelXp === null ? 'Niveau maximal' : `${formatXp(player.xp)} / ${formatXp(nextLevelXp)} XP`}</span>
            {player.skillPoints > 0 && <span>{player.skillPoints} point{player.skillPoints > 1 ? 's' : ''} de compétence</span>}
          </div>
          <dl>{STAT_KEYS.map(stat => <div className="inventory-stat-line" key={stat}>
            <dt><StatHint stat={stat}/></dt><dd>{totals[stat]}</dd>
          </div>)}</dl>
        </section>
      </section>
    </div>
    {preview && <div className="inventory-drag-preview" aria-hidden="true" style={{left: preview.x, top: preview.y}}>
      <ItemPicture item={preview.item}/>
    </div>}
  </dialog>;
}
