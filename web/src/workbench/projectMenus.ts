import type { MenuEntry } from '../design';
import type { Action } from './api.ts';
import { keyNames } from './keys.ts';

/** A menu as data: the ids of actions under their headings, in the order shown. One that does not exist is left out. */
type MenuPlan = readonly (readonly [heading: string, ids: readonly string[]])[];

/** What belongs to the rack at hand, under its name and size. */
export const rackMenu = (heading: string, onDesk: boolean, others: readonly string[]): MenuPlan => [
  [heading, ['planning.rename', 'case.mode', 'planning.facts', 'planning.lock']],
  ['Copy and save', ['planning.duplicate', 'planning.compare', 'files.saveRack']],
  // A heading over one entry says nothing.
  [onDesk ? 'Remove' : '', ['desk.rack.takeoff', 'planning.delete']],
  // At the foot, the way on to the racks that are not here.
  ...(others.length ? ([['Other racks', [...others, 'planning.racks']]] as const) : []),
];

/** The menu of a rack that is somebody else's: what one's own rack offers comes once it is one's own. */
export const visitMenu = (heading: string): MenuPlan => [[heading, ['visit.keep', 'visit.close']]];

/** Everything else that has no place of its own on the screen. All about files is behind Open and Save. */
export const STUDIO_MENU: MenuPlan = [
  ['Patch', ['planning.guide', 'signal.open', 'planning.patches', 'planning.print']],
  ['Show', ['share.photo', 'share.page']],
  ['Racks', ['planning.new-desk', 'planning.racks', 'files.load', 'files.save']],
  ['', ['library', 'agent', 'display', 'about']],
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

/** The menu of a desk's name: to rename it, the desks to go to, of which one is chosen, and a new one. */
export function deskMenu(actions: readonly Action[]): MenuEntry[] {
  const desks = actions.flatMap(({ id }) => (id.startsWith('planning.desk.open.') ? [id] : []));
  return menuEntries(
    [
      ['', ['planning.desk.rename']],
      ['Desks', desks],
      ['', ['planning.new-desk']],
    ],
    actions,
  ).map(entry => (entry.group === 'Desks' ? { ...entry, find: true } : entry));
}
