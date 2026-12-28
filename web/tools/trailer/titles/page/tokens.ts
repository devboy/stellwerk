import { springStep, SPRINGS, type Spring } from '../../../../src/design/motion.ts';
import { FRAMES_PER_SECOND } from '../../format.ts';

/** The app's motion: durations in frames of the film, read from its tokens, and how things come. */
export type Motion = {
  atOnce: number;
  quick: number;
  move: number;
  /** To arrive: the app's `browse` spring, which never runs past its end, as the `--settle` token does. */
  ease(part: number): number;
};

/** How finely the spring is followed. */
const SAMPLES = 60;

export const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function readMotion(): Motion {
  const css = getComputedStyle(document.documentElement);
  const frames = (name: string) => {
    const value = css.getPropertyValue(name).trim();
    if (!value.endsWith('ms')) throw new Error(`${name} is '${value}', not in ms`);
    return (parseFloat(value) / 1000) * FRAMES_PER_SECOND;
  };
  return {
    atOnce: frames('--at-once'),
    quick: frames('--quick'),
    move: frames('--move'),
    ease: restingCurve(SPRINGS.browse),
  };
}

/** A spring that does not overshoot, over one `response` of its own, ending exactly at 1. */
function restingCurve(spring: Spring) {
  const moving = { value: 0, speed: 0 },
    points = [0];
  for (let sample = 0; sample < SAMPLES; sample++) {
    springStep(moving, 1, spring, spring.response / SAMPLES);
    points.push(Math.min(1, moving.value));
  }
  const end = points.at(-1)!;
  return (part: number) => {
    const at = clamp(part) * (points.length - 1),
      from = Math.min(Math.floor(at), points.length - 2);
    return (points[from]! + (points[from + 1]! - points[from]!) * (at - from)) / end;
  };
}
