/** `steady` spaces pictures evenly at about 60 a second, `fastest` takes every refresh of the screen. */
export type FrameRate = 'steady' | 'fastest';

const STEADY_HZ = 60;
/** Screens that call themselves 60 or 120 Hz may be a little slower. */
const SLACK = 0.05;

/** Every how many refreshes a picture is drawn: the fewest pictures that are still at least 60 a second. */
const refreshesPerPicture = (rate: FrameRate, refreshMs: number) =>
  rate === 'fastest' ? 1 : Math.max(1, Math.floor(1000 / refreshMs / STEADY_HZ + SLACK));

/** Milliseconds between two pictures. A busy computer makes the screen look slower than it is, so it is never more than for 60 a second. */
export const pictureInterval = (rate: FrameRate, refreshMs: number) =>
  Math.min(refreshesPerPicture(rate, refreshMs) * refreshMs, 1000 / STEADY_HZ);

/**
 * Whether the refresh at hand is the one for the next picture. It counts from the last picture, so nothing drifts, and after
 * a late one the next is a whole step later again. The share of the interval holds until the clock knows a new screen.
 */
export function pictureIsDue(sinceLastMs: number, rate: FrameRate, refreshMs: number): boolean {
  if (rate === 'fastest') return true;
  const interval = pictureInterval(rate, refreshMs);
  return sinceLastMs >= Math.max(interval - refreshMs / 2, interval * 0.8);
}
