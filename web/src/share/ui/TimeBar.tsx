import { useRef, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from 'react';
import { IconButton } from '../../design';
import { LEAP_S, secondsOf, STEP_S, type Marker, type Transport } from '../film/timeline.ts';

const DRAG_PX = 2;

const tenths = (seconds: number) => `${Math.round(seconds * 10) / 10} s`;
const NAMES: Record<Marker, string> = { start: 'Start', end: 'End' };

/** Where the film is, what is kept of it, and whether it runs. */
export function TimeBar({ transport }: { transport: Transport }) {
  const timeline = useSyncExternalStore(transport.subscribe, transport.get),
    { at, start, end, kept } = secondsOf(timeline),
    { seconds, playing } = timeline;
  const track = useRef<HTMLDivElement>(null),
    drag = useRef<{ marker: Marker | null; x: number; moved: boolean } | null>(null),
    pressed = useRef<Marker | null>(null);
  const secondAt = (x: number) => {
    const box = track.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - box.left) / box.width)) * seconds;
  };
  /** A marker shows the picture of its own moment while it is dragged. */
  const pull = (marker: Marker | null, x: number) => {
    if (!marker) {
      transport.seek(secondAt(x));
      return;
    }
    transport.mark(marker, secondAt(x));
    transport.seek(secondsOf(transport.get())[marker]);
  };
  const down = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const marker = (event.target as HTMLElement).dataset.marker as Marker | undefined;
    event.currentTarget.setPointerCapture(event.pointerId);
    pressed.current = marker ?? null;
    drag.current = { marker: marker ?? null, x: event.clientX, moved: false };
    transport.hold(true);
    if (!marker) pull(null, event.clientX);
  };
  const move = (event: PointerEvent) => {
    const from = drag.current;
    if (!from || (from.marker && !from.moved && Math.abs(event.clientX - from.x) < DRAG_PX)) return;
    from.moved = true;
    pull(from.marker, event.clientX);
  };
  const up = () => {
    if (drag.current) transport.hold(false);
    drag.current = null;
  };
  const keys = (marker: Marker | null) => (event: KeyboardEvent) => {
    const way = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!way && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    if (!way) {
      transport.toggle();
      return;
    }
    const by = way * (event.shiftKey ? LEAP_S : STEP_S);
    if (!marker) {
      transport.step(by);
      return;
    }
    transport.setPlaying(false);
    transport.mark(marker, secondsOf(transport.get())[marker] + by);
    transport.seek(secondsOf(transport.get())[marker]);
  };
  const slider = (label: string, second: number, marker: Marker | null) => ({
    role: 'slider',
    tabIndex: 0,
    'aria-label': label,
    'aria-valuemin': 0,
    'aria-valuemax': seconds,
    'aria-valuenow': Math.round(second * 10) / 10,
    'aria-valuetext': tenths(second),
    onKeyDown: keys(marker),
    style: { left: `${(second / seconds) * 100}%` },
  });
  return (
    <div className="time-bar" role="group" aria-label="Time">
      <IconButton
        icon={playing ? 'pause' : 'play'}
        label={playing ? 'Pause' : 'Play'}
        keys={['Space']}
        side="above"
        onClick={transport.toggle}
      />
      <output className="time-bar__time">{`${at.toFixed(1)} s of ${tenths(seconds)}`}</output>
      <div
        ref={track}
        className="time-bar__track"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        // The captured pointer makes the double click the track's, not the marker's.
        onDoubleClick={() => {
          if (pressed.current) transport.unmark(pressed.current);
        }}
        data-testid="time-track"
      >
        <i className="time-bar__rail" />
        <i
          className="time-bar__kept"
          style={{ left: `${(start / seconds) * 100}%`, right: `${100 - (end / seconds) * 100}%` }}
        />
        {(['start', 'end'] as const).map(marker => (
          <b
            key={marker}
            className={`time-bar__marker time-bar__marker--${marker}`}
            data-marker={marker}
            title={`${NAMES[marker]} of what is saved. Double-click to reset.`}
            {...slider(NAMES[marker], marker === 'start' ? start : end, marker)}
          />
        ))}
        <b className="time-bar__head" {...slider('Time', at, null)} />
      </div>
      <span className="time-bar__kept-length">{`Saves ${tenths(kept)}`}</span>
    </div>
  );
}
