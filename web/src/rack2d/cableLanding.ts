import { pictureFrames } from '../frames/pictureFrames.ts';
import type { Point } from './camera';
import { polyline } from './heldRope';

const LANDING_MS = 200;
const easeInOut = (t: number) => t * t * (3 - 2 * t);

/** Takes over an attribute for a while. If anyone else sets it in the meantime, theirs stays. */
function borrow(element: Element, name: string) {
  const own = element.getAttribute(name);
  let written = own;
  const set = (value: string) => {
    if (element.getAttribute(name) === written) element.setAttribute(name, (written = value));
  };
  return {
    own,
    set,
    giveBack: () => {
      if (own !== null) set(own);
    },
  };
}

const translation = (transform: string | null): Point => {
  const [x = 0, y = 0] = transform?.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number) ?? [];
  return { x, y };
};

/** The same number of evenly spaced points along a drawn line. */
function pointsAlong(line: SVGPathElement, count: number): Point[] {
  const length = line.getTotalLength();
  return Array.from({ length: count }, (_, index) => line.getPointAtLength((length * index) / (count - 1)));
}

export type Landing = {
  /** The cable as it hung in the user's hand, from its first jack to its second. */
  hung: readonly Point[];
  /** How far below the cable its shadow was drawn. */
  shadow: Point;
  lines: { all: readonly SVGPathElement[]; shadow: SVGPathElement };
  plugs: { from: Element; to: Element };
};

/** Lets a cable that was just plugged in sink from the shape it had in the hand into the one it rests in. */
export function landCable({ hung, shadow, lines, plugs }: Landing) {
  const rest = pointsAlong(lines.shadow, hung.length);
  const shapes = lines.all.map(line => borrow(line, 'd'));
  const moved = [
    { attribute: borrow(lines.shadow, 'transform'), from: shadow },
    { attribute: borrow(plugs.from, 'transform'), from: hung[0] },
    { attribute: borrow(plugs.to, 'transform'), from: hung.at(-1)! },
  ].map(({ attribute, from }) => ({ attribute, from, to: translation(attribute.own) }));
  const show = (progress: number) => {
    const between = (from: Point, to: Point) => ({
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
    });
    const path = polyline(hung.map((point, index) => between(point, rest[index])));
    for (const shape of shapes) shape.set(path);
    for (const { attribute, from, to } of moved) {
      const { x, y } = between(from, to);
      attribute.set(`translate(${x} ${y})`);
    }
  };
  show(0);
  const start = performance.now();
  pictureFrames.request(function sink(now) {
    const passed = Math.max(0, now - start) / LANDING_MS;
    if (passed < 1) {
      show(easeInOut(passed));
      pictureFrames.request(sink);
      return;
    }
    for (const shape of shapes) shape.giveBack();
    for (const { attribute } of moved) attribute.giveBack();
  });
}
