/**
 * The tags of the cables on a desk. A rack keeps the tags of its cables and a desk those of its own; to the user there is
 * one list, in which a tag of the same name is the same tag. Here that list is read, and one change of it is told apart
 * into what the rack and what the desk has to change. What a change of tags is, is in `../tags.ts`, for both alike.
 */
import type { DeskOp, DeskTag, Project } from '../../generated/contracts.ts';
import { describeChange } from '../changeSummary.ts';
import { NOTHING_PATCHED, type Patched } from '../patched.ts';
import { amongTags, bringTags, findTag, newTagId, type Tag } from '../tags.ts';

/** What of a desk says how its cables are tagged. */
export type TaggedDesk = {
  cables: readonly { id: string; tags?: readonly string[] }[];
  tags?: readonly DeskTag[];
};

/** The tags of a desk as a rack has its own: each with the cables that carry it. */
export const tagsOfDesk = ({ cables, tags = [] }: TaggedDesk): Tag[] =>
  tags.map(tag => ({
    ...tag,
    connectionIds: cables.filter(({ tags: worn }) => worn?.includes(tag.id)).map(({ id }) => id),
  }));

/** The rack with the tags of the desk's cables among its own: what every list and filter of tags reads. */
export function taggedTogether<H extends Patched>(rack: H, desk: TaggedDesk): H {
  return desk.tags?.length
    ? { ...rack, patch: { ...rack.patch, paths: amongTags(rack.patch.paths, tagsOfDesk(desk)) } }
    : rack;
}

/** One change of tags: the rack's part, or null where nothing in it changes, the desk's part, and what it is called. */
export type TagStep = { rack: ((current: Project) => Project) | null; ops: DeskOp[]; title: string };

const sameCables = (a: Tag, ids: readonly string[]) =>
  a.connectionIds.length === ids.length && a.connectionIds.every((id, index) => id === ids[index]);

/** One of the two halves of a tag after a change of the whole. What was different about it before stays different. */
function halfOf(own: Tag, was: Tag, is: Tag, connectionIds: string[]): Tag {
  const changed = (['label', 'annotation', 'color'] as const).filter(field => is[field] !== was[field]);
  return changed.length || !sameCables(own, connectionIds)
    ? { ...own, ...Object.fromEntries(changed.map(field => [field, is[field]])), connectionIds }
    : own;
}

/** A change of the one list that does not ask whether a rack or only the desk keeps it. */
export type TagEdit = <P extends Patched>(tagged: P) => P;

/**
 * Tells a change of the one list apart. The rack keeps its tags, those on its cables and new ones on no cable; the desk
 * keeps those on its cables, and one it alone has. When no rack is in view, the desk keeps them all.
 */
export function tagStep<H extends Project>(
  rack: H,
  desk: TaggedDesk,
  edit: (tagged: H) => H,
  newId?: () => string,
): TagStep;
export function tagStep(rack: Project | null, desk: TaggedDesk, edit: TagEdit, newId?: () => string): TagStep;
export function tagStep(
  rack: Project | null,
  desk: TaggedDesk,
  edit: TagEdit,
  newId: () => string = newTagId,
): TagStep {
  const kept = rack ?? NOTHING_PATCHED,
    before = taggedTogether(kept, desk),
    after = edit(before),
    known = new Map(before.patch.paths.map(tag => [tag.id, tag])),
    ofRack = new Map(kept.patch.paths.map(tag => [tag.id, tag])),
    ofDesk = tagsOfDesk(desk),
    between = new Set(desk.cables.map(({ id }) => id));
  const halves = new Map<string, Tag[]>();
  for (const tag of ofDesk) {
    const { id } = findTag(before, tag.label)!;
    halves.set(id, [...(halves.get(id) ?? []), tag]);
  }
  const inRack: Tag[] = [],
    onDesk: Tag[] = [];
  for (const tag of after.patch.paths) {
    const was = known.get(tag.id),
      own = ofRack.get(tag.id),
      theirs = halves.get(tag.id) ?? [];
    if (tag === was) {
      if (own) inRack.push(own);
      onDesk.push(...theirs);
      continue;
    }
    const there = tag.connectionIds.filter(id => between.has(id)),
      here = tag.connectionIds.filter(id => !between.has(id)),
      rackHasIt = !!rack && (!!own || here.length > 0 || !(there.length || theirs.length));
    if (rackHasIt) inRack.push(own ? halfOf(own, was!, tag, here) : { ...tag, connectionIds: here });
    if (there.length || !rackHasIt)
      onDesk.push(theirs[0] ? halfOf(theirs[0], was!, tag, there) : { ...tag, id: newId(), connectionIds: there });
  }
  const stays = new Set(onDesk.map(({ id }) => id)),
    { paths } = kept.patch;
  return {
    rack:
      inRack.length === paths.length && inRack.every((tag, index) => tag === paths[index])
        ? null
        : current => ({ ...current, patch: { ...current.patch, paths: inRack } }),
    ops: [
      ...ofDesk.filter(({ id }) => !stays.has(id)).map(({ id }): DeskOp => ({ dropTag: { tag: id } })),
      ...onDesk.filter(tag => !ofDesk.includes(tag)).map((tag): DeskOp => ({ tag: { tag } })),
    ],
    title: describeChange(before, after) ?? 'Changed the tags',
  };
}

/** What puts tags that come along with cables of the desk on them, as `bringTags` does. `desk` has the cables already. */
export const bringTagsToDesk = (
  rack: Project | null,
  desk: TaggedDesk,
  tags: readonly Tag[],
  newId = newTagId,
): DeskOp[] => tagStep(rack, desk, all => bringTags(all, tags), newId).ops;

/** The desk without these cables and the tags that no other carries, and what makes it so. */
export function withoutCables(desk: TaggedDesk, ids: ReadonlySet<string>): { desk: TaggedDesk; ops: DeskOp[] } {
  const gone = new Set(
    tagsOfDesk(desk).flatMap(({ id, connectionIds }) =>
      connectionIds.length && connectionIds.every(cable => ids.has(cable)) ? [id] : [],
    ),
  );
  return {
    desk: { cables: desk.cables.filter(({ id }) => !ids.has(id)), tags: desk.tags?.filter(({ id }) => !gone.has(id)) },
    ops: [
      ...[...ids].map((cable): DeskOp => ({ disconnect: { cable } })),
      ...[...gone].map((tag): DeskOp => ({ dropTag: { tag } })),
    ],
  };
}
