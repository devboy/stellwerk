import type { PointerEvent } from 'react';
import { Button, HintLine } from '../../design';
import './timeline.css';

export type Moment = { text: string; /** The state that is saved right now. */ current: boolean };
export type TimelineProps = {
  moments: readonly Moment[];
  at: number;
  hints: readonly { id: string; keys: readonly string[]; label: string; run(): void }[];
  onGo(index: number): void;
  onReturn(): void;
  onClose(): void;
};

/** Everything that can still be undone or redone as one line to hold and pull. */
export function Timeline({ moments, at, hints, onGo, onReturn, onClose }: TimelineProps) {
  const last = moments.length - 1,
    now = moments.findIndex(({ current }) => current),
    part = (index: number) => `${last ? (index / last) * 100 : 0}%`;
  const pull = (event: PointerEvent<HTMLDivElement>) => {
    if (event.type === 'pointerdown') event.currentTarget.setPointerCapture(event.pointerId);
    else if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { left, width } = event.currentTarget.getBoundingClientRect();
    onGo(Math.max(0, Math.min(last, Math.round(((event.clientX - left) / width) * last))));
  };
  const { text, current } = moments[at]!;
  return (
    <section className="timeline k-ui" aria-label="What changed">
      <div className="timeline__words k-shade" aria-live="polite">
        <strong>{text}</strong>
        <span>
          {current
            ? 'As it is now'
            : `${Math.abs(at - now)} ${Math.abs(at - now) === 1 ? 'change' : 'changes'} ${at < now ? 'ago' : 'ahead'}. You are only looking.`}
        </span>
        {!current && (
          <Button look="main" keys={['↵']} onClick={onReturn}>
            Bring this back
          </Button>
        )}
      </div>
      {/* The keys do the same everywhere in the studio, so this needs no focus of its own. */}
      <div className="timeline__track" aria-hidden="true" onPointerDown={pull} onPointerMove={pull}>
        <i className="timeline__line" />
        {moments.map((moment, index) => (
          <i
            key={index}
            className="timeline__tick"
            data-now={moment.current || undefined}
            style={{ left: part(index) }}
          />
        ))}
        <i className="timeline__handle" style={{ left: part(at) }} />
      </div>
      <HintLine onBack={onClose} hints={hints} />
    </section>
  );
}
