import { pictureFrames } from '../frames/pictureFrames.ts';

/** Runs only while there is something to do: input to handle, or a changed picture to draw. */
export type FrameLoop = {
  /** Handle input or pending work before the next frame without necessarily drawing. */
  schedule(): void;
  /** The picture is out of date. */
  invalidate(): void;
  /** Reports to one observer from now on, or to none. */
  observe(observer: FrameObserver | null): void;
  /** Whether nothing is waiting to be handled or drawn. */
  atRest(): boolean;
  dispose(): void;
};

export type FrameObserver = {
  /** A frame is due. Called once per frame, as soon as that is known. */
  wanted(now: number): void;
  drawn(now: number): void;
};

export type FrameTasks = {
  /** Applies pending work. Runs first in every frame. */
  prepare(now: number): void;
  draw(): void;
};

export function createFrameLoop(tasks: FrameTasks): FrameLoop {
  let request: number | undefined;
  let stale = false,
    disposed = false;
  let observer: FrameObserver | null = null;

  const schedule = () => {
    if (!disposed) request ??= pictureFrames.request(tick);
  };
  const tick = (now: number) => {
    request = undefined;
    tasks.prepare(now);
    if (!stale) return;
    stale = false;
    observer?.drawn(now);
    tasks.draw();
  };
  return {
    schedule,
    invalidate() {
      if (!stale) observer?.wanted(performance.now());
      stale = true;
      schedule();
    },
    observe(next) {
      observer = next;
    },
    atRest: () => request === undefined,
    dispose() {
      disposed = true;
      if (request !== undefined) pictureFrames.cancel(request);
    },
  };
}
