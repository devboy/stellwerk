import type { Bounds, Point } from './camera.ts';
import { union, type RackLayout } from './rackLayout.ts';

/** What stays free above one thing and under the next, beside it, and the room above each for its name. */
export const BOARD_GAP_MM = 14;
export const SIDE_GAP_MM = 8;
export const NAME_MM = 28;
const SLACK_MM = 1e-6;

/** A thing as the board places it: what it draws, in its own coordinates, and where it stands on the desk. */
export type BoardPiece = {
  id: string;
  extent: Bounds;
  /** The middle of it from left to right, its front edge, and how wide it is, on the desk. */
  x: number;
  front: number;
  across: number;
  /** What is written beside it on the left, which is part of the room it takes. */
  words: number;
};

/** Where each thing's own origin lies, and where the desk's does, both counted from the origin of the thing at hand, or without one from the desk's. */
export type Board = { offsets: ReadonlyMap<string, Point>; desk: Point };

/**
 * Where each thing lies on the board: left to right as on the desk, the front of each where its front is, and never on
 * one another. Only what stands behind something else makes way upwards; what stands beside it makes way aside.
 * The thing at hand keeps the origin, so that with it alone every number is what it always was.
 */
export function boardOffsets(pieces: readonly BoardPiece[], atHand: string | null): Board {
  const boxes = new Map(
    pieces.map(piece => {
      const { width, height } = piece.extent;
      const box = { x: piece.x - width / 2 - piece.words, y: piece.front - height - NAME_MM };
      return [piece, { ...box, width: width + piece.words, height: height + NAME_MM }];
    }),
  );
  const placed: BoardPiece[] = [];
  // From the front to the back.
  for (const piece of [...pieces].sort((a, b) => b.front - a.front || a.x - b.x)) {
    const box = boxes.get(piece)!;
    let under: BoardPiece | undefined;
    while ((under = placed.find(other => behind(piece, other) && level(box, boxes.get(other)!))))
      box.y = boxes.get(under)!.y - BOARD_GAP_MM - box.height;
    placed.push(piece);
  }
  const across = [...pieces].sort((a, b) => a.x - b.x);
  across.forEach((piece, index) => {
    const box = boxes.get(piece)!;
    for (const other of across.slice(0, index)) {
      const left = boxes.get(other)!;
      if (!behind(piece, other) && level(box, left)) box.x = Math.max(box.x, left.x + left.width + SIDE_GAP_MM);
    }
  });
  const offsets = new Map(
    pieces.map(piece => {
      const box = boxes.get(piece)!;
      return [piece.id, { x: box.x + piece.words - piece.extent.x, y: box.y + NAME_MM - piece.extent.y }];
    }),
  );
  const origin = atHand === null ? { x: 0, y: 0 } : offsets.get(atHand)!,
    from = ({ x, y }: Point) => ({ x: x - origin.x, y: y - origin.y });
  return { offsets: new Map([...offsets].map(([id, at]) => [id, from(at)])), desk: from({ x: 0, y: 0 }) };
}

/** Whether one of the two stands behind the other on the desk, and not beside it. */
const behind = (a: BoardPiece, b: BoardPiece) => Math.abs(a.x - b.x) < (a.across + b.across) / 2 - SLACK_MM;

// Without the slack, the last bits of a box that was just moved above another could leave it on it for ever.
const level = (a: Bounds, b: Bounds) =>
  a.y < b.y + b.height + BOARD_GAP_MM - SLACK_MM && b.y < a.y + a.height + BOARD_GAP_MM - SLACK_MM;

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
