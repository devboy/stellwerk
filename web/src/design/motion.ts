/** How things move, for the scene and for markup. Times are in milliseconds and match the tokens. */

export const TIMES = { atOnce: 90, quick: 170, settle: 180, move: 340, travel: 700 } as const;

/** A spring by how it feels: `response` is roughly the time to arrive in seconds, `damping` 1 arrives without overshoot. */
export type Spring = { response: number; damping: number };

export const SPRINGS = {
  /** A module rises out of the rack, or a label finds its place. */
  lift: { response: 0.42, damping: 0.86 },
  /** A module or plug lands. It gives a little. */
  land: { response: 0.3, damping: 0.68 },
  /** Something heavy follows the hand that holds it. */
  carry: { response: 0.2, damping: 0.82 },
  /** Light comes and goes. */
  light: { response: 0.36, damping: 1 },
  /** A row of things follows the one someone is pointing at, and comes to rest without overshoot. */
  browse: { response: 0.32, damping: 1 },
} as const satisfies Record<string, Spring>;

export type Moving = { value: number; speed: number };

const STEP = 1 / 240;
const RESTS = 1e-4;

/** Moves one value on by `seconds`, in place. Returns false once it rests exactly on the target. */
export function springStep(
  moving: Moving,
  target: number,
  { response, damping }: Spring,
  seconds: number,
  scale = 1,
): boolean {
  const pull = ((2 * Math.PI) / response) ** 2,
    drag = (4 * Math.PI * damping) / response;
  for (let left = Math.min(seconds, 0.1); left > 0; left -= STEP) {
    const step = Math.min(STEP, left);
    moving.speed += (pull * (target - moving.value) - drag * moving.speed) * step;
    moving.value += moving.speed * step;
  }
  if (Math.abs(target - moving.value) > RESTS * scale || Math.abs(moving.speed) > RESTS * scale * 10) return true;
  moving.value = target;
  moving.speed = 0;
  return false;
}

/** Quick at first, a touch too far, and back: something with a little weight comes to rest. For `TIMES.settle`. */
export const weighted = (part: number) => {
  const left = part - 1;
  return part >= 1 ? 1 : 1 + 2.3 * left ** 3 + 1.3 * left ** 2;
};

/** Slow at both ends. For a movement with a fixed length, such as the arrival. */
export const glide = (part: number) => {
  const at = Math.max(0, Math.min(1, part));
  return at * at * at * (at * (6 * at - 15) + 10);
};

/** Turns every movement of the interface on or off. The scene gets the same switch with its props. */
export function setMotion(on: boolean) {
  document.documentElement.dataset.motion = on ? 'on' : 'off';
}
