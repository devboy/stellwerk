import { arrivalAt, ARRIVAL_SECONDS, ROOM_DARK_SECONDS } from '../design/arrival.ts';
import type { Dusk } from '../design/scene.ts';
import type { CameraPose } from './cameraRig.ts';

/** The opening moment. It runs once per load of the page, never holds anything up, and ends with the first input. */
export type Arrival = {
  /** Starts it from the dark, unless this page has had it or the 3D view opens later. */
  begin(to: CameraPose): void;
  running(): boolean;
  /** Whether this page still has it ahead. */
  due(): boolean;
  /** Resolves once it is over, or at once if none runs. */
  landed(): Promise<void>;
  /** Leads to another view from now on, because the window changed. */
  aim(to: CameraPose): void;
  /** Shows the moment that belongs to this time of the clock, however many frames were dropped before it. */
  step(now: number): void;
  /** Leaves it where it is. */
  end(): void;
  dispose(): void;
};

export type ArrivalSurroundings = {
  show(moment: { shot: CameraPose; dusk: Dusk }): void;
  /** It is over. `at` is where the camera was going, if it isn't there yet. */
  over(to: CameraPose | null): void;
  /** Whether all of the room is there to come into the light. */
  roomReady(): boolean;
};

/** Tells the styles that the picture belongs to the rack alone for now. */
const tell = (arriving: boolean) => {
  document.documentElement.toggleAttribute('data-arriving', arriving);
};

const INPUTS = ['pointerdown', 'wheel', 'keydown'] as const;
let hadIt = false;

export function createArrival({ show, over, roomReady }: ArrivalSurroundings): Arrival {
  let to: CameraPose | null = null,
    startedAt: number | null = null,
    passed = 0,
    room = 0,
    waiting: (() => void)[] = [];
  const settle = () => {
    for (const resolve of waiting.splice(0)) resolve();
  };
  const finish = (rest: CameraPose | null) => {
    to = null;
    tell(false);
    for (const input of INPUTS) window.removeEventListener(input, end, true);
    over(rest);
    settle();
  };
  const end = () => {
    if (to) finish(to);
  };
  return {
    begin(pose) {
      if (hadIt) return;
      hadIt = true;
      to = pose;
      startedAt = null;
      passed = room = 0;
      tell(true);
      for (const input of INPUTS) window.addEventListener(input, end, { capture: true, passive: true });
      show(arrivalAt(0, to));
    },
    running: () => to !== null,
    due: () => !hadIt,
    landed: () => (to ? new Promise(resolve => waiting.push(resolve)) : Promise.resolve()),
    aim(pose) {
      if (to) to = pose;
    },
    step(now) {
      if (!to) return;
      startedAt ??= now;
      const seconds = (now - startedAt) / 1000 - passed;
      passed += seconds;
      // A room that was not ready catches up, without a step.
      room = Math.min(passed, roomReady() ? room + seconds * 2 : Math.min(room + seconds, ROOM_DARK_SECONDS));
      show(arrivalAt(passed, to, room));
      if (passed >= ARRIVAL_SECONDS) finish(null);
    },
    end,
    dispose() {
      to = null;
      tell(false);
      for (const input of INPUTS) window.removeEventListener(input, end, true);
      settle();
    },
  };
}

/** The 3D view was opened from elsewhere, so this page has no arrival any more. */
export function skipArrival() {
  hadIt = true;
}
