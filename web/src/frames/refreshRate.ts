/** Learns how often the screen refreshes from the refreshes the page sees, also after the window moved to another screen. */
export type RefreshClock = {
  seen(now: number): void;
  /** Nothing was asked for since the last refresh, so the time until the next one says nothing. */
  paused(): void;
  /** Milliseconds between two refreshes. */
  intervalMs(): number;
};

const USUAL_MS = 1000 / 60;
/** Enough to look past some late frames, and few enough to notice another screen within half a second. */
const REMEMBERED = 24;
const LEAST = 6;

export function createRefreshClock(): RefreshClock {
  const gaps: number[] = [];
  let last: number | null = null,
    interval = USUAL_MS;
  return {
    seen(now) {
      if (last !== null && now - last > 1) {
        gaps.push(now - last);
        if (gaps.length > REMEMBERED) gaps.shift();
        if (gaps.length >= LEAST) interval = shortGap(gaps);
      }
      last = now;
    },
    paused() {
      last = null;
    },
    intervalMs: () => interval,
  };
}

/** A late frame only ever makes a gap longer, so the shorter ones tell the truth; the very shortest may be a stray. */
const shortGap = (gaps: readonly number[]) => [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 4)]!;
