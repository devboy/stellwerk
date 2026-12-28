import { FRAMES_PER_SECOND } from '../format.ts';
import { fittsSeconds, minimumJerk } from './motion.ts';

export type Point = { x: number; y: number };
export type Bounds = { width: number; height: number };

export type Reach = {
  from: Point;
  to: Point;
  /** The frame it is at `to` on; the way there is worked out backwards from it. */
  arrive: number;
  /** The size of what it aims for. */
  width: number;
  /** A hand with a cable in it moves a little heavier. */
  carrying: boolean;
};

/** A way of the pointer: from when to when it moves, and where it is at any moment. */
export type Path = { start: number; end: number; at(frame: number): Point };

const HEAVIER = 1.25;
/** From this far a hand goes past what it aims for and comes back. */
const LONG_PX = 240,
  OVERSHOOT = { part: 0.035, mostPx: 16, turnsAt: 0.8 };
/** How far the way bows, as a part of its length. */
const BOW = { least: 0.03, most: 0.075 };
const EDGE_PX = 2;
export const framesFor = (distance: number, width: number, carrying: boolean, chance: number) =>
  Math.max(
    8,
    Math.round(fittsSeconds(distance, width) * FRAMES_PER_SECOND * (carrying ? HEAVIER : 1) * (0.93 + 0.14 * chance)),
  );

const clamp = (value: number, most: number) => Math.max(EDGE_PX, Math.min(most - EDGE_PX, value));

/**
 * The way a hand goes to get to `to` on the frame `arrive`: slightly bowed, at a minimum-jerk pace, and past the mark and
 * back where it is long. `earliest` is the frame it is free from; a move that would have to begin before is hurried.
 */
export function pathOf(reach: Reach, bounds: Bounds, chance: () => number, earliest = -Infinity): Path {
  const { from, to, arrive, width, carrying } = reach,
    dx = to.x - from.x,
    dy = to.y - from.y,
    length = Math.hypot(dx, dy);
  const wanted = framesFor(length, width, carrying, chance()),
    start = Math.max(earliest, arrive - wanted),
    frames = arrive - start;
  if (frames < wanted / 2) throw new Error(`no time to get to ${to.x},${to.y} by frame ${arrive}`);
  const bow = (chance() < 0.5 ? -1 : 1) * (BOW.least + (BOW.most - BOW.least) * chance()),
    past = length > LONG_PX ? Math.min(OVERSHOOT.mostPx, length * OVERSHOOT.part) / length : 0,
    turnsAt = past ? OVERSHOOT.turnsAt : 1;
  return {
    start,
    end: arrive,
    at(frame) {
      const part = Math.max(0, Math.min(1, (frame - start) / frames));
      // How far along the straight way, which beyond 1 is past the mark.
      const along =
        part <= turnsAt
          ? (1 + past) * minimumJerk(part / turnsAt)
          : 1 + past * (1 - minimumJerk((part - turnsAt) / (1 - turnsAt)));
      const aside = Math.sin(Math.PI * Math.min(1, along)) * bow;
      const point = { x: from.x + dx * along - dy * aside, y: from.y + dy * along + dx * aside };
      return { x: clamp(point.x, bounds.width), y: clamp(point.y, bounds.height) };
    },
  };
}
