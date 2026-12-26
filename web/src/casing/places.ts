/** A point in client pixels. */
export type ScreenPoint = { x: number; y: number };

/** An upright row as a view shows it: its corners clockwise from the top left, and its width. */
export type RowOnScreen = {
  id: string;
  hp: number;
  corners: readonly [ScreenPoint, ScreenPoint, ScreenPoint, ScreenPoint];
};

/** How a view tells where the case is, every time it has moved. */
export type RowReport = (rows: readonly RowOnScreen[]) => void;

export type CaseFollower = { report: RowReport; follow(listener: RowReport): () => void };

/** Hands what a view reports to the handles, without a render. The last report is kept for whoever comes later. */
export function createCaseFollower(): CaseFollower {
  let listener: RowReport | null = null,
    last: readonly RowOnScreen[] = [];
  return {
    report(rows) {
      last = rows;
      listener?.(rows);
    },
    follow(next) {
      listener = next;
      next(last);
      return () => {
        if (listener === next) listener = null;
      };
    },
  };
}

const between = (a: ScreenPoint, b: ScreenPoint, part = 0.5): ScreenPoint => ({
  x: a.x + (b.x - a.x) * part,
  y: a.y + (b.y - a.y) * part,
});

/** The ends of a row, halfway up, and half its height on screen. */
export function rowEnds({ corners: [topLeft, topRight, bottomRight, bottomLeft] }: RowOnScreen) {
  const left = between(topLeft, bottomLeft),
    right = between(topRight, bottomRight);
  return { left, right, half: Math.hypot(bottomLeft.x - topLeft.x, bottomLeft.y - topLeft.y) / 2 };
}

type Line = readonly [left: ScreenPoint, right: ScreenPoint];

/** The lines a row can go in at: on top, between two rows, below. */
function gapLines(rows: readonly RowOnScreen[]): Line[] {
  return Array.from({ length: rows.length + 1 }, (_, at): Line => {
    const above = rows[at - 1]?.corners,
      below = rows[at]?.corners;
    if (!above) return [below![0], below![1]];
    if (!below) return [above[3], above[2]];
    return [between(above[3], below[0]), between(above[2], below[1])];
  });
}

/** Where the handles of the width and of the rows belong, and where one more HP leads on screen. */
export function handlePlaces(rows: readonly RowOnScreen[]) {
  const top = rows[0];
  if (!top) return null;
  const ends = rows.map(rowEnds),
    first = ends[0]!,
    last = ends.at(-1)!;
  return {
    side: between(first.right, last.right),
    gaps: gapLines(rows),
    perHp: { x: (first.right.x - first.left.x) / top.hp, y: (first.right.y - first.left.y) / top.hp },
    ends,
  };
}

/** How far from a row the pointer may be and still be on it, or beside it where its button stands. */
export function onRow(
  pointer: ScreenPoint,
  { left, right, half }: ReturnType<typeof rowEnds>,
  beside: number,
): boolean {
  const dx = right.x - left.x,
    dy = right.y - left.y,
    length = Math.hypot(dx, dy) || 1;
  const along = ((pointer.x - left.x) * dx + (pointer.y - left.y) * dy) / length,
    across = Math.abs((pointer.x - left.x) * dy - (pointer.y - left.y) * dx) / length;
  return across <= half && along >= -beside && along <= length;
}
