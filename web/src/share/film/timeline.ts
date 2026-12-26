/**
 * Where a film is, which part of it is kept, and whether it runs. Places are parts of the whole from 0 to 1, so they stay
 * on the same picture when the film is made slower or faster.
 */
export type Marker = 'start' | 'end';
export type Cut = Readonly<Record<Marker, number>>;
export type Timeline = { seconds: number; at: number; cut: Cut; playing: boolean };

export type Transport = {
  get(): Timeline;
  subscribe(listener: () => void): () => void;
  /** Another film: from its beginning, uncut. */
  load(seconds: number, playing: boolean): void;
  /** The same film, slower or faster. */
  setLength(seconds: number): void;
  setPlaying(playing: boolean): void;
  toggle(): void;
  /** Moves on by the time that has passed on a clock in milliseconds. A late call skips ahead. */
  tick(now: number): void;
  /** Stands still while something holds it, such as a finger on the bar. */
  hold(held: boolean): void;
  seek(second: number): void;
  /** Stops and moves by a little. */
  step(seconds: number): void;
  mark(marker: Marker, second: number): void;
  unmark(marker: Marker): void;
};

const SHORTEST_CUT_S = 1;
/** One small step along a film, and a larger one. */
export const STEP_S = 0.1,
  LEAP_S = 1;
const WHOLE: Cut = { start: 0, end: 1 };

const within = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Keeps a cut at least a second long, moving the other marker only where the first one alone cannot. */
function atLeast({ start, end }: Cut, seconds: number): Cut {
  const least = Math.min(1, SHORTEST_CUT_S / seconds),
    from = within(start, 0, 1 - least);
  return { start: from, end: within(end, from + least, 1) };
}

export const secondsOf = ({ seconds, at, cut }: Timeline) => ({
  at: at * seconds,
  start: cut.start * seconds,
  end: cut.end * seconds,
  kept: (cut.end - cut.start) * seconds,
});

export function createTransport(seconds = 10): Transport {
  let now: Timeline = { seconds, at: 0, cut: WHOLE, playing: false },
    last: number | null = null,
    held = false;
  const listeners = new Set<() => void>();
  const change = (next: Partial<Timeline>) => {
    now = { ...now, ...next };
    for (const listener of listeners) listener();
  };
  const seek = (second: number) => change({ at: within(second / now.seconds, 0, 1) });
  const setPlaying = (playing: boolean) => {
    last = null;
    change({ playing });
  };
  return {
    get: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load(length, playing) {
      last = null;
      change({ seconds: length, at: 0, cut: WHOLE, playing });
    },
    setLength(length) {
      change({ seconds: length, cut: atLeast(now.cut, length) });
    },
    setPlaying,
    toggle() {
      setPlaying(!now.playing);
    },
    tick(time) {
      const passed = last === null ? 0 : Math.max(0, time - last) / 1000;
      last = time;
      if (!now.playing || held) return;
      const { start, end } = now.cut,
        next = now.at + passed / now.seconds;
      change({ at: next < start ? start : next < end ? next : start + ((next - start) % (end - start)) });
    },
    hold(next) {
      held = next;
      last = null;
    },
    seek,
    step(by) {
      setPlaying(false);
      seek(now.at * now.seconds + by);
    },
    mark(marker, second) {
      const part = second / now.seconds,
        least = SHORTEST_CUT_S / now.seconds,
        { start, end } = now.cut;
      change({
        cut:
          marker === 'start'
            ? { start: within(part, 0, end - least), end }
            : { start, end: within(part, start + least, 1) },
      });
    },
    unmark(marker) {
      change({ cut: { ...now.cut, [marker]: WHOLE[marker] } });
    },
  };
}
