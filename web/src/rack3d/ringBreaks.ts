/**
 * How the broken ring around an output is broken at its size on screen. It has eight gaps; a small one opens them wide
 * enough to be seen, a smaller one has only every second of them, and the smallest none. The changes are gradual, so
 * that zooming never makes a ring jump between two shapes.
 */
export const RING = {
  /** Gaps of a ring with all of them. */
  gaps: 8,
  /** Of the way from one gap to the next, this much is line, where the ring is large. */
  filled: 0.67,
  /** No gap is narrower than this, in device pixels. */
  narrowestGap: 1.7,
} as const;

/** Ring radii in device pixels between which the gaps come or go. */
const ALL_GAPS = [4.6, 5.6],
  ANY_GAP = [2.4, 3.2];

export type RingBreaks = {
  /** How wide every gap is, in device pixels. */
  gap: number;
  /** How far the gaps are open that only a ring with all of them has, 0 to 1. */
  second: number;
  /** How far any gap is open, 0 to 1. At 0 the ring is closed. */
  open: number;
};

const between = ([from, to]: number[], value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export const ringBreaks = (radius: number): RingBreaks => ({
  gap: Math.max(RING.narrowestGap, ((2 * Math.PI * radius) / RING.gaps) * (1 - RING.filled)),
  second: between(ALL_GAPS, radius),
  open: between(ANY_GAP, radius),
});

/** The openness above, as a table the shader reads by radius: `second` and `open` in turn, up to `reach` pixels. */
export function ringBreaksTable(
  reach = 8,
  steps = 64,
): { reach: number; steps: number; data: Uint8Array<ArrayBuffer> } {
  const data = new Uint8Array(steps * 2);
  for (let step = 0; step < steps; step++) {
    const { second, open } = ringBreaks((step / (steps - 1)) * reach);
    data.set([Math.round(second * 255), Math.round(open * 255)], step * 2);
  }
  return { reach, steps, data };
}
