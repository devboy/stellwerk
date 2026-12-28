import { scaled } from '../design/scale.ts';

export type ScreenBox = { left: number; top: number; right: number; bottom: number };
export type ScreenPoint = { left: number; top: number };
type Size = { width: number; height: number };
/** Jacks that the cable menu should leave free: its own cable's above all, then as many others as it can. */
export type JacksToKeepClear = { own: readonly ScreenPoint[]; others: readonly ScreenPoint[] };

/**
 * One thing that floats over the picture. `box` is what it belongs to, or null while that is out of sight.
 *
 * - `module-grip` lies over the top edge of its module, `plug-grip` beside its plug.
 * - `menu` opens near its cable and covers no jack it can leave free, or beside its thing. From then on it stands there, for
 *   as long as it is about the same.
 * - `spot` stands with its middle where its box is, but stays in view and above the line at the bottom.
 * - `label` names what it stands beside, outside of it so that it hides no jacks.
 */
export type Floating = { key: string; box: ScreenBox | null; size: Size } & (
  | { as: 'module-grip' | 'plug-grip' | 'label' | 'spot' }
  | { as: 'menu'; /** What it is about. */ of: string; beside: 'cable' | 'thing'; jacks?: JacksToKeepClear }
);

/**
 * Distances of the design. At the bottom edge lies the line that says what can be done, and above it for a while the one
 * that says what was done.
 */
const DESIGN = { gap: 8, margin: 8, hints: 64, notice: 128, grows: 165, plugGap: 4, reach: 48 };
const distances = () => ({
  gap: scaled(DESIGN.gap),
  margin: scaled(DESIGN.margin),
  hints: scaled(DESIGN.hints),
  notice: scaled(DESIGN.notice),
  /** What a menu gets higher by when a field opens in it. */
  grows: scaled(DESIGN.grows),
  reach: scaled(DESIGN.reach),
});

const within = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const boxAt = ({ left, top }: ScreenPoint, { width, height }: Size): ScreenBox => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
/** How much of two boxes lies on each other. */
const overlap = (a: ScreenBox, b: ScreenBox) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const crowded = (at: ScreenBox, taken: readonly ScreenBox[]) =>
  taken.reduce((sum, other) => sum + overlap(at, other), 0);

/** Keeps a thing of this size inside the view. */
function inside(at: ScreenPoint, size: Size, view: ScreenBox, bottom = scaled(DESIGN.margin)): ScreenPoint {
  const { margin } = distances();
  return {
    left: within(at.left, view.left + margin, view.right - size.width - margin),
    top: within(at.top, view.top + margin, view.bottom - size.height - bottom),
  };
}

/** Where a grip goes: over the middle of the top edge, mostly inside, so that it always lies on what it takes. */
const moduleGripAt = (box: ScreenBox, { width, height }: Size): ScreenPoint => ({
  left: (box.left + box.right - width) / 2,
  top: box.top - height * 0.3,
});

/** Beside a plug, never under the pointer that has just clicked it. */
function plugGripPlaces(box: ScreenBox, { width, height }: Size): ScreenPoint[] {
  const gap = scaled(DESIGN.plugGap),
    right = box.right + gap,
    left = box.left - gap - width,
    above = box.top - height - gap / 2,
    below = box.bottom + gap / 2;
  return [
    { left: right, top: above },
    { left, top: above },
    { left: right, top: below },
    { left, top: below },
  ];
}

export type Side = 'above' | 'below' | 'right' | 'left';
const SIDES: readonly Side[] = ['above', 'below', 'right', 'left'];

/**
 * A label on one side of its box, pushed further out past whatever is there already. Null where it can't stand on that
 * side: outside the view, or so far out that it would no longer be seen to belong to the box.
 */
function besideOn(
  side: Side,
  box: ScreenBox,
  size: Size,
  view: ScreenBox,
  taken: readonly ScreenBox[],
): ScreenPoint | null {
  const { gap, margin, hints, reach } = distances();
  const across = within(box.left, view.left + margin, view.right - size.width - margin),
    down = within(box.top, view.top + margin, view.bottom - size.height - hints);
  let at: ScreenPoint =
    side === 'above'
      ? { left: across, top: box.top - gap - size.height }
      : side === 'below'
        ? { left: across, top: box.bottom + gap }
        : side === 'right'
          ? { left: box.right + gap, top: down }
          : { left: box.left - gap - size.width, top: down };
  const start = at;
  // Every round gets past one more of those in the way, and there are only a few.
  for (let round = 0; round <= taken.length; round++) {
    const there = boxAt(at, size),
      other = taken.find(item => overlap(there, item) > 0);
    if (!other) {
      const fits =
        there.left >= view.left + margin &&
        there.right <= view.right - margin &&
        there.top >= view.top + margin &&
        there.bottom <= view.bottom - hints;
      return fits && Math.abs(at.left - start.left) + Math.abs(at.top - start.top) <= reach ? at : null;
    }
    at =
      side === 'above'
        ? { left: at.left, top: other.top - gap / 2 - size.height }
        : side === 'below'
          ? { left: at.left, top: other.bottom + gap / 2 }
          : side === 'right'
            ? { left: other.right + gap / 2, top: at.top }
            : { left: other.left - gap / 2 - size.width, top: at.top };
  }
  return null;
}

