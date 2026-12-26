/**
 * Where a movement is, from 0 to 1, and how it gets on from there. It can be turned round at any moment: it brakes and
 * comes back instead of jumping. At rest `step` does nothing.
 */
export type Playhead = {
  position(): number;
  /** Where it is going. */
  goal(): number;
  /** Sets off for a place, or is there at once without `animated`. */
  go(goal: number, animated: boolean): void;
  /** Puts it somewhere and leaves it there, for whoever holds the movement in their own hand. */
  hold(position: number): void;
  /** Moves on by some seconds. Returns whether it is still moving. */
  step(seconds: number): boolean;
};

/** How long it takes to get to full speed or to brake, as a part of the whole movement. */
const TURNING_PART = 0.12;

/** `forth` and `back` are the seconds for the whole way in either direction. */
export function createPlayhead(forth: number, back = forth, start = 0): Playhead {
  let at = start,
    to = start,
    speed = 0;
  return {
    position: () => at,
    goal: () => to,
    go(goal, animated) {
      to = goal;
      if (!animated) {
        at = goal;
        speed = 0;
      }
    },
    hold(position) {
      at = to = position;
      speed = 0;
    },
    step(seconds) {
      if (at === to) {
        speed = 0;
        return false;
      }
      const way = to - at,
        whole = way > 0 ? forth : back,
        wanted = Math.sign(way) / whole,
        change = seconds / (TURNING_PART * whole * whole);
      speed += Math.max(-change, Math.min(change, wanted - speed));
      const next = at + speed * seconds;
      if (way > 0 ? next >= to : next <= to) {
        at = to;
        speed = 0;
        return false;
      }
      at = Math.min(1, Math.max(0, next));
      return true;
    },
  };
}
