import type { Project } from '../generated/contracts';
import type { Patched } from '../model/patched';
import { offeredTags, type Tag } from '../model/tags';
import { usePreference } from '../client/preferences';
import type { Workbench } from './api';

/** One change of tags; `title` names it where its effect alone wouldn't say what was done. */
type ChangeTags = (edit: (tagged: Project) => Project, title?: string) => Promise<boolean>;

export type Tagging = {
  /** The rack at hand with the tags of the desk's cables among its own: whatever lists or looks up tags reads this. */
  project: Patched;
  /** Changes the tags themselves, or what carries them. */
  change: ChangeTags;
  /** Puts the tags of these names on the cables, making new ones as needed. One change. */
  add(cableIds: readonly string[], names: readonly string[]): void;
  remove(tagId: string, cableIds: readonly string[]): void;
  /** The tags of the cable tagged before, to offer first. */
  offered(cableIds: readonly string[]): Tag[];
};

const NONE: readonly string[] = [];

/**
 * The one way tags get onto cables and off them, of the rack and of the desk alike, which also remembers which cables were
 * tagged last.
 */
export function useTagging(
  project: Patched | undefined,
  carryOut: Workbench['carryOut'],
  change: ChangeTags,
): Omit<Tagging, 'project'> {
  const [tagged, setTagged] = usePreference('taggedCables', NONE);
  // The one before is kept too, so that the cable being tagged still has one to take from.
  const remember = (cableIds: readonly string[]) => {
    const last = cableIds.at(-1)!;
    setTagged([last, ...tagged.filter(id => id !== last)].slice(0, 2));
  };
  return {
    change,
    add(cableIds, names) {
      void carryOut({ name: 'tag_cable', params: { cables: cableIds, tags: names } }).then(({ done }) => {
        if (done) remember(cableIds);
      });
    },
    remove(tagId, cableIds) {
      void carryOut({ name: 'untag_cable', params: { cables: cableIds, tag: tagId } }).then(({ done }) => {
        if (done) remember(cableIds);
      });
    },
    offered: cableIds => (project ? offeredTags(project, tagged, cableIds) : []),
  };
}
