import type { Path } from '../generated/contracts.ts';
import { changeSome } from './commands.ts';
import { PALETTE } from './cableColor.ts';
import type { Patched } from './patched.ts';

/**
 * A word on any number of cables, with a colour and a note of its own. A rack stores it as one of its patch's paths; how
 * the desk stores those of its cables, and how the two are read and changed as one, is in `desk/cableTags.ts`.
 */
export type Tag = Path;
/** A tag that at least one of some cables carries; `all` says whether every one of them does. */
export type CarriedTag = { tag: Tag; all: boolean };

export const NAME_LENGTH = 100;

const fold = (name: string) => name.trim().toLocaleLowerCase();
const withTags = <P extends Patched>(project: P, paths: Tag[]): P =>
  paths === project.patch.paths ? project : { ...project, patch: { ...project.patch, paths } };

export const newTagId = () => `path-${crypto.randomUUID()}`;

/** Whether these two are one tag. Upper and lower case make no difference. */
export const sameName = (a: string, b: string) => fold(a) === fold(b);
export const findTag = ({ patch: { paths } }: Patched, name: string, besides?: string): Tag | undefined =>
  paths.find(({ id, label }) => id !== besides && sameName(label, name));

/**
 * These tags with others from elsewhere among them. One that is called like one of these is that one: it gives its cables
 * and leaves the colour and the note as they are.
 */
export function amongTags(tags: readonly Tag[], others: readonly Tag[]): Tag[] {
  return others.reduce(
    (all, other) => {
      const at = all.findIndex(({ label }) => sameName(label, other.label));
      if (at >= 0)
        return other.connectionIds.length
          ? all.with(at, { ...all[at]!, connectionIds: [...all[at]!.connectionIds, ...other.connectionIds] })
          : all;
      let { id } = other;
      while (all.some(tag => tag.id === id)) id += '.2';
      return [...all, { ...other, id }];
    },
    [...tags],
  );
}

/** These tags as one cable brings them along to wherever it is plugged in. */
export const onCable = (tags: readonly Omit<Tag, 'connectionIds'>[], cableId: string): Tag[] =>
  tags.map(tag => ({ ...tag, connectionIds: [cableId] }));

/**
 * Tags that come along with cables, on those their `connectionIds` name. One that is not known here is made. Every way a
 * cable is copied or moved goes through this; for a cable of the desk within `tagStep`, which says where the tag is kept.
 */
export const bringTags = <P extends Patched>(project: P, tags: readonly Tag[]): P =>
  tags.length ? withTags(project, amongTags(project.patch.paths, tags)) : project;

/** The colour of the palette that the fewest tags have, the first of them if several do. */
export function newTagColor({ patch: { paths } }: Patched): string {
  const uses = (color: string) => paths.filter(tag => tag.color === color).length;
  return PALETTE.reduce((rarest, color) => (uses(color) < uses(rarest) ? color : rarest));
}

/** The words of a text in which commas divide them. */
export const namesIn = (text: string): string[] =>
  text
    .split(',')
    .map(name => name.trim())
    .filter(Boolean);

export const tagsOfCable = ({ patch: { paths } }: Patched, cableId: string): Tag[] =>
  paths.filter(({ connectionIds }) => connectionIds.includes(cableId));

export const namesOnCable = (project: Patched, cableId: string): string[] =>
  tagsOfCable(project, cableId).map(({ label }) => label);

export function tagsOnCables({ patch: { paths } }: Patched, cableIds: readonly string[]): CarriedTag[] {
  return paths.flatMap(tag => {
    const count = cableIds.filter(id => tag.connectionIds.includes(id)).length;
    return count ? [{ tag, all: count === cableIds.length }] : [];
  });
}

export const addTag = <P extends Patched>(project: P, tag: Tag): P => withTags(project, [...project.patch.paths, tag]);

