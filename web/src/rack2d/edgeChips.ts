/**
 * Where else the cable in hand can go: what is out of the view is named at the edge it lies beyond, so that nothing has
 * to move on its own to be found.
 */
import type { Endpoint } from '../generated/contracts.ts';
import type { JackRing } from '../model/jackRing.ts';
import { unscoped } from '../model/desk/ends.ts';
import { getSceneModules } from '../model/projectIndex.ts';
import type { BoardThing, JoinedDesk } from './board.ts';
import { toScreen, type Bounds, type Camera, type Point, type Stage } from './camera.ts';
import { jackFinder } from './plugs.ts';

/** A thing beside the rack at hand with the jacks that would take the cable well, where they are on the board. */
export type Reachable = { id: string; name: string; bounds: Bounds; jacks: readonly Point[] };

/** Towards which side or corner of the view: -1, 0 or 1 each way. */
export type Edge = { x: -1 | 0 | 1; y: -1 | 0 | 1 };

export type EdgeChip = Pick<Reachable, 'id' | 'name' | 'bounds'> & { edge: Edge };

export function reachableThings(
  others: readonly BoardThing[],
  joined: JoinedDesk,
  ringOf: (end: Endpoint) => JackRing | null,
): Reachable[] {
  const find = jackFinder(joined.project, joined.modules),
    jacks = new Map<string, Point[]>();
  for (const { instance, definition } of getSceneModules(joined.project)) {
    const { thing } = unscoped(instance.id);
    if (!thing) continue;
    for (const { id } of definition.ports) {
      const jack = { instanceId: instance.id, portId: id },
        ring = ringOf(jack),
        place = ring?.strength === 'strong' && !ring.stacked && find(jack);
      if (!place) continue;
      const own = jacks.get(thing);
      if (own) own.push(place.at);
      else jacks.set(thing, [place.at]);
    }
  }
  return others.flatMap(({ thing: { id, name }, bounds }) => {
    const own = jacks.get(id);
    return own ? [{ id, name, bounds, jacks: own }] : [];
  });
}

const sideOf = (at: number, from: number, to: number) => (at < from ? -1 : at > to ? 1 : 0);

/** A chip for every thing with a jack for this cable that the view does not show. */
export function edgeChips(things: readonly Reachable[], camera: Camera, { view, covered }: Stage): EdgeChip[] {
  const left = covered?.left ?? 0,
    top = covered?.top ?? 0,
    right = view.width - (covered?.right ?? 0),
    bottom = view.height - (covered?.bottom ?? 0);
  const towards = (point: Point): Edge => {
    const { x, y } = toScreen(camera, point);
    return { x: sideOf(x, left, right), y: sideOf(y, top, bottom) };
  };
  return things.flatMap(({ id, name, bounds, jacks }) => {
    const hidden = jacks.map(towards).find(({ x, y }) => x || y);
    if (!hidden) return [];
    // The thing as a whole says where it is; while its middle is in view, the jack that is not does.
    const whole = towards({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
    return [{ id, name, bounds, edge: whole.x || whole.y ? whole : hidden }];
  });
}

/** More than this at one edge are counted instead of named. */
const NAMED = 2;

export type EdgeStack = { edge: Edge; named: EdgeChip[]; more: EdgeChip[] };

export function stacksOf(chips: readonly EdgeChip[]): EdgeStack[] {
  const places = new Map<string, EdgeChip[]>();
  for (const chip of chips) {
    const at = `${chip.edge.x} ${chip.edge.y}`,
      place = places.get(at);
    if (place) place.push(chip);
    else places.set(at, [chip]);
  }
  return [...places.values()].map(all => ({ edge: all[0]!.edge, named: all.slice(0, NAMED), more: all.slice(NAMED) }));
}

/** A stretch of a strip along an edge that something stands on. */
export type Taken = { left: number; right: number };

/**
 * Where in a strip `span` wide something `width` wide starts, as close to `wanted` as what stands there leaves room, or
 * null if it fits nowhere.
 */
export function freeStart(wanted: number, width: number, span: number, taken: readonly Taken[]): number | null {
  let from = 0,
    best: number | null = null;
  for (const { left, right } of [...taken, { left: span, right: span }].sort((a, b) => a.left - b.left)) {
    if (left - from >= width) {
      const start = Math.min(left - width, Math.max(from, wanted));
      if (best === null || Math.abs(start - wanted) < Math.abs(best - wanted)) best = start;
    }
    from = Math.max(from, right);
  }
  return best;
}

const ARROWS = [
  ['↖', '↑', '↗'],
  ['←', '', '→'],
  ['↙', '↓', '↘'],
];

export const arrowOf = ({ x, y }: Edge) => ARROWS[y + 1]![x + 1]!;
