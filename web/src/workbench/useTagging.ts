import type { Project } from '../generated/contracts';
import { assignTag, offeredTags, tagCables, type Tag } from '../model/tags';
import { usePreference } from '../client/preferences';

/** One change of tags; `title` names it where its effect alone wouldn't say what was done. */
type ChangeTags = (edit: (tagged: Project) => Project, title?: string) => Promise<boolean>;

export type Tagging = {
  /** The rack at hand with the tags of the desk's cables among its own: whatever lists or looks up tags reads this. */
  project: Project;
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
export function useTagging(project: Project | undefined, change: ChangeTags): Omit<Tagging, 'project'> {
  const [tagged, setTagged] = usePreference('taggedCables', NONE);
  // The one before is kept too, so that the cable being tagged still has one to take from.
  const remember = (cableIds: readonly string[]) => {
    const last = cableIds.at(-1)!;
    setTagged([last, ...tagged.filter(id => id !== last)].slice(0, 2));
  };
  return {
    change,
    add(cableIds, names) {
      void change(current => tagCables(current, cableIds, names)).then(saved => {
        if (saved) remember(cableIds);
      });
    },
    remove(tagId, cableIds) {
      void change(current => assignTag(current, tagId, cableIds, false)).then(saved => {
        if (saved) remember(cableIds);
      });
    },
    offered: cableIds => (project ? offeredTags(project, tagged, cableIds) : []),
  };
}