export function changeTag<P extends Patched>(project: P, id: string, change: Partial<Omit<Tag, 'id'>>): P {
  return withTags(
    project,
    changeSome(project.patch.paths, [id], tag => {
      const next = { ...tag, ...change };
      return (Object.keys(change) as (keyof typeof change)[]).every(key => next[key] === tag[key]) ? tag : next;
    }),
  );
}

/** Deletes a tag. Its cables stay as they are. */
export const removeTag = <P extends Patched>(project: P, id: string): P =>
  project.patch.paths.some(tag => tag.id === id)
    ? withTags(
        project,
        project.patch.paths.filter(tag => tag.id !== id),
      )
    : project;

/** Puts a tag on these cables, or takes it off them. */
export function assignTag<P extends Patched>(
  project: P,
  tagId: string,
  cableIds: readonly string[],
  carried: boolean,
): P {
  const known = project.patch.paths.find(({ id }) => id === tagId)?.connectionIds;
  if (!known || cableIds.every(id => known.includes(id) === carried)) return project;
  return changeTag(project, tagId, {
    connectionIds: carried
      ? [...known, ...cableIds.filter(id => !known.includes(id))]
      : known.filter(id => !cableIds.includes(id)),
  });
}

/** Puts the tags of these names on the cables, making those there are none of yet. A new one gets a colour that is its own. */
export function tagCables<P extends Patched>(
  project: P,
  cableIds: readonly string[],
  names: readonly string[],
  newId = newTagId,
): P {
  return names.reduce((next, name) => {
    const known = findTag(next, name);
    if (known) return assignTag(next, known.id, cableIds, true);
    return name.trim()
      ? addTag(next, {
          id: newId(),
          label: name.trim(),
          annotation: '',
          color: newTagColor(next),
          connectionIds: [...cableIds],
        })
      : next;
  }, project);
}

/** The second tag gets the cables of the first, which goes. It keeps its name and colour, and the other note if it has none. */
export function joinTags<P extends Patched>(project: P, fromId: string, intoId: string): P {
  const from = project.patch.paths.find(({ id }) => id === fromId),
    into = project.patch.paths.find(({ id }) => id === intoId);
  if (!from || !into || from === into) return project;
  const joined = assignTag(project, intoId, from.connectionIds, true);
  return removeTag(into.annotation ? joined : changeTag(joined, intoId, { annotation: from.annotation }), fromId);
}

/**
 * The tags to offer for these cables first: those of the cable tagged last that isn't one of them, without the ones all
 * of them have. `tagged` lists cables, the last tagged one first.
 */
export function offeredTags(project: Patched, tagged: readonly string[], cableIds: readonly string[]): Tag[] {
  const last = tagged.find(id => !cableIds.includes(id) && tagsOfCable(project, id).length);
  return last
    ? tagsOfCable(project, last).filter(({ connectionIds }) => !cableIds.every(id => connectionIds.includes(id)))
    : [];
}

/** The cables that carry every one of these tags, or null if none is asked for. */
export function cablesWithAll({ patch: { paths } }: Patched, tagIds: readonly string[]): ReadonlySet<string> | null {
  const asked = paths.filter(({ id }) => tagIds.includes(id));
  return asked.length
    ? new Set(
        asked[0]!.connectionIds.filter(cable => asked.every(({ connectionIds }) => connectionIds.includes(cable))),
      )
    : null;
}

/** Whether asking for this tag too would still leave a cable. */
export const leavesCables = (project: Patched, chosen: readonly string[], tagId: string): boolean =>
  !!cablesWithAll(project, [...chosen, tagId])?.size;

/** Asks for a tag as well, or no longer. One that would leave nothing is not taken. */
export function toggleTag(project: Patched, chosen: readonly string[], tagId: string): readonly string[] {
  if (chosen.includes(tagId)) return chosen.filter(id => id !== tagId);
  return leavesCables(project, chosen, tagId) ? [...chosen, tagId] : chosen;
}
