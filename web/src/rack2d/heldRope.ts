import { pictureFrames } from '../frames/pictureFrames.ts';
import { createRope, type Rope, type RopeEnd } from '../hardware/rope';
import type { Point } from './camera';

/** The rope counts upwards and has no preferred direction here: seen from the front, a jacket leaves its plug towards the viewer. */
const ropeEnd = ({ x, y }: Point): RopeEnd => ({ at: { x, y: -y, z: 0 }, direction: { x: 0, y: 0, z: 0 } });
/** The rope as it lies on the rack. */
export const ropePoints = ({ points }: Rope): Point[] => points.map(({ x, y }) => ({ x, y: -y }));
export const polyline = (points: readonly Point[]) =>
  points.map(({ x, y }, index) => `${index ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');

const place = (element: Element, { x, y }: Point) => element.setAttribute('transform', `translate(${x} ${y})`);

/** The drawn parts of a cable that a rope moves. */
export type RopeDrawing = { lines: Iterable<Element>; loosePlug: Element };

function draw(rope: Rope, { lines, loosePlug }: RopeDrawing) {
  const points = ropePoints(rope),
    path = polyline(points);
  for (const line of lines) line.setAttribute('d', path);
  place(loosePlug, points.at(-1)!);
}

const NUDGE = { ms: 280, mm: 4, swings: 2 };

export type HeldRope = {
  rope: Rope;
  /** The pointer or the picture has moved, so the cable has to follow. */
  wake(): void;
  /** Shakes the loose plug: there was no jack where the user clicked. */
  nudge(): void;
  stop(): void;
};

/** Lets a cable hang between its jack and `looseEnd`. It asks for frames only while something about it moves. */
export function holdRope({
  from,
  hanging,
  looseEnd,
  drawing,
  swings,
}: {
  /** Null while the other end hangs freely; then `hanging` is its plug. */ from: Point | null;
  hanging: Element | null;
  looseEnd(): Point;
  drawing: RopeDrawing;
  swings: boolean;
}): HeldRope {
  const rope = createRope({ start: from && ropeEnd(from), end: ropeEnd(looseEnd()), swings });
  let frame = 0,
    before = 0,
    nudged: number | null = null;
  const shake = (now: number) => {
    if (nudged === null) return 0;
    const passed = (now - nudged) / NUDGE.ms;
    if (passed >= 1) {
      nudged = null;
      return 0;
    }
    return Math.sin(Math.max(0, passed) * NUDGE.swings * 2 * Math.PI) * NUDGE.mm;
  };
  const show = () => {
    draw(rope, drawing);
    if (hanging) place(hanging, ropePoints(rope)[0]!);
  };
  const move = (now: number) => {
    const { x, y } = looseEnd();
    rope.holdEnd(ropeEnd({ x: x + shake(now), y }));
    const moving = rope.step(Math.max(0, now - before) / 1000);
    show();
    before = now;
    frame = moving || nudged !== null ? pictureFrames.request(move) : 0;
  };
  const wake = () => {
    if (frame) return;
    before = performance.now();
    frame = pictureFrames.request(move);
  };
  show();
  wake();
  return {
    rope,
    wake,
    nudge() {
      if (swings) {
        nudged = performance.now();
        wake();
      }
    },
    stop() {
      pictureFrames.cancel(frame);
      frame = 0;
    },
  };
}

const FALL_MS = 650;

/** Lets a copy of a cable fall and fade. The cable itself is already gone. */
export function dropRope(rope: Rope, cable: SVGGElement, floor: SVGGElement) {
  const falling = cable.cloneNode(true) as SVGGElement,
    [, startPlug, loosePlug] = falling.children;
  const drawing = { lines: falling.querySelectorAll('.rack2d-rope path'), loosePlug };
  falling.setAttribute('class', 'rack2d-falling-cable');
  floor.append(falling);
  rope.letGo();
  const start = performance.now();
  let before = start;
  pictureFrames.request(function fall(now) {
    const passed = Math.max(0, now - start) / FALL_MS;
    if (passed >= 1) {
      falling.remove();
      return;
    }
    rope.step(Math.max(0, now - before) / 1000);
    before = now;
    draw(rope, drawing);
    place(startPlug, { x: rope.points[0].x, y: -rope.points[0].y });
    falling.style.opacity = String(1 - passed ** 2);
    pictureFrames.request(fall);
  });
}
