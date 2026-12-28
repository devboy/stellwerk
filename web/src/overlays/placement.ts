import { scaled } from '../design/scale.ts';

export type ScreenBox = { left: number; top: number; right: number; bottom: number };
export type ScreenPoint = { left: number; top: number };
type Size = { width: number; height: number };
const END_MM = 8,
  LEAST_END_PX = 14;
/** How far around the middle of a jack its plug and what is written beside it reach, where a millimetre takes so many pixels. */
export const endReach = (pixelsPerMm: number) => Math.max(LEAST_END_PX, END_MM * pixelsPerMm);
/** At so many points a cable is looked at for how much of it is covered. */
export const RUN_POINTS = 24;

/** Where the menu of a cable opens and what it should leave to be seen, all as it will be once nothing moves any more. */
export type CableSpot = {
  cable: string;
  /** Where the cable was taken: the menu opens near this. */
  at: ScreenBox;
  /** Those of its two ends that are in the picture: each with its plug and what is written beside the jack. */
  ends: readonly ScreenBox[];
  /** Points along it, about evenly apart. */
  run: readonly ScreenPoint[];
  /** The jacks around it. */
  jacks: readonly ScreenPoint[];
};

/**
 * One thing that floats over the picture. `box` is what it belongs to, or null while that is out of sight.
 *
 * - `module-grip` lies over the top edge of its module, `plug-grip` beside its plug.
 * - `menu` opens beside its box or, about a cable, by `placeCableMenu` within its `room`. From then on it stands there,
 *   for as long as it is about the same.
 * - `spot` stands with its middle where its box is, but stays in view and above the line at the bottom.
 * - `label` names what it stands beside, outside of it so that it hides no jacks.
 */
export type Floating = { key: string; box: ScreenBox | null; size: Size } & (
  | { as: 'module-grip' | 'plug-grip' | 'label' | 'spot' }
  | { as: 'menu'; /** What it is about. */ of: string; cable?: { spot: CableSpot; room: ScreenBox } }
);

/**
 * Distances of the design. At the bottom edge lies the line that says what can be done, and above it for a while the one
 * that says what was done.
 */
const DESIGN = { gap: 8, margin: 8, hints: 64, notice: 128, grows: 200, menu: 340, plugGap: 4, reach: 48 };
const distances = () => ({
  gap: scaled(DESIGN.gap),
  margin: scaled(DESIGN.margin),
  hints: scaled(DESIGN.hints),
  notice: scaled(DESIGN.notice),
  /** What a menu gets higher by at most: the field for tags opens in it, and the tags take a second line. */
  grows: scaled(DESIGN.grows),
  /** How wide a menu gets. */
  menu: scaled(DESIGN.menu),
  reach: scaled(DESIGN.reach),
});

/** What stays free at the bottom edge for the line that says what was done. */
export const noticeRoom = () => distances().notice;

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

const STEP_PX = 32;
/**
 * What it costs to cover something, each far more than all that follows: the end the cable was taken near, its other end,
 * all of what is between them, a name or a grip, and a jack. A pixel away from the cable costs least.
 */
const COST = { nearEnd: 100_000, farEnd: 10_000, run: 2000, taken: 300, jack: 5, pixel: 0.3 };

const holds = ({ left, top, right, bottom }: ScreenBox, point: ScreenPoint) =>
  point.left > left && point.left < right && point.top > top && point.top < bottom;
const shareIn = (box: ScreenBox, points: readonly ScreenPoint[]) =>
  points.length ? points.filter(point => holds(box, point)).length / points.length : 0;
const middleOf = ({ left, top, right, bottom }: ScreenBox): ScreenPoint => ({
  left: (left + right) / 2,
  top: (top + bottom) / 2,
});
const away = (box: ScreenBox, { left, top }: ScreenPoint) =>
  Math.hypot(Math.max(box.left - left, 0, left - box.right), Math.max(box.top - top, 0, top - box.bottom));

/**
 * Where the menu of a cable opens in the open part of the picture: where both ends of the cable stay free, then where
 * little of it is covered, then near it. Where only one end can stay free, it is the one the cable was taken near.
 */
function placeCableMenu(
  { at, ends, run, jacks }: CableSpot,
  size: Size,
  room: ScreenBox,
  taken: readonly ScreenBox[],
): ScreenPoint {
  const { grows, menu } = distances(),
    // What it grows into later must not cover an end either.
    grown = { width: Math.max(size.width, menu), height: size.height + grows },
    origin = middleOf(at),
    [near, far] = [...ends].sort((a, b) => away(a, origin) - away(b, origin));
  const cost = (place: ScreenPoint) => {
    const there = boxAt(place, grown);
    return (
      COST.nearEnd * Number(!!near && overlap(there, near) > 0) +
      COST.farEnd * Number(!!far && overlap(there, far) > 0) +
      COST.run * shareIn(there, run) +
      COST.taken * taken.filter(other => overlap(there, other) > 0).length +
      COST.jack * jacks.filter(jack => holds(there, jack)).length +
      COST.pixel * away(there, origin)
    );
  };
  /** From edge to edge in steps, one of them beginning at the cable. */
  const steps = (from: number, to: number, through: number) => {
    const start = within(through, from, to),
      before = Math.floor((start - from) / STEP_PX),
      after = Math.floor((to - start) / STEP_PX);
    return [from, ...Array.from({ length: before + after + 1 }, (_, step) => start + (step - before) * STEP_PX), to];
  };
  const first = inside({ left: -Infinity, top: -Infinity }, grown, room),
    last = inside({ left: Infinity, top: Infinity }, grown, room);
  let best = first,
    least = Infinity;
  for (const top of steps(first.top, last.top, origin.top - grown.height / 2))
    for (const left of steps(first.left, last.left, origin.left - grown.width / 2)) {
      const next = cost({ left, top });
      if (next >= least) continue;
      best = { left, top };
      least = next;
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
        at = item.cable
          ? placeCableMenu(item.cable.spot, size, item.cable.room, taken)
          : placeLabel(box, size, view, taken).at;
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
