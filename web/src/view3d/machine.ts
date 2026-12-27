/** Whether this machine can draw the 3D studio, from what can be told about it. */

export type GraphicsSignals = {
  /** Whether there is a graphics context at all. */
  context: boolean;
  /** What the browser calls the renderer, where it tells. */
  renderer: string;
  /** How long one small compile and draw took. */
  drawMs: number;
  /** The times between the first frames of the studio, once there are any. */
  frameMs?: readonly number[];
};

export type Verdict = 'fine' | 'slow' | 'none';

/** Renderers that draw on the processor. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;
/** A graphics chip does the probe in a few milliseconds, also an old one in a few dozen. */
const SLOW_DRAW_MS = 150;
/** Fewer than five pictures a second. */
const SLOW_FRAME_MS = 200;

const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

export function judge({ context, renderer, drawMs, frameMs = [] }: GraphicsSignals): Verdict {
  if (!context) return 'none';
  return SOFTWARE.test(renderer) || drawMs > SLOW_DRAW_MS || median(frameMs) > SLOW_FRAME_MS ? 'slow' : 'fine';
}
