/**
 * Which device's back is folded up, from where the pointer is on the screen. A back comes up when the pointer is over its
 * device or near it, and then stays up while the pointer is anywhere over or about the device and the risen back, so that
 * a hand can travel to every jack. All lengths are pixels of the screen.
 */
export type ScreenPoint = { x: number; y: number };

/** What one device takes of the screen. `body` and `full` are convex, `full` with the back as it stands folded up. */
export type BackReach = {
  thing: string;
  body: readonly ScreenPoint[];
  plate: readonly ScreenPoint[];
  full: readonly ScreenPoint[];
  /** The edge the back folds up from. */
  edge: readonly [ScreenPoint, ScreenPoint];
};

export type BackPointer = {
  at: ScreenPoint;
  /** What the pointer is on, as far as that is not the back that is up: the rack, one of its jacks, or a device. */
  over: 'rack' | 'jack' | { thing: string } | null;
  /** The things a cable or plug under the pointer ends at. */
  cableTo: readonly string[];
  /** With a cable in the hand a device's whole surroundings ask for its back; with an empty one only the back itself. */
  holds: boolean;
};

export type BackHold = {
  up: string | null;
  /** Since when the pointer has been well outside of what keeps the back up. */
  outside: number | null;
};

export const BACK_HOLD = {
  /** So near to a device its back comes up. */
  enterPx: 28,
  /** So far around the device and its back the pointer may go without it coming down. */
  keepPx: 56,
  /** Another device takes over only this far beyond the edge of the one that is up. */
  slackPx: 14,
  /** With an empty hand: so near to the edge the back folds up from. */
  edgePx: 16,
  /** So long well outside lets it down. */
  outsideMs: 400,
} as const;

export const NO_BACK: BackHold = { up: null, outside: null };

function toSegment(at: ScreenPoint, from: ScreenPoint, to: ScreenPoint): number {
  const x = to.x - from.x,
    y = to.y - from.y,
    along = Math.max(0, Math.min(1, ((at.x - from.x) * x + (at.y - from.y) * y) / (x * x + y * y || 1)));
  return Math.hypot(at.x - from.x - x * along, at.y - from.y - y * along);
}

/** How far outside of a convex outline a point is, 0 inside of it. */
export function outsideOf(outline: readonly ScreenPoint[], at: ScreenPoint): number {
  let left = false,
    right = false,
    nearest = Infinity;
  outline.forEach((from, index) => {
    const to = outline[(index + 1) % outline.length]!,
      side = (to.x - from.x) * (at.y - from.y) - (to.y - from.y) * (at.x - from.x);
    left ||= side > 0;
    right ||= side < 0;
    nearest = Math.min(nearest, toSegment(at, from, to));
  });
  return left && right ? nearest : 0;
}

/** The corners of the smallest convex outline around these points. */
export function hullOf(points: readonly ScreenPoint[]): ScreenPoint[] {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (from: readonly ScreenPoint[]) => {
    const line: ScreenPoint[] = [];
    for (const point of from) {
      while (line.length > 1) {
        const [a, b] = line.slice(-2) as [ScreenPoint, ScreenPoint];
        if ((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x) > 0) break;
        line.pop();
      }
      line.push(point);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** The device the pointer asks for while no back is up. */
function asked(reaches: readonly BackReach[], { at, over, cableTo, holds }: BackPointer): string | null {
  if (!holds)
    return (
      reaches.find(({ thing }) => cableTo.includes(thing))?.thing ??
      reaches.find(({ edge }) => toSegment(at, ...edge) <= BACK_HOLD.edgePx)?.thing ??
      null
    );
  if (typeof over === 'object' && over && reaches.some(({ thing }) => thing === over.thing)) return over.thing;
  // Beside a device, but on the rack, what is wanted is the rack.
  if (over) return null;
  const near = reaches
    .map(({ thing, body }) => ({ thing, away: outsideOf(body, at) }))
    .filter(({ away }) => away <= BACK_HOLD.enterPx)
    .sort((a, b) => a.away - b.away);
  return near[0]?.thing ?? null;
}

/** What is up after the pointer is here at this time. Ask again when `outsideMs` have passed after `outside`. */
export function holdBack(state: BackHold, reaches: readonly BackReach[], pointer: BackPointer, now: number): BackHold {
  const up = reaches.find(({ thing }) => thing === state.up),
    coming = (): BackHold => ({ up: asked(reaches, pointer), outside: null });
  if (!up) return coming();
  const { at, over, cableTo, holds } = pointer,
    // With an empty hand the device itself is for its knobs, and only the back keeps the back.
    away = outsideOf(holds ? up.full : up.plate, at),
    elsewhere = typeof over === 'object' && over ? over.thing !== up.thing : false;
  if (!holds && (cableTo.includes(up.thing) || toSegment(at, ...up.edge) <= BACK_HOLD.edgePx))
    return { up: up.thing, outside: null };
  if (elsewhere && away > BACK_HOLD.slackPx) return coming();
  if (away <= BACK_HOLD.keepPx) return { up: up.thing, outside: null };
  // On the rack, well away from the device, the hand has plainly gone there.
  if (over) return coming();
  const outside = state.outside ?? now;
  return now - outside >= BACK_HOLD.outsideMs ? coming() : { up: up.thing, outside };
}
