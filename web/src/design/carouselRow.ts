import type { Moving } from './motion.ts';
import type { CarouselEntry } from './carousel.ts';

/** How many panels there are to each side of the middle one. */
export const REACH = 5;
export const GAP_MM = 18;
export const APPEAR_SECONDS = 0.18,
  LEAVE_SECONDS = 0.12;
export const NOTHING_LEFT = 0.01;

export type Node = CarouselEntry & {
  index: number;
  /** Its place in the row. */ slot: number;
  /** How far it is from there. */ offset: Moving;
  presence: number;
};
/** A panel on its way out, where it was last seen. */
export type Ghost = CarouselEntry & { x: number; presence: number };

/** The row as it is laid out: what is listed, the panels that exist of it, and those that are leaving. */
export type Row = {
  entries: readonly CarouselEntry[];
  indices: ReadonlyMap<string, number>;
  nodes: Node[];
  ghosts: Ghost[];
  aimed: string | null;
};
export const emptyRow = (): Row => ({ entries: [], indices: new Map(), nodes: [], ghosts: [], aimed: null });

export const shownAt = (node: Node) => node.slot + node.offset.value;
export const nearest = (nodes: readonly Node[], position: number): Node | undefined =>
  nodes.reduce<Node | undefined>(
    (best, node) => (!best || Math.abs(shownAt(node) - position) < Math.abs(shownAt(best) - position) ? node : best),
    undefined,
  );

/** The longest run of rising numbers in `values`, as their positions; `keep` is part of it. */
function inOrder(values: readonly number[], keep: number): ReadonlySet<number> {
  const length: number[] = [],
    before: number[] = [];
  const allowed = (from: number, to: number) =>
    values[from]! < values[to]! &&
    (keep < 0 ||
      (!(from < keep && to > keep) &&
        (from >= keep || values[from]! < values[keep]!) &&
        (to <= keep || values[to]! > values[keep]!)));
  let end = -1;
  values.forEach((_, at) => {
    length[at] = 1;
    before[at] = -1;
    if (keep >= 0 && (at < keep ? values[at]! > values[keep]! : values[at]! < values[keep]!)) {
      length[at] = -Infinity;
      return;
    }
    for (let from = 0; from < at; from += 1)
      if (allowed(from, at) && length[from]! + 1 > length[at]!) {
        length[at] = length[from]! + 1;
        before[at] = from;
      }
    if (end < 0 || length[at]! > length[end]!) end = at;
  });
  const run = new Set<number>();
  for (let at = end; at >= 0; at = before[at]!) run.add(at);
  return run;
}

/** New panels for what is near the aim or in view, side by side; `slot` is not yet where it belongs. */
function gather(
  next: readonly CarouselEntry[],
  nextIndices: ReadonlyMap<string, number>,
  inView: readonly Node[],
  aimIndex: number,
): Node[] {
  const wanted = new Set<number>();
  if (aimIndex >= 0)
    for (let at = Math.max(0, aimIndex - REACH); at <= Math.min(next.length - 1, aimIndex + REACH); at += 1)
      wanted.add(at);
  for (const { key } of inView) {
    const index = nextIndices.get(key);
    if (index !== undefined) wanted.add(index);
  }
  const nodes: Node[] = [...wanted]
    .sort((a, b) => a - b)
    .map(index => ({ ...next[index]!, index, slot: 0, offset: { value: 0, speed: 0 }, presence: 0 }));
  nodes.forEach((node, at) => {
    const left = nodes[at - 1];
    node.slot = left ? left.slot + (left.width + node.width) / 2 + GAP_MM : 0;
  });
  return nodes;
}

/**
 * Those that stay take over where they were seen and how much of them there was. They keep their order among themselves;
 * one that would have to pass another goes and comes anew. Returns those that stay, and leaves the gone ones in `known`.
 */
