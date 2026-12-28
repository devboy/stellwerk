/** For tests: a clock that moves only when the test moves it, running what fell due in order of when. */
import type { Clock } from './clock.ts';

export type FakeClock = Clock & { advance(ms: number): void };

export function fakeClock(): FakeClock {
  let now = 0;
  const timers = new Set<{ due: number; run: () => void }>();
  return {
    after(ms, run) {
      const timer = { due: now + ms, run };
      timers.add(timer);
      return () => void timers.delete(timer);
    },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        let next: { due: number; run: () => void } | undefined;
        for (const timer of timers) if (timer.due <= end && (!next || timer.due < next.due)) next = timer;
        if (!next) break;
        timers.delete(next);
        now = next.due;
        next.run();
      }
      now = end;
    },
  };
}
