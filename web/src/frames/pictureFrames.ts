import { pictureIsDue, pictureInterval, type FrameRate } from './pace.ts';
import { createRefreshClock } from './refreshRate.ts';

/**
 * The one clock for everything that moves in the picture, in 3D and in 2D. It is used like `requestAnimationFrame`, but
 * comes at the pace the user chose, for all at once. Text and lists don't use it; they keep the full rate of the browser.
 */
export type PictureFrames = {
  request(run: FrameRequestCallback): number;
  cancel(id: number): void;
  setRate(rate: FrameRate): void;
  pace(): {
    /** Milliseconds between two pictures. */ pictureMs: number;
    /** Milliseconds between two refreshes of the screen. */ refreshMs: number;
  };
};

export function createPictureFrames(): PictureFrames {
  const clock = createRefreshClock();
  let waiting = new Map<number, FrameRequestCallback>(),
    serial = 0,
    refresh: number | null = null,
    last = -Infinity,
    rate: FrameRate = 'steady';
  const listen = () => {
    refresh ??= requestAnimationFrame(look);
  };
  const look = (now: number) => {
    refresh = null;
    clock.seen(now);
    if (pictureIsDue(now - last, rate, clock.intervalMs())) {
      last = now;
      const due = waiting;
      waiting = new Map();
      for (const id of [...due.keys()]) {
        const run = due.get(id)!;
        // As with the browser's own frames, one that fails doesn't stop the others.
        try {
          run(now);
        } catch (error) {
          reportError(error);
        }
      }
    }
    if (waiting.size) listen();
    else clock.paused();
  };
  return {
    request(run) {
      waiting.set(++serial, run);
      listen();
      return serial;
    },
    cancel(id) {
      waiting.delete(id);
      if (waiting.size || refresh === null) return;
      cancelAnimationFrame(refresh);
      refresh = null;
      clock.paused();
    },
    setRate(next) {
      rate = next;
    },
    pace() {
      const refreshMs = clock.intervalMs();
      return { refreshMs, pictureMs: pictureInterval(rate, refreshMs) };
    },
  };
}

export const pictureFrames = createPictureFrames();