function keep(nodes: readonly Node[], known: Map<string, Node>, aim: string | null): ReadonlySet<Node> {
  const stayers = [...known.values()]
    .sort((a, b) => shownAt(a) - shownAt(b))
    .flatMap(before => {
      const now = nodes.find(node => node.key === before.key);
      return now ? [{ before, now }] : [];
    });
  const kept = inOrder(
    stayers.map(({ now }) => now.index),
    stayers.findIndex(({ now }) => now.key === aim),
  );
  const staying = stayers.filter((_, at) => kept.has(at));
  for (const { before, now } of staying) {
    now.offset = { value: shownAt(before) - now.slot, speed: before.offset.speed };
    now.presence = before.presence;
    known.delete(now.key);
  }
  return new Set(staying.map(({ now }) => now));
}

/** Newcomers move along with those they come between, so that they never have to pass anyone. */
function moveAlong(nodes: readonly Node[], at: number, staying: ReadonlySet<Node>): void {
  const node = nodes[at]!;
  let left = at - 1,
    right = at + 1;
  while (left >= 0 && !staying.has(nodes[left]!)) left -= 1;
  while (right < nodes.length && !staying.has(nodes[right]!)) right += 1;
  const a = nodes[left],
    b = nodes[right];
  if (a && b) {
    const part = (node.slot - a.slot) / (b.slot - a.slot);
    node.offset = {
      value: a.offset.value + (b.offset.value - a.offset.value) * part,
      speed: a.offset.speed + (b.offset.speed - a.offset.speed) * part,
    };
  } else if (a ?? b) node.offset = { ...(a ?? b)!.offset };
}

/**
 * Puts the row together anew. Whatever is in view stays where it is seen and finds its place from there. `listed` says
 * that `next` is a new list, which brings the one aimed at right to the position.
 */
export function layRow(
  row: Row,
  next: readonly CarouselEntry[],
  aim: string | null,
  listed: boolean,
  position: number,
): Row {
  const indices = listed ? new Map(next.map(({ key }, index) => [key, index])) : row.indices;
  const aimIndex = aim === null ? -1 : (indices.get(aim) ?? -1);
  const close = nearest(row.nodes, position),
    closeAt = close ? row.nodes.indexOf(close) : -1;
  const inView = row.nodes.filter((_, at) => Math.abs(at - closeAt) <= REACH);
  const known = new Map(row.nodes.map(node => [node.key, node]));
  const nodes = gather(next, indices, inView, aimIndex);
  // Otherwise the row stays where it is.
  const anchor = listed
    ? nodes.find(node => node.key === aim)
    : (nodes.find(node => node.key === close?.key) ?? nodes.find(node => known.has(node.key)));
  if (anchor) {
    const shift = (listed ? position : (known.get(anchor.key)?.slot ?? position)) - anchor.slot;
    for (const node of nodes) node.slot += shift;
  }
  const staying = keep(nodes, known, aim);
  const ghosts = [...row.ghosts];
  for (const gone of known.values())
    if (gone.presence > NOTHING_LEFT && inView.includes(gone))
      ghosts.push({ key: gone.key, width: gone.width, x: shownAt(gone), presence: gone.presence });
  // One that comes anew waits until it has gone from where it was, so that it is never seen twice.
  const stillThere = (key: string) => ghosts.find(ghost => ghost.key === key)?.presence ?? 0;
  const fresh = row.nodes.length === 0;
  nodes.forEach((node, at) => {
    if (staying.has(node)) return;
    moveAlong(nodes, at, staying);
    const ghost = ghosts.findIndex(item => item.key === node.key && Math.abs(item.x - shownAt(node)) < node.width / 4);
    if (ghost >= 0) node.presence = ghosts.splice(ghost, 1)[0]!.presence;
    // Out of view there is nothing to fade in, and a row that opens comes out of the dark as a whole.
    else
      node.presence =
        fresh || Math.abs(node.index - aimIndex) > REACH ? 1 : (-stillThere(node.key) * LEAVE_SECONDS) / APPEAR_SECONDS;
  });
  return { entries: next, indices, nodes, ghosts, aimed: aimIndex >= 0 ? aim : null };
}
