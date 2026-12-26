import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { scaled } from '../design/scale';
import { Icon } from '../design';
import type { CaseSize, SizeRange } from '../model/caseSizes';
import { commonHpBeyond, snapHp } from './draft';
import { handlePlaces, onRow, type CaseFollower, type ScreenPoint } from './places';
import './casing.css';

/** How far outside the case the handles stand, in interface pixels. */
const OUT_PX = 26,
  ABOVE_PX = 30;

type Props = {
  follower: CaseFollower;
  size: CaseSize;
  range: SizeRange;
  /** The upright rows, top to bottom. */
  rows: readonly { id: string; label: string }[];
  /** What the label at the width handle says while it is dragged. */
  says: string;
  dragging: boolean;
  /** A width that is being tried: by the pointer, or by an arrow key that is held down. `onDrop` ends it. */
  onDrag(hp: number): void;
  onDrop(): void;
  onAddRow(): void;
  onRemoveRow(id: string): void;
};

const place = (element: HTMLElement | null | undefined, { x, y }: ScreenPoint) => {
  if (element) element.style.transform = `translate(${x}px, ${y}px)`;
};

/** The handles on the case itself. The views say where the case is; everything that pointer and keys do is here. */
export function CaseHandles({
  follower,
  size,
  range,
  rows,
  says,
  dragging,
  onDrag,
  onDrop,
  onAddRow,
  onRemoveRow,
}: Props) {
  const root = useRef<HTMLDivElement>(null),
    side = useRef<HTMLDivElement>(null),
    above = useRef<HTMLDivElement>(null),
    minus = useRef(new Map<string, HTMLDivElement>());
  const places = useRef<ReturnType<typeof handlePlaces>>(null),
    pointer = useRef<ScreenPoint>({ x: -1, y: -1 });
  const drag = useRef<{ id: number; from: ScreenPoint; perHp: ScreenPoint; hp: number } | null>(null);

  const point = () => {
    places.current?.ends.forEach((ends, index) =>
      minus.current
        .get(rows[index]?.id ?? '')
        ?.toggleAttribute('data-near', onRow(pointer.current, ends, scaled(OUT_PX * 2))),
    );
  };
  useEffect(
    () =>
      follower.follow(reported => {
        const next = (places.current = handlePlaces(reported));
        root.current!.hidden = !next;
        if (!next) return;
        const length = Math.hypot(next.perHp.x, next.perHp.y) || 1,
          out = { x: next.perHp.x / length, y: next.perHp.y / length };
        place(side.current, { x: next.side.x + out.x * scaled(OUT_PX), y: next.side.y + out.y * scaled(OUT_PX) });
        place(above.current, { x: next.above.x, y: next.above.y - scaled(ABOVE_PX) });
        next.ends.forEach(({ left }, index) =>
          place(minus.current.get(reported[index]!.id), {
            x: left.x - out.x * scaled(OUT_PX),
            y: left.y - out.y * scaled(OUT_PX),
          }),
        );
        point();
      }),
    [follower, rows],
  );
  useEffect(() => {
    const move = (event: globalThis.PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
      point();
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, [rows]);

  const take = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !places.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId,
      from: { x: event.clientX, y: event.clientY },
      perHp: places.current.perHp,
      hp: size.hp,
    };
    onDrag(size.hp);
  };
  const pull = (event: PointerEvent<HTMLButtonElement>) => {
    const held = drag.current;
    if (!held || held.id !== event.pointerId) return;
    const { x, y } = held.perHp;
    onDrag(
      snapHp(
        held.hp + ((event.clientX - held.from.x) * x + (event.clientY - held.from.y) * y) / (x * x + y * y || 1),
        range,
      ),
    );
  };
  const letGo = (event: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    onDrop();
  };
  const step = (event: KeyboardEvent) => {
    const direction =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? -1
          : 0;
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    onDrag(event.shiftKey ? commonHpBeyond(size.hp, direction, range) : size.hp + direction);
  };
  const release = () => {
    if (!drag.current) onDrop();
  };

  return (
    <div ref={root} className="case-handles k-ui" data-dragging={dragging || undefined} hidden>
      <div ref={side} className="case-handle case-handle--side">
        <button
          type="button"
          role="slider"
          aria-label="Width"
          aria-valuemin={range.hp.min}
          aria-valuemax={range.hp.max}
          aria-valuenow={size.hp}
          aria-valuetext={says}
          onPointerDown={take}
          onPointerMove={pull}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          onKeyDown={step}
          onKeyUp={release}
          onBlur={release}
        >
          <i />
          <i />
        </button>
        <output className="case-handle__says">{says}</output>
      </div>
      <div ref={above} className="case-handle case-handle--add">
        {size.rows < range.rows.max && !dragging && (
          <button type="button" aria-label="Add a row on top" title="Add a row on top" onClick={onAddRow}>
            <Icon name="plus" size={18} />
          </button>
        )}
      </div>
      {size.rows > range.rows.min &&
        !dragging &&
        rows.map(row => (
          <div
            key={row.id}
            ref={element => {
              if (element) minus.current.set(row.id, element);
              else minus.current.delete(row.id);
            }}
            className="case-handle case-handle--remove"
          >
            <button
              type="button"
              aria-label={`Remove ${row.label}`}
              title={`Remove ${row.label}`}
              onClick={() => onRemoveRow(row.id)}
            >
              <i />
            </button>
          </div>
        ))}
    </div>
  );
}
