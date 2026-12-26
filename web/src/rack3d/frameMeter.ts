/**
 * Works out frame rates for a picture that is drawn only when it changes. Rest does not count: time runs from the moment
 * a frame was wanted, or from the previous frame if the next one was wanted right after it.
 */
export type FrameMeter = {
  /** The picture went out of date, so a frame is due. */
  wanted(now: number): void;
  drawn(now: number): void;
  read(now: number): FrameReading;
};

export type FrameReading = {
  /** Null while there is nothing to draw. */
  fps: number | null;
  /** Longest frame of the last second, in milliseconds. */
  slowest: number | null;
  /** Frames of the last second that should have been there but weren't. */
  missed: number;
  /** Whether the frames of the last second were all equally far apart. */
  even: boolean;
  /** Frame times of recent movement, oldest first. */
  history: readonly number[];
};

const WINDOW_MS = 1000;
const HISTORY = 120;
/** By which share of the usual time a frame has to be early or late to be seen. */
const UNEVEN = 0.25;
/** A pause this long after the last frame means the movement is over. */
const REST_MS = 250;

/** `pictureMs` is the time between two pictures if none is late. */
export function createFrameMeter(pictureMs: () => number): FrameMeter {
  let frames: { at: number; took: number }[] = [];
  const history: number[] = [];
  let lastDrawn = -Infinity,
    wantedAt: number | null = null;
  return {
    wanted(now) {
      wantedAt ??= now;
    },
    drawn(now) {
      const usual = pictureMs();
      const since = wantedAt ?? now;
      // Input arrives between refreshes, so a request within one of them continues the same movement.
      const continues = since - lastDrawn <= usual * 1.5;
      // The first frame of a movement cannot come sooner than the next refresh; only what goes beyond that is slow.
      const took = continues ? now - lastDrawn : Math.max(usual, now - since);
      lastDrawn = now;
      wantedAt = null;
      frames = [...frames.filter(({ at }) => at > now - WINDOW_MS), { at: now, took }];
      history.push(took);
      if (history.length > HISTORY) history.shift();
    },
    read(now) {
      const waiting = wantedAt === null ? 0 : now - wantedAt;
      const resting = waiting === 0 && now - lastDrawn > REST_MS;
      const recent = frames.filter(({ at }) => at > now - WINDOW_MS);
      if (resting || (!recent.length && waiting === 0))
        return { fps: null, slowest: null, missed: 0, even: true, history };
      const usual = pictureMs();
      // A frame that is overdue right now is as slow as it has been so far.
      const overdue = waiting > usual * 1.5 ? waiting : 0;
      const times = recent.map(({ took }) => took);
      const total = times.reduce((sum, took) => sum + took, overdue);
      return {
        fps: total ? (times.length / total) * 1000 : 0,
        slowest: Math.max(overdue, ...times),
        missed: [...times, overdue].reduce((sum, took) => sum + Math.max(0, Math.round(took / usual) - 1), 0),
        even: !overdue && times.every(took => Math.abs(took - usual) < usual * UNEVEN),
        history,
      };
    },
  };
}
