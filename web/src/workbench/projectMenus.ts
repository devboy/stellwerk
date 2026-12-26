import type { MenuEntry } from '../design';
import type { Action } from './api.ts';
import { keyNames } from './keys.ts';

/** A menu as data: the ids of actions under their headings, in the order shown. One that does not exist is left out. */
type MenuPlan = readonly (readonly [heading: string, ids: readonly string[]])[];

/** What belongs to the rack that is open. */
export const RACK_MENU: MenuPlan = [
  [
    'This rack',
    ['case.mode', 'planning.versions', 'planning.idea', 'planning.compare', 'planning.facts', 'history.open'],
  ],
  ['', ['rack.new']],
];

/** Everything else that has no place of its own on the screen, for those who use only the mouse. */
export const STUDIO_MENU: MenuPlan = [
  ['Patch', ['planning.guide', 'planning.patches', 'signal.open', 'planning.print']],
  ['Show and share', ['share.photo', 'share.page']],
  ['Studio', ['library', 'import', 'export', 'files.saveAll', 'files.openAll', 'recall', 'display', 'about']],
];

export function menuEntries(plan: MenuPlan, actions: readonly Action[]): MenuEntry[] {
  return plan.flatMap(([group, ids]) =>
    ids.flatMap(id => {
      const action = actions.find(candidate => candidate.id === id);
      if (!action) return [];
      const { title: label, keys, when, run } = action;
      return { group, label, keys: keys?.[0] ? keyNames(keys[0]) : undefined, disabled: when ? !when() : false, run };
    }),
  );
}
