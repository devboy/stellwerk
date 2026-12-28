import type { Definition } from '../../generated/contracts';
import {
  copiesInHand,
  fittingPlaces,
  heldInPlace,
  newInstance,
  NOWHERE,
  planDrop,
  projectWithHand,
  putDown,
  type Aim,
  type ModulesInHand,
  type Point,
} from '../../model/moduleInHand';
import { puttingDown } from '../../model/edits/modules';
import { createNames } from '../../model/names';
import { indexProject } from '../../model/projectIndex';
import { EMPTY, type HandCore } from './held';

/** Picking modules up, new ones and copies among them, turning them, and putting them down. */
export function moduleHandling({
  project,
  now,
  hold,
  ready,
  save,
  send,
  notify,
  keepsModules,
  unlock,
  miss,
  onPlaced,
}: HandCore) {
  /** Modules without a place are offered the first free one; anything else would move others before the user has pointed anywhere. */
  const firstFree = (modules: ModulesInHand): Aim => {
    const place = fittingPlaces(projectWithHand(project!, modules), modules)[0];
    return place ? { on: 'row', rowId: place.rowId, xHp: place.xHp } : NOWHERE;
  };
  const mayTake = () => {
    if (!project || !ready()) return false;
    keepsModules?.();
    return !keepsModules;
  };
  /** Takes modules that are not in the project yet. */
  const takeAdded = (modules: ModulesInHand) => {
    if (mayTake()) hold({ cable: null, modules, aim: firstFree(modules) });
  };
  return {
    takeModules(ids: readonly string[], leader: string, grip: Point | null = null) {
      if (!mayTake()) return;
      const locked = heldInPlace(project!, ids);
      if (locked) {
        const name = createNames(project!).module(locked);
        notify({ text: `${name} is locked`, action: { label: 'Unlock', run: () => unlock(locked) } });
        return;
      }
      const start = indexProject(project!).placements.get(leader),
        modules: ModulesInHand = { ids, leader, grip, added: [], formation: null, turned: false };
      hold({
        cable: null,
        modules,
        aim: start ? { on: 'row', rowId: start.rowId, xHp: start.xHp } : firstFree(modules),
      });
    },
    takeNew(definition: Definition, variant?: string) {
      const added = newInstance(definition.id, { variant });
      takeAdded({
        ids: [added.id],
        leader: added.id,
        grip: null,
        added: [added],
        definitions: [definition],
        formation: null,
        turned: false,
      });
    },
    takeCopies(ids: readonly string[], leader: string, grip: Point | null) {
      const copies = project && copiesInHand(project, ids, leader, grip);
      if (copies) takeAdded(copies);
    },
    turn() {
      const { modules } = now();
      if (modules) hold({ ...now(), modules: { ...modules, turned: !modules.turned } });
    },
    async putDown() {
      const { modules: carried, aim } = now();
      if (!project || !carried || !ready()) return;
      const seen = project,
        plan = planDrop(projectWithHand(project, carried), carried, aim);
      if (plan.error) {
        miss();
        return;
      }
      if (!plan.changes) {
        hold(EMPTY);
        return;
      }
      // Only what was shown is put down: nothing if the project has changed since.
      const edit = puttingDown(seen, carried, aim);
      const done = edit
        ? (await send(edit, { seen, newId: carried.added[0]?.id })).done
        : await save(current => (current === seen ? putDown(current, carried, plan) : current), new Set(carried.ids));
      if (!done) return;
      hold(EMPTY);
      onPlaced(carried.ids, carried.leader);
    },
  };
}