/** The side asked for first, then above, below and beside; where none is free, the one that hides the least. */
export function placeLabel(
  box: ScreenBox,
  size: Size,
  view: ScreenBox,
  taken: readonly ScreenBox[] = [],
  kept?: Side,
): { at: ScreenPoint; side: Side } {
  for (const side of kept ? [kept, ...SIDES] : SIDES) {
    const at = besideOn(side, box, size, view, taken);
    if (at) return { at, side };
  }
  const { gap, hints } = distances();
  const places: Record<Side, ScreenPoint> = {
    above: { left: box.left, top: box.top - gap - size.height },
    below: { left: box.left, top: box.bottom + gap },
    right: { left: box.right + gap, top: box.top },
    left: { left: box.left - gap - size.width, top: box.top },
  };
  return SIDES.map(side => ({ side, at: inside(places[side], size, view, hints) })).reduce((best, next) =>
    crowded(boxAt(next.at, size), taken) < crowded(boxAt(best.at, size), taken) ? next : best,
  );
}

/** About the size of a jack, so that one at the edge isn't half covered. */
const JACK_PX = 10;
const STEP_PX = 32,
  STEPS_AWAY = 6;
/** What a place costs: covering a grip or one of the cable's own jacks, covering another jack, and every pixel away from the cable. */
const COST = { own: 1000, other: 10, pixel: 0.12 };

/**
 * Where the menu of a cable opens: near its cable, but where it covers no grip, no jack of that cable and as few others as
 * possible, and where what is said about a change made in it will not lie over it.
 */
function placeMenu(
  box: ScreenBox,
  size: Size,
  view: ScreenBox,
  { own, others }: JacksToKeepClear,
  taken: readonly ScreenBox[],
): ScreenPoint {
  const { notice, grows } = distances(),
    // It opens where it need not go up later.
    below = notice + grows,
    origin = { left: (box.left + box.right) / 2, top: (box.top + box.bottom) / 2 };
  const covered = (points: readonly ScreenPoint[], { left, top }: ScreenPoint) =>
    points.reduce(
      (count, point) =>
        count +
        Number(
          point.left > left - JACK_PX &&
            point.left < left + size.width + JACK_PX &&
            point.top > top - JACK_PX &&
            point.top < top + size.height + JACK_PX,
        ),
      0,
    );
  const cost = (at: ScreenPoint) => {
    const there = boxAt(at, size);
    return (
      COST.own * (covered(own, at) + taken.filter(other => overlap(there, other) > 0).length) +
      COST.other * covered(others, at) +
      COST.pixel *
        Math.hypot(
          Math.max(at.left - origin.left, 0, origin.left - there.right),
          Math.max(at.top - origin.top, 0, origin.top - there.bottom),
        )
    );
  };
  let best = inside(placeLabel(box, size, view, taken).at, size, view, below),
    least = cost(best);
  const consider = (at: ScreenPoint) => {
    const next = cost(at);
    if (next < least) {
      best = at;
      least = next;
    }
  };
  for (let down = -STEPS_AWAY; down <= STEPS_AWAY; down++)
    for (let right = -STEPS_AWAY; right <= STEPS_AWAY; right++) {
      consider(
        inside(
          {
            left: origin.left - size.width / 2 + right * STEP_PX * 2,
            top: origin.top - size.height / 2 + down * STEP_PX,
          },
          size,
          view,
          below,
        ),
      );
    }
  return best;
}

/**
 * Places everything that floats over one picture so that nothing lies on anything else. The first in the list has the
 * first choice, after a menu that stands already. It remembers where each stood, so that nothing jumps while the pointer
 * or the camera moves.
 */
export function createArrangement() {
  const sides = new Map<string, Side>(),
    standing = new Map<string, { of: string; at: ScreenPoint }>();
  return function arrange(
    floating: readonly Floating[],
    view: ScreenBox,
    obstacles: readonly ScreenBox[] = [],
  ): Map<string, ScreenPoint | null> {
    const taken = [...obstacles],
      places = new Map<string, ScreenPoint | null>();
    const put = (key: string, at: ScreenPoint, size: Size) => {
      places.set(key, at);
      taken.push(boxAt(at, size));
    };
    const menus = floating.filter(item => item.as === 'menu');
    // One that closed, or is about something else now, opens anew.
    for (const [key, { of }] of standing)
      if (!menus.some(menu => menu.key === key && menu.of === of)) standing.delete(key);
    for (const { key, of, size } of menus) {
      const stood = standing.get(key);
      if (!stood) continue;
      // It only makes way for the edge of the picture, when it has grown past that, and then stays there.
      const at = inside(stood.at, size, view, distances().notice);
      standing.set(key, { of, at });
      put(key, at, size);
    }
    for (const item of floating) {
      const { key, box, size } = item;
      if (places.has(key)) continue;
      if (!box) {
        places.set(key, null);
        continue;
      }
      let at: ScreenPoint;
      if (item.as === 'spot') {
        const middle = { left: (box.left + box.right - size.width) / 2, top: (box.top + box.bottom - size.height) / 2 };
        at = inside(middle, size, view, distances().hints);
      } else if (item.as === 'module-grip') at = inside(moduleGripAt(box, size), size, view);
      else if (item.as === 'plug-grip') {
        const options = plugGripPlaces(box, size).map(option => inside(option, size, view));
        at = options.find(option => !crowded(boxAt(option, size), taken)) ?? options[0]!;
      } else if (item.as === 'menu') {
        at =
          item.beside === 'thing'
            ? placeLabel(box, size, view, taken).at
            : placeMenu(box, size, view, item.jacks ?? { own: [], others: [] }, taken);
        standing.set(key, { of: item.of, at });
      } else {
        const placed = placeLabel(box, size, view, taken, sides.get(key));
        at = placed.at;
        // What has no size yet has not chosen anything.
        if (size.width) sides.set(key, placed.side);
      }
      put(key, at, size);
    }
    return places;
  };
}
