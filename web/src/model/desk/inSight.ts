/**
 * A desk as it is there to see. A deleted rack keeps its place on the desk and its cables, unseen, so that it is back
 * with them however it is brought back; whoever shows, counts or changes a desk sees it without.
 */
import { SPEAKERS, type Desk, type DeskOp, type Thing } from '../../generated/contracts.ts';
import { present } from './layout.ts';

/** The desk with these of its things alone, and the cables between them. */
export function deskOfThings(desk: Desk, things: readonly Thing[]): Desk {
  const here = new Set([SPEAKERS, ...things.map(({ id }) => id)]);
  return {
    ...desk,
    things: [...things],
    cables: desk.cables.filter(({ from, to }) => here.has(from.thing) && here.has(to.thing)),
  };
}

/** The desk without its deleted racks, their cables and the tags only those have. The same one if there are none. */
export function deskInSight(desk: Desk, deleted: ReadonlySet<string>, atHand: string | null = null): Desk {
  const things = present(desk.things, atHand, deleted);
  if (things.length === desk.things.length) return desk;
  const seen = deskOfThings(desk, things);
  if (!desk.tags) return seen;
  const carried = (by: Desk, tag: string) => by.cables.some(({ tags }) => tags?.includes(tag));
  return { ...seen, tags: desk.tags.filter(({ id }) => carried(seen, id) || !carried(desk, id)) };
}

/** What was made up on the desk in sight, so that the unseen cables of the kept one stay tagged as they are. */
export function sparingUnseen(ops: readonly DeskOp[], kept: Desk, seen: Desk): DeskOp[] {
  if (kept === seen) return [...ops];
  const shown = new Set(seen.cables.map(({ id }) => id)),
    unseen = kept.cables.filter(({ id }) => !shown.has(id));
  const wear = (tag: string) => unseen.flatMap(({ id, tags }) => (tags?.includes(tag) ? [id] : []));
  return ops.map(op => {
    if (op.tag) {
      const { tag } = op.tag,
        others = tag.connectionIds.filter(id => !unseen.some(cable => cable.id === id));
      return { tag: { tag: { ...tag, connectionIds: [...others, ...wear(tag.id)] } } };
    }
    const tag = op.dropTag && kept.tags?.find(({ id }) => id === op.dropTag!.tag),
      stays = tag ? wear(tag.id) : [];
    return stays.length ? { tag: { tag: { ...tag!, connectionIds: stays } } } : op;
  });
}
