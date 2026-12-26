import type { CarouselItem } from './carousel.ts';
import { GAP_MM, REACH, shownAt, type Row } from './carouselRow.ts';

/** The row opens from the middle outwards: the outermost starts this much of the opening later than the middle one. */
const OPEN_SPREAD = 1.5;

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Where the panels are seen: never closer to each other than what is there of them needs. */
function places({ nodes, aimed }: Row, position: number): number[] {
  const at = nodes.map(node => shownAt(node) - position);
  const from = Math.max(
    0,
    nodes.findIndex(({ key }) => key === aimed),
  );
  const there = (index: number) => Math.max(0, nodes[index]!.presence);
  const room = (a: number, b: number) =>
    (nodes[a]!.width * there(a) + nodes[b]!.width * there(b)) / 2 + GAP_MM * Math.min(there(a), there(b));
  for (let index = from + 1; index < nodes.length; index += 1)
    at[index] = Math.max(at[index]!, at[index - 1]! + room(index - 1, index));
  for (let index = from - 1; index >= 0; index -= 1)
    at[index] = Math.min(at[index]!, at[index + 1]! - room(index, index + 1));
  return at;
}

/** How many panels along the row a place is, counted from the first. */
function rank({ nodes }: Row, at: readonly number[], x: number): number {
  const last = at.length - 1;
  if (last < 0) return 0;
  if (x <= at[0]!) return (x - at[0]!) / (nodes[0]!.width + GAP_MM);
  if (x >= at[last]!) return last + (x - at[last]!) / (nodes[last]!.width + GAP_MM);
  let index = 0;
  while (at[index + 1]! < x) index += 1;
  return index + (x - at[index]!) / Math.max(1e-6, at[index + 1]! - at[index]!);
}

/** Everything there is to see of a row that has come this far out of the dark, with this much let through by the curtain. */
export function seenItems(row: Row, position: number, opened: number, curtain: number): CarouselItem[] {
  const at = places(row, position),
    middle = rank(row, at, 0);
  const seen = (slots: number) =>
    curtain * clamp(opened * (1 + OPEN_SPREAD) - (OPEN_SPREAD * Math.min(REACH, Math.abs(slots))) / REACH);
  const live = row.nodes.map((node, index): CarouselItem => {
    const slots = index - middle;
    return {
      key: node.key,
      width: node.width,
      at: at[index]!,
      slots,
      presence: Math.max(0, node.presence) * seen(slots),
      leaving: false,
    };
  });
  const leaving = row.ghosts.map((ghost): CarouselItem => {
    const x = ghost.x - position,
      slots = row.nodes.length ? rank(row, at, x) - middle : x / (ghost.width + GAP_MM);
    return { key: ghost.key, width: ghost.width, at: x, slots, presence: ghost.presence * seen(slots), leaving: true };
  });
  return [...live, ...leaving].filter(item => Math.abs(item.slots) <= REACH + 0.5);
}
