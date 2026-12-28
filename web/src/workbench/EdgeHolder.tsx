import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent } from 'react';
import { following, Keys } from '../design';
import { HOLDER } from '../views/covering';
import { beginPress } from '../views/rackGesture';
import { colorKey, colorName, PALETTE, rimStyle } from '../model/cableColor';
import type { HeldOffer, Lead } from '../model/leads';
import './workbench.css';

const COLUMN = 17,
  HEIGHT = 74,
  /** Clip leads hang shorter, so that the two rails stay low. */ CLIP_HEIGHT = 44;

/** Lets a cable be dragged off the holder. Over the rack the view goes on with it; anywhere else it goes back. */
function useDraggingOff(onTake: (color: string, lead: Lead) => void, onPutBack: () => void) {
  const latest = useRef({ onTake, onPutBack }),
    stop = useRef<(() => void) | null>(null),
    dragged = useRef(false);
  latest.current = { onTake, onPutBack };
  useEffect(() => () => stop.current?.(), []);
  const start =
    ({ color, lead }: HeldOffer) =>
    ({ button, clientX, clientY, timeStamp }: PointerEvent) => {
      if (button !== 0) return;
      const press = beginPress({ x: clientX, y: clientY }, timeStamp),
        at = (event: MouseEvent) => ({ x: event.clientX, y: event.clientY });
      const move = (event: globalThis.PointerEvent) => {
        if (!dragged.current && press.move(at(event))) {
          dragged.current = true;
          latest.current.onTake(color, lead);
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

/** A cable hangs by its first plug; its two ends differ a little from cable to cable. */
function HangingCable({ color, index }: { color: string; index: number }) {
  return (
    <>
      <path d={`M5 8C4 26 ${5 + (index % 3)} 40 5.5 ${50 + ((index * 5) % 9)}`} stroke={color} />
      <path
        className="edge-holder__front"
        d={`M11 8C12.5 28 ${9 + (index % 2) * 2} 44 11 ${58 + ((index * 7) % 8)}`}
        stroke={color}
      />
      <rect x="3" y="0" width="4" height="9" rx="1.4" fill={color} />
      <rect className="edge-holder__front" x="9" y="0" width="4" height="9" rx="1.4" fill={color} />
    </>
  );
}

/** A clip lead is thinner and bites onto the rail with the jaws of its clip. */
function HangingClipLead({ color, index }: { color: string; index: number }) {
  const clip = (x: number, front?: string) => (
    <g className={front}>
      <path className="edge-holder__jaws" d={`M${x - 2.4} 0L${x - 0.5} 5M${x + 2.4} 0L${x + 0.5} 5`} />
      <rect x={x - 2} y="4" width="4" height="8" rx="1.6" fill={color} />
    </g>
  );
  return (
    <>
      <path
        className="edge-holder__wire"
        d={`M5 11C4 20 ${5 + (index % 3)} 28 5.5 ${32 + ((index * 5) % 9)}`}
        stroke={color}
      />
      <path
        className="edge-holder__wire edge-holder__front"
        d={`M11 11C12.5 21 ${9 + (index % 2) * 2} 30 11 ${36 + ((index * 7) % 8)}`}
        stroke={color}
      />
      {clip(5)}
      {clip(11, 'edge-holder__front')}
    </>
  );
}

/** The cable holder at the edge of the picture, for whenever the one in the studio is out of reach. */
export function EdgeHolder({
  color,
  taken,
  clips,
  onTake,
  onPutBack,
  covers,
}: {
  /** Whether the picture has to keep clear of it, as a desk does, which reaches to the edge. */
  covers: boolean;
  color: string;
  /** The lead in the hand, with an empty colour if it isn't from here, and null without one. */
  taken: HeldOffer | null;
  /** Whether there are pins, for which it offers clip leads beside the cables. */
  clips: boolean;
  onTake(color: string, lead: Lead): void;
  onPutBack(): void;
}) {
  const drag = useDraggingOff(onTake, onPutBack);
  const full = taken !== null,
    slipped = (event: ReactMouseEvent) => event.detail > 0 && drag.wasDragged();
  const leads: readonly Lead[] = clips ? ['patch', 'clip'] : ['patch'];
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
      {/* The cables first, so that they are at the bottom; clip leads hang on a rail of their own above them. */}
      {leads.map(lead => {
        const own = lead === 'patch',
          Hanging = own ? HangingCable : HangingClipLead,
          height = own ? HEIGHT : CLIP_HEIGHT;
        return (
          <div key={lead} className="edge-holder__row">
            <div
              className="edge-holder__rail"
              aria-hidden="true"
              style={{ width: following(PALETTE.length * COLUMN + 12) }}
            />
            {PALETTE.map((item, index) => (
              <button
                key={item}
                type="button"
                title={
                  full
                    ? 'Put the cable back'
                    : own
                      ? `Take a ${colorName(item)} cable (${colorKey(index)})`
                      : `Take a ${colorName(item)} clip lead`
                }
                aria-label={
                  full
                    ? 'Put the cable back'
                    : `Take a ${own ? 'cable' : 'clip lead'}, colour ${index + 1}, ${colorName(item)}`
                }
                style={rimStyle(item)}
                data-last={(own && item === color) || undefined}
                data-taken={(item === taken?.color && lead === taken.lead) || undefined}
                data-color={item}
                data-lead={lead}
                onPointerDown={full ? undefined : drag.start({ color: item, lead })}
                onClick={event => {
                  if (!full && !slipped(event)) onTake(item, lead);
                }}
              >
                <svg
                  viewBox={`0 0 ${COLUMN} ${height}`}
                  style={{ width: following(COLUMN), height: following(height) }}
                  aria-hidden="true"
                >
                  <Hanging color={item} index={index} />
                </svg>
              </button>
            ))}
            {own && (
              <span className="edge-holder__key">
                <Keys names={['C']} />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
