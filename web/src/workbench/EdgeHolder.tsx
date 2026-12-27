import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent } from 'react';
import { following, Keys } from '../design';
import { HOLDER } from '../views/covering';
import { beginPress } from '../views/rackGesture';
import { colorKey, colorName, PALETTE, rimStyle } from '../model/cableColor';
import './workbench.css';

const COLUMN = 17,
  HEIGHT = 74;

/** Lets a cable be dragged off the holder. Over the rack the view goes on with it; anywhere else it goes back. */
function useDraggingOff(onTake: (color: string) => void, onPutBack: () => void) {
  const latest = useRef({ onTake, onPutBack }),
    stop = useRef<(() => void) | null>(null),
    dragged = useRef(false);
  latest.current = { onTake, onPutBack };
  useEffect(() => () => stop.current?.(), []);
  const start =
    (color: string) =>
    ({ button, clientX, clientY, timeStamp }: PointerEvent) => {
      if (button !== 0) return;
      const press = beginPress({ x: clientX, y: clientY }, timeStamp),
        at = (event: MouseEvent) => ({ x: event.clientX, y: event.clientY });
      const move = (event: globalThis.PointerEvent) => {
        if (!dragged.current && press.move(at(event))) {
          dragged.current = true;
          latest.current.onTake(color);
        }
      };
      const end = (event: globalThis.PointerEvent) => {
        stop.current?.();
        if (
          dragged.current &&
          press.pulledAway(at(event)) &&
          !(event.target instanceof Element && event.target.closest('.rack-surface'))
        )
          latest.current.onPutBack();
      };
      stop.current?.();
      stop.current = () => {
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', end);
        stop.current = null;
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', end);
    };
  return {
    start,
    forget: () => {
      dragged.current = false;
    },
    wasDragged: () => dragged.current,
  };
}

/** The cable holder at the edge of the picture, for whenever the one in the studio is out of reach. */
export function EdgeHolder({
  color,
  taken,
  onTake,
  onPutBack,
  covers,
}: {
  /** Whether the picture has to keep clear of it, as a desk does, which reaches to the edge. */
  covers: boolean;
  color: string;
  /** The colour of the cable in the hand, empty if that isn't from here, and null without one. */ taken: string | null;
  onTake(color: string): void;
  onPutBack(): void;
}) {
  const drag = useDraggingOff(onTake, onPutBack);
  const full = taken !== null,
    slipped = (event: ReactMouseEvent) => event.detail > 0 && drag.wasDragged();
  return (
    <div
      className="edge-holder"
      data-corner
      data-covers={covers ? 'bottom' : undefined}
      role="region"
      aria-label="Cable holder"
      data-testid="holder"
      {...{ [HOLDER]: '' }}
      onMouseDown={event => event.preventDefault()}
      onPointerDownCapture={drag.forget}
      onClick={event => {
        if (full && !slipped(event)) onPutBack();
      }}
    >
      <div
        className="edge-holder__rail"
        aria-hidden="true"
        style={{ width: following(PALETTE.length * COLUMN + 12) }}
      />
      {PALETTE.map((item, index) => (
        <button
          key={item}
          type="button"
          title={full ? 'Put the cable back' : `Take a ${colorName(item)} cable (${colorKey(index)})`}
          aria-label={full ? 'Put the cable back' : `Take a cable, colour ${index + 1}, ${colorName(item)}`}
          style={rimStyle(item)}
          data-last={item === color || undefined}
          data-taken={item === taken || undefined}
          data-color={item}
          onPointerDown={full ? undefined : drag.start(item)}
          onClick={event => {
            if (!full && !slipped(event)) onTake(item);
          }}
        >
          <svg
            viewBox={`0 0 ${COLUMN} ${HEIGHT}`}
            style={{ width: following(COLUMN), height: following(HEIGHT) }}
            aria-hidden="true"
          >
            <path d={`M5 8C4 26 ${5 + (index % 3)} 40 5.5 ${50 + ((index * 5) % 9)}`} stroke={item} />
            <path
              className="edge-holder__front"
              d={`M11 8C12.5 28 ${9 + (index % 2) * 2} 44 11 ${58 + ((index * 7) % 8)}`}
              stroke={item}
            />
            <rect x="3" y="0" width="4" height="9" rx="1.4" fill={item} />
            <rect className="edge-holder__front" x="9" y="0" width="4" height="9" rx="1.4" fill={item} />
          </svg>
        </button>
      ))}
      <span className="edge-holder__key">
        <Keys names={['C']} />
      </span>
    </div>
  );
}
