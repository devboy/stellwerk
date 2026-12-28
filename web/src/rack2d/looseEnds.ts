/** Where the two ends of a desk cable that lost a jack are on the board. */
import type { Connection } from '../generated/contracts';
import type { DeskCableView } from '../views/desk';
import type { JoinedDesk } from './board';
import type { Bounds, Point } from './camera';
import { jackFinder } from './plugs';

/** How far a loose plug lies from the thing its jack was on, and from the next one that lies there. */
const BESIDE_MM = 24;

export type CableEnds = readonly [{ at: Point; loose: boolean }, { at: Point; loose: boolean }];

/**
 * The end that is still in stays in its jack; the other lies beside the thing, low at its right, where nothing of the
 * bars at the edges covers it. Null while there is nothing to hang it on.
 */
export function cableEnds(
  cable: DeskCableView,
  { project, modules, endpoint }: JoinedDesk,
  things: ReadonlyMap<string, Bounds>,
  nth: number,
): CableEnds | null {
  const find = jackFinder(project, modules);
  const [from, to] = (['from', 'to'] as const).map((side, index) => {
    const jack = cable.loose[side] ? null : find(endpoint(cable[side]));
    if (jack) return { at: jack.at, loose: false };
    const bounds = things.get(cable[side].thing);
    return bounds
      ? {
          at: { x: bounds.x + bounds.width + BESIDE_MM * (1 + index), y: bounds.y + bounds.height - BESIDE_MM * nth },
          loose: true,
        }
      : null;
  });
  return from && to ? [from, to] : null;
}

export const isLoose = ({ loose: { from, to } }: DeskCableView) => from || to;

/** The cables between things that are in a jack at both ends, as cables of the joined desk. */
export const wiredCables = (cables: readonly DeskCableView[], { endpoint }: JoinedDesk): Connection[] =>
  cables
    .filter(cable => !isLoose(cable))
    .map(({ id, from, to, color, annotation }) => ({
      id,
      from: endpoint(from),
      to: endpoint(to),
      color,
      annotation,
    }));
