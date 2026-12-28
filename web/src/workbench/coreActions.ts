import type { CablesShown, FoundModules } from '../views/scene.ts';
import type { Point } from '../model/moduleInHand.ts';
import type { CableToBe } from '../model/cableInHand.ts';
import { cableActions } from './actions/cableActions.ts';
import { chosenOf } from './actions/chosen.ts';
import { lookActions } from './actions/lookActions.ts';
import { copyPointedCable, handActions, moduleActions } from './actions/moduleActions.ts';
import { knobActions } from '../views/focus/knobActions.ts';
import type { Action, Workbench } from './api.ts';
/** What only the workbench itself can do. */
export type WorkbenchInside = Workbench & {
  /** The cable the small menu belongs to. */
  menuCableId: string | null;
  /** The chosen cable between things on the desk, while its menu is up. */
  deskCableId: string | null;
  color(color: string): void;
  turnHand(): void;
  /** Moves the modules in hand by HP and rows, or to the next place they fit. */
  nudge(hp: number, rows: number): void;
  nextFit(step: 1 | -1): void;
  /** Aims at a place without the pointer and keeps it in sight. */
  aimAt(rowId: string, xHp: number): void;
  setCablesShown(shown: CablesShown): void;
  /** Lets the modules found by the search stand in front of the rack. */
  showFound(found: FoundModules | null): void;
  editMenu(field: 'tags' | 'note'): void;
  /** Leaves whatever is on top: a sheet, the hand, the menu, the focus, the selection. */
  back(): void;
  takeCopy(like: CableToBe): void;
  /** Takes copies of these modules in hand, as one block held by the copy of `leader`. */
  copyModules(ids: readonly string[], leader: string, grip: Point | null): void;
  /** The rack is as good as out of the picture. */
  lost: boolean;
  /** The cable that was last followed, so that following again leads back. */
  followed: string | null;
};

/** Everything the workbench itself can do, in the order in which it takes keys. */
export function coreActions(w: WorkbenchInside): Action[] {
  const chosen = chosenOf(w),
    { rack } = w;
  const { primary, cables, empty, carriesCable, carriesModules } = chosen;
  return [
    {
      id: 'back',
      title: 'Go back one step',
      group: 'Studio',
      keys: ['escape'],
      run: w.back,
      hint:
        carriesCable || carriesModules
          ? { label: 'Put back', rank: 9 }
          : w.focusedId
            ? { label: 'Back', rank: -2 }
            : undefined,
    },
    ...knobActions(w, chosen.knob),
    ...cableActions(w, chosen),
    // Without a rack the hand still copies cables and is emptied.
    ...(rack ? moduleActions(w, rack, chosen) : handActions(w, chosen, () => void copyPointedCable(w))),
    ...lookActions(w, chosen),

    {
      id: 'search',
      title: rack ? 'Search modules, jacks, cables and commands' : 'Search jacks, cables and commands',
      words: 'find',
      group: 'Find',
      keys: ['mod+k', '/', 'mod+f'],
      run: () => w.openSheet('search'),
      hint: empty && !w.focusedId && !primary && !cables.length ? { label: 'Search', rank: 7 } : undefined,
    },
    {
      id: 'patch',
      title: 'Show the whole patch',
      words: 'overview tags cables list',
      group: 'Find',
      keys: ['p'],
      when: () => empty && !w.bare,
      run: () => w.openSheet('patch'),
      hint: primary || cables.length ? undefined : { label: 'Patch', rank: 3 },
    },
    {
      id: 'keys',
      title: 'Show all keys',
      words: 'shortcuts help',
      group: 'Studio',
      keys: ['?'],
      labelsWhenHeld: true,
      run: () => w.openSheet('keys'),
    },
    { id: 'undo', title: 'Undo', group: 'Studio', keys: ['mod+z'], run: w.undo },
    { id: 'redo', title: 'Redo', group: 'Studio', keys: ['shift+mod+z'], run: w.redo },
  ];
}
