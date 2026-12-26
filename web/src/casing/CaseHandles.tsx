import { Fragment, useEffect, useRef, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { scaled } from '../design/scale';
import { MenuButton } from '../design';
import { PITCH_MM, SHALLOW_PITCH_MM, type Case } from '../generated/contracts';
import { losesRow, ownLine, takesRow } from '../model/caseChange';
import { DEFAULT_SHALLOW, formatName, SHALLOW, type RowFormat, type ShallowFormat } from '../model/rowFormat';
import { uprightRows } from '../model/caseSizes';
import type { CaseSize, SizeRange } from '../model/caseSizes';
import { commonHpBeyond, snapHp } from './draft';
import { handlePlaces, onRow, type CaseFollower, type ScreenPoint } from './places';
import './casing.css';

/** How far outside the case the handles stand, in interface pixels. */
const OUT_PX = 26;
/** The minus of a row stands further out than the plus between two, so that a low row has room for both. */
const MINUS_PX = OUT_PX + 34;
/** How far the format of a 1U row stands inside its right end. */
const INSIDE_PX = 8;

type Props = {
  follower: CaseFollower;
  /** The case as it is being made. */
  value: Case;
  size: CaseSize;
  range: SizeRange;
  /** What the label at the width handle says while it is dragged. */
  says: string;
  dragging: boolean;
  /** A width that is being tried: by the pointer, or by an arrow key that is held down. `onDrop` ends it. */
  onDrag(hp: number): void;
  onDrop(): void;
  onAddRow(at: number, format: RowFormat): void;
  onRemoveRow(id: string): void;
  onFormat(id: string, format: ShallowFormat): void;
};

const place = (element: HTMLElement | SVGElement | null | undefined, { x, y }: ScreenPoint) => {
  if (element) element.style.transform = `translate(${x}px, ${y}px)`;
};

type Elements<Key> = { current: Map<Key, HTMLElement | SVGElement> };

/** Keeps the element of one of many under its key. */
const kept =
  <Key,>(elements: Elements<Key>, key: Key) =>
  (element: HTMLElement | SVGElement | null) => {
    if (element) elements.current.set(key, element);
    else elements.current.delete(key);
  };

/** A place a row can go: a quiet + at its left end, which shows the gap and offers the two heights. */
function AddRow({
  name,
  value,
  onGap,
  onAdd,
}: {
  name: string;
  value: Case;
  onGap(shown: boolean): void;
  onAdd(format: RowFormat, byPointer?: boolean): void;
}) {
  const left = ownLine(value);
  const entries = [
    ...(takesRow(value, undefined)
      ? [{ label: '3U row', detail: 'Eurorack modules', run: (byPointer?: boolean) => onAdd(undefined, byPointer) }]
      : []),
    ...(takesRow(value, DEFAULT_SHALLOW)
      ? [
          {
            label: '1U row',
            detail: left ?? 'For 1U modules',
            run: (byPointer?: boolean) => onAdd(DEFAULT_SHALLOW, byPointer),
          },
        ]
      : []),
  ];
  const leave = (event: FocusEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget)) onGap(false);
  };
  if (!entries.length) return null;
  return (
    <div
      className="case-place__button"
      onPointerEnter={() => onGap(true)}
      onPointerLeave={event => {
        if (!event.currentTarget.contains(document.activeElement)) onGap(false);
      }}
      // A click leaves the focus on the +, which must not leave the gap lit.
      onFocus={event => {
        if (event.target.matches(':focus-visible')) onGap(true);
      }}
      onBlur={leave}
    >
      <MenuButton label={name} icon="plus" align="start" entries={entries} />
    </div>
  );
}

/** The height of a 1U row, chosen on the row, as most people don't know there are two. */
function FormatChoice({ format, onFormat }: { format: ShallowFormat; onFormat(format: ShallowFormat): void }) {
  return (
    <div className="case-place__format">
      <MenuButton
        label="1U format"
        name={`1U format: ${formatName(format)}`}
        entries={SHALLOW.map(option => ({
          label: formatName(option),
          group: 'Two 1U heights that don’t swap. Check your case.',
          checked: option === format,
          find: true,
          run: () => onFormat(option),
        }))}
      >
        <span>{formatName(format)}</span>
      </MenuButton>
    </div>
  );
}

