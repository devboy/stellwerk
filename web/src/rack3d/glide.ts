import { SPRINGS, springStep, type Moving } from '../design/motion.ts';

/** Takes something that is laid out anew from where it is seen to where it belongs, also when that changes on the way. */
export type Glide<State> = {
  /** Where it is shown now. */
  shown(): State;
  /** Where it belongs from now on. The first time, it is simply there. */
  to(target: State): void;
  /** Moves on. Returns whether anything moved. */
  step(seconds: number, animated: boolean): boolean;
  /** Whether it has yet to arrive. */
  moving(): boolean;
};

/** Every number the given part of the way from one to the other; what only the target has is taken as it is. */
function between<State>(from: State, to: State, part: number): State {
  if (typeof to === 'number') return (typeof from === 'number' ? from + (to - from) * part : to) as State;
  if (to instanceof Map)
    return new Map(
      [...to].map(([key, value]) => [key, between((from as Map<unknown, unknown>).get(key) ?? value, value, part)]),
    ) as State;
  if (Array.isArray(to))
    return to.map((value, index) => between((from as unknown[])[index] ?? value, value, part)) as State;
  if (typeof to !== 'object' || to === null || typeof from !== 'object' || from === null) return to;
  return Object.fromEntries(
    Object.entries(to).map(([key, value]) => [key, between((from as Record<string, unknown>)[key], value, part)]),
  ) as State;
}

export function createGlide<State>(): Glide<State> {
  const way: Moving = { value: 1, speed: 0 };
  let from: State | undefined, target: State | undefined, shown: State | undefined;
  const moving = () => way.value !== 1 || way.speed !== 0;
  return {
    moving,
    shown: () => shown!,
    to(next) {
      target = next;
      if (shown === undefined) {
        shown = next;
        return;
      }
      from = shown;
      way.value = 0;
    },
    step(seconds, animated) {
      if (!moving()) return false;
      if (animated) springStep(way, 1, SPRINGS.browse, seconds, 10);
      else Object.assign(way, { value: 1, speed: 0 });
      shown = way.value === 1 ? target! : between(from!, target!, way.value);
      return true;
    },
  };
}
