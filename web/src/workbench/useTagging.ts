import type { TagEdit } from '../model/desk/cableTags';
import type { Patched } from '../model/patched';
import { usedLately } from '../model/tagSuggestions';
import { changePreference, usePreference } from '../client/preferences';
import type { Workbench } from './api';

/** One change of tags; `title` names it where its effect alone wouldn't say what was done. */
type ChangeTags = (edit: TagEdit, title?: string) => Promise<boolean>;

export type Tagging = {
  /** The rack at hand with the tags of the desk's cables among its own: whatever lists or looks up tags reads this. */
  project: Patched;
  /** Changes the tags themselves, or what carries them. */
  change: ChangeTags;
  /** Puts the tags of these names on the cables, making new ones as needed. One change. */
  add(cableIds: readonly string[], names: readonly string[]): void;
  remove(tagId: string, cableIds: readonly string[]): void;
  /** The names put on cables lately in this browser, on any desk, the latest first. */
  recent: readonly string[];
};

const NONE: readonly string[] = [];
/** How many names are kept, more than any list shows. */
const KEPT = 40;

/** The one way tags get onto cables and off them, of the rack and of the desk alike, which also remembers the names used. */
export function useTagging(carryOut: Workbench['carryOut'], change: ChangeTags): Omit<Tagging, 'project'> {
  const [recent] = usePreference('recentTags', NONE);
  return {
    change,
    recent,
    add(cableIds, names) {
      void carryOut({ name: 'tag_cable', params: { cables: cableIds, tags: names } }).then(({ done }) => {
        if (done) changePreference('recentTags', NONE, now => usedLately(now, names, KEPT));
      });
    },
    remove(tagId, cableIds) {
      void carryOut({ name: 'untag_cable', params: { cables: cableIds, tag: tagId } });
    },
  };
}