/** The handles on the case itself. The views say where the case is; everything that pointer and keys do is here. */
export function CaseHandles({
  follower,
  value,
  size,
  range,
  says,
  dragging,
  onDrag,
  onDrop,
  onAddRow,
  onRemoveRow,
  onFormat,
}: Props) {
  const rows = uprightRows(value);
  const root = useRef<HTMLDivElement>(null),
    side = useRef<HTMLDivElement>(null),
    gaps = useRef(new Map<number, HTMLElement | SVGElement>()),
    bands = useRef(new Map<number, HTMLElement | SVGElement>()),
    formats = useRef(new Map<string, HTMLElement | SVGElement>()),
    minus = useRef(new Map<string, HTMLElement | SVGElement>());
  /** Puts the keyboard at the + of this place, once the rows have changed. */
  const goTo = (at: number) => requestAnimationFrame(() => gaps.current.get(at)?.querySelector('button')?.focus());
  const rowsNow = useRef(rows);
  rowsNow.current = rows;
  const places = useRef<ReturnType<typeof handlePlaces>>(null),
    pointer = useRef<ScreenPoint>({ x: -1, y: -1 });
  const drag = useRef<{ id: number; from: ScreenPoint; perHp: ScreenPoint; hp: number } | null>(null);

  const point = () => {
    places.current?.ends.forEach((ends, index) =>
      minus.current
        .get(rowsNow.current[index]?.id ?? '')
        ?.toggleAttribute('data-near', onRow(pointer.current, ends, scaled(MINUS_PX + OUT_PX))),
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
        // Rows as they are shown, which may be a frame behind the rows of the case.
        const shown = new Map(rowsNow.current.map(row => [row.id, row]));
        // Half of one 1U row on screen, measured on the first row whose height is known.
        const known = reported.findIndex(({ id }) => shown.has(id)),
          pitch = shown.get(reported[known]?.id ?? '')?.pitchMm ?? PITCH_MM,
          half = (next.ends[Math.max(0, known)]!.half / pitch) * SHALLOW_PITCH_MM || 0;
        const beside = ({ x, y }: ScreenPoint, by: number) => ({ x: x - out.x * by, y: y - out.y * by });
        next.gaps.forEach(([left, right], at) => {
          place(gaps.current.get(at), beside(left, scaled(OUT_PX)));
          // On top and below the gap opens outwards, between two rows into both of them.
          const up = at === 0 ? 2 * half : at === reported.length ? 0 : half;
          bands.current.get(at)?.setAttribute(
            'points',
            [
              [left.x, left.y - up],
              [right.x, right.y - up],
              [right.x, right.y - up + 2 * half],
              [left.x, left.y - up + 2 * half],
            ].join(' '),
          );
        });
        // Low rows stand closer than their formats are high, which then hang one below the other.
        let below = -Infinity;
        next.ends.forEach(({ left, right }, index) => {
          place(minus.current.get(reported[index]!.id), beside(left, scaled(MINUS_PX)));
          const format = formats.current.get(reported[index]!.id),
            choice = format?.querySelector<HTMLElement>('.k-menu-button');
          if (!choice) return;
          const at = beside(right, scaled(INSIDE_PX));
          at.y = Math.max(at.y, below);
          below = at.y + choice.offsetHeight + scaled(INSIDE_PX) / 2;
          place(format, at);
        });
        point();
      }),
    [follower, value],
  );
  useEffect(() => {
    const move = (event: globalThis.PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
      point();
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);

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
      {!dragging && (
        <>
          <svg className="case-gaps" aria-hidden="true">
            {Array.from({ length: rows.length + 1 }, (_, at) => (
              <polygon key={at} ref={kept(bands, at)} />
            ))}
          </svg>
          {Array.from({ length: rows.length + 1 }, (_, at) => {
            const row = rows[at],
              before = rows[at - 1];
            return (
              <Fragment key={row?.id ?? 'end'}>
                <div ref={kept(gaps, at)} className="case-place">
                  <AddRow
                    name={`Add a row ${!before ? 'on top' : !row ? `below ${before.label}` : `between ${before.label} and ${row.label}`}`}
                    value={value}
                    onGap={shown => bands.current.get(at)?.toggleAttribute('data-shown', shown)}
                    onAdd={(format, byPointer) => {
                      bands.current.get(at)?.removeAttribute('data-shown');
                      onAddRow(at, format);
                      // By keyboard one goes on at the + on top of the new row, so that its format and minus come next.
                      if (!byPointer) goTo(at);
                    }}
                  />
                </div>
                {row?.format && (
                  <div ref={kept(formats, row.id)} className="case-place">
                    <FormatChoice format={row.format} onFormat={format => onFormat(row.id, format)} />
                  </div>
                )}
                {row && losesRow(value, row.id) && (
                  <div ref={kept(minus, row.id)} className="case-handle case-handle--remove">
                    <button
                      type="button"
                      aria-label={`Remove ${row.label}`}
                      title={`Remove ${row.label}`}
                      onClick={event => {
                        onRemoveRow(row.id);
                        // By keyboard one goes on at the + of the place the row was, not at another row's minus.
                        if (!event.detail) goTo(at);
                      }}
                    >
                      <i />
                    </button>
                  </div>
                )}
              </Fragment>
            );
          })}
        </>
      )}
    </div>
  );
}
