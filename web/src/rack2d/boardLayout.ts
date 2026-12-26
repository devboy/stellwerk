import type { Bounds, Point } from './camera.ts';
import { union, type RackLayout } from './rackLayout.ts';

/** What stays free between two things of the board, and the room above each for its name. */
export const BOARD_GAP_MM = 40;
export const NAME_MM = 28;
/** How far two plates may lie on each other from left to right: their rims meet where things stand as near as allowed. */
const RIMS_MM = 12;
const SLACK_MM = 1e-6;

/** A thing as the board places it: what it draws, in its own coordinates, and where it stands on the desk. */
export type BoardPiece = {
  id: string;
  extent: Bounds;
  /** The middle of it from left to right, and its front edge, on the desk. */
  x: number;
  front: number;
};

/** Where each thing's own origin lies, and where the desk's does, both counted from the origin of the thing at hand. */
export type Board = { offsets: ReadonlyMap<string, Point>; desk: Point };

/**
 * Where each thing lies on the board: left to right as on the desk, further back higher up, and never on one another.
 * The thing at hand keeps the origin, so that with it alone every number is what it always was.
 */
export function boardOffsets(pieces: readonly BoardPiece[], atHand: string): Board {
  const placed: Bounds[] = [],
    at = new Map<string, Bounds>();
  // From the front to the back: what is behind makes way upwards.
  for (const piece of [...pieces].sort((a, b) => b.front - a.front || a.x - b.x)) {
    const { width, height } = piece.extent,
      box = { x: piece.x - width / 2, y: piece.front - height - NAME_MM, width, height: height + NAME_MM };
    let under: Bounds | undefined;
    while ((under = placed.find(other => overlaps(box, other)))) box.y = under.y - BOARD_GAP_MM - box.height;
    placed.push(box);
    at.set(piece.id, box);
  }
  const offsets = new Map(
    pieces.map(({ id, extent }) => {
      const box = at.get(id)!;
      return [id, { x: box.x - extent.x, y: box.y + NAME_MM - extent.y }];
    }),
  );
  const origin = offsets.get(atHand)!,
    from = ({ x, y }: Point) => ({ x: x - origin.x, y: y - origin.y });
  return { offsets: new Map([...offsets].map(([id, at]) => [id, from(at)])), desk: from({ x: 0, y: 0 }) };
}

// Left and right are true to the desk already, so only upwards room is made between things.
const overlaps = (a: Bounds, b: Bounds) =>
  a.x < b.x + b.width - RIMS_MM &&
  b.x < a.x + a.width - RIMS_MM &&
  a.y < b.y + b.height + BOARD_GAP_MM - SLACK_MM &&
  // Without the slack, the last bits of a box that was just moved above another could leave it on it for ever.
  b.y < a.y + a.height + BOARD_GAP_MM - SLACK_MM;

export const moved = <B extends Point>(bounds: B, by: Point): B => ({
  ...bounds,
  x: bounds.x + by.x,
  y: bounds.y + by.y,
});

/** A rack's picture, somewhere else on the board. */
export function movedLayout(layout: RackLayout, by: Point): RackLayout {
  if (!by.x && !by.y) return layout;
  const rows = layout.rows.map(row => ({ ...row, bounds: moved(row.bounds, by) }));
  return {
    ...layout,
    caseBounds: moved(layout.caseBounds, by),
    rows,
    rowById: new Map(rows.map(row => [row.row.id, row])),
    deskBounds: moved(layout.deskBounds, by),
    content: moved(layout.content, by),
    home: moved(layout.home, by),
    modules: new Map([...layout.modules].map(([id, bounds]) => [id, moved(bounds, by)])),
  };
}

export const unionOf = (all: readonly Bounds[]) => all.reduce(union);
