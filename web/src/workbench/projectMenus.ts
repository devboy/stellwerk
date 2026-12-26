import type { MenuEntry } from '../design';
import type { Action } from './api.ts';
import { keyNames } from './keys.ts';

/** A menu as data: the ids of actions under their headings, in the order shown. One that does not exist is left out. */
type MenuPlan = readonly (readonly [heading: string, ids: readonly string[]])[];

/** What follows the list of racks in the rack menu: a new one, and what belongs to the rack that is open. */
export const RACK_MENU: MenuPlan = [
  // Whoever comes back to nothing looks here for the racks, so the way to a saved file is here too.
  ['', ['planning.new', 'planning.import', 'files.open', 'desk.put.open']],
  [
    'This rack',
    [
      'planning.rename',
      'files.saveRack',
      'files.saveDesk',
      'planning.duplicate',
      'planning.compare',
      'case.mode',
      'planning.facts',
      'planning.lock',
      'planning.delete',
    ],
  ],
];

/** Everything else that has no place of its own on the screen, for those who use only the mouse. */
export const STUDIO_MENU: MenuPlan = [
  ['Patch', ['planning.guide', 'planning.patches', 'signal.open', 'planning.print']],
  ['Show and share', ['share.photo', 'share.page']],
  [
    'Studio',
    [
      'planning.racks',
      'library',
      'files.open',
      'files.saveRack',
      'files.saveDesk',
      'export',
      'files.saveAll',
      'files.keep',
      'recall',
      'display',
      'about',
    ],
  ],
];

export function menuEntries(plan: MenuPlan, actions: readonly Action[]): MenuEntry[] {
  return plan.flatMap(([group, ids]) =>
    ids.flatMap(id => {
      const action = actions.find(candidate => candidate.id === id);
      if (!action) return [];
      const { title, inMenu, detail, keys, when, run, checked, look } = action;
      return {
        id,
        group,
        label: inMenu ?? title,
        detail,
        keys: keys?.[0] ? keyNames(keys[0]) : undefined,
        disabled: when ? !when() : false,
        checked,
        look,
        run,
      };
    }),
  );
}
