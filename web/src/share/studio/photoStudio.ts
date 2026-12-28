import type { Project } from '../../generated/contracts.ts';
import type { RackScene } from '../../rack3d/rackScene.ts';
import { createDarkroom, type Darkroom } from '../darkroom/darkroom.ts';
import { createPhotoSet, type PhotoSet } from './set.ts';

/** The rack on loan together with everything needed to take its picture. */
export type PhotoStudio = {
  set: PhotoSet;
  darkroom: Darkroom;
  /** Runs one job after another, as there is only one rack. Each ends early once its signal says so. */
  work<Result>(job: (signal: AbortSignal) => Promise<Result>, stop?: AbortSignal): Promise<Result>;
  /** Stops what is running, lets it put everything back, and then returns the rack. The ordinary view shows no trace of it. */
  close(): Promise<void>;
};

const LOOK_AGAIN_MS = 80;

/** Waits until the 3D scene is there and free. Resolves to null once nobody wants it any more. */
export async function openPhotoStudio(
  sceneNow: () => RackScene | null,
  project: Project | null,
  signal: AbortSignal,
): Promise<PhotoStudio | null> {
  while (!signal.aborted) {
    const lent = await sceneNow()?.lend(signal);
    if (!lent) {
      await new Promise(resolve => setTimeout(resolve, LOOK_AGAIN_MS));
      continue;
    }
    if (signal.aborted) {
      lent.giveBack();
      return null;
    }
    const set = createPhotoSet(lent, project),
      darkroom = createDarkroom(lent),
      closing = new AbortController();
    let last: Promise<unknown> = Promise.resolve();
    return {
      set,
      darkroom,
      work(job, stop) {
        const until = stop ? AbortSignal.any([stop, closing.signal]) : closing.signal;
        const next = last.then(() => {
          until.throwIfAborted();
          return job(until);
        });
        last = next.catch(() => {});
        return next;
      },
      close() {
        closing.abort();
        return last.then(() => {
          darkroom.dispose();
          set.giveBack();
        });
      },
    };
  }
  return null;
}
