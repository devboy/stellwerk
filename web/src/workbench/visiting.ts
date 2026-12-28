/** What is said and can be done around the picture while something of somebody else is looked at. */
import type { Project } from '../generated/contracts.ts';
import type { Shown } from '../model/marks.ts';
import type { Action, Feature } from './api.ts';

/** What changes nothing and is about what is in the picture, or leads away from it to what is one's own. */
const FREE = [
  ...['back', 'keys', 'about', 'display', 'library', 'studio.sounds', 'cables.shown', 'desk.frame', 'agent'],
  ...['focus', 'focus.leave', 'files.load', 'planning.racks', 'planning.new', 'planning.new-desk', 'share.photo'],
];
const FREE_KINDS = ['view.', 'module.panel.', 'planning.open.', 'planning.desk.open.', 'visit.'];
const isFree = ({ id, during }: Action) =>
  !!during || FREE.includes(id) || FREE_KINDS.some(kind => id.startsWith(kind));

/** Everything else is about one's own racks, which are not in the picture: it asks to make this one's own first. */
export const whileVisiting = (actions: readonly Action[], keepFirst: () => void): Action[] =>
  actions.map(action =>
    isFree(action) ? action : { ...action, detail: undefined, checked: undefined, run: keepFirst },
  );

export const visitActions = (keep: () => void, close: () => void): Action[] => [
  { id: 'visit.keep', title: 'Make it mine', group: 'Plan', run: keep },
  { id: 'visit.close', title: 'Close', words: 'link example leave', group: 'Plan', run: close },
];

type Named = {
  shown: Shown | null;
  /** What a feature calls the rack in view. */ title: Feature['title'];
  /** The rack at hand of one's own. */ rackName: string;
  project: Project | undefined;
};

/** The rack that the bar names, and whose size its menu says: always the one in the picture. */
export function rackInBar({ shown, title, rackName, project }: Named): {
  title: NonNullable<Feature['title']>;
  /** Undefined while the picture shows no rack. */ project: Project | undefined;
} {
  if (shown?.visit) {
    const { table, rack } = shown.visit;
    // A desk without a rack goes by what stands on it, which is what the look is called.
    return {
      // A desk with a name is what was shared, so the word on it marks that and not one of its racks.
      title: {
        mark: table.desk.name ? undefined : title?.mark,
        text: rack === null ? shown.name : table.racks[rack]!.name,
      },
      project: shown.project,
    };
  }
  return { title: title ?? { text: rackName }, project: title?.project ?? project };
}
