import { canRotateInstance, lockModules, parkModules, removeModule, rotateModules } from '../../model/commands.ts';
import { PALETTE } from '../../model/cableColor.ts';
import type { Point } from '../../model/moduleInHand.ts';
import { moduleRights } from '../../model/moduleRights.ts';
import { createNames } from '../../model/names.ts';
import { canMove } from '../../model/placement.ts';
import { equalEndpoints } from '../../model/projectIndex.ts';
import { tagsOfCable } from '../../model/tags.ts';
import { panelActions } from '../../views/focus/panelActions.ts';
import { moduleOf } from '../../views/rackGesture.ts';
import type { Action } from '../api.ts';
import type { WorkbenchInside } from '../coreActions.ts';
import type { Chosen } from './chosen.ts';

/** Picking up, copying, placing, turning, locking and removing modules, and the settings on their panels. */
export function moduleActions(
  w: WorkbenchInside,
  { ids, instances, placements, empty, primary, cables, cable, jack, carriesModules, oneOrMore, change }: Chosen,
): Action[] {
  const { project } = w,
    names = createNames(project);
  const chosen = ids.flatMap(id => instances.get(id) ?? []),
    many = ids.length > 1 ? `${ids.length} modules` : 'the module';
  const rights = moduleRights(project, ids, w.modulesLocked);
  /** Does it unless a lock holds them; then that is said, with the way out. */
  const free = (work: () => void) => () => {
    if (rights.held === 'rack') w.refusesRebuild();
    else if (rights.held === 'modules') {
      const locked = chosen.filter(item => item.locked).map(({ id }) => id);
      w.notify({
        text: `${locked.length === 1 ? `${names.module(locked[0]!)} is` : `${locked.length} modules are`} locked. Unlock to change.`,
        tone: 'problem',
        action: { label: 'Unlock', run: () => change(current => lockModules(current, locked, false)) },
      });
    } else work();
  };
  /** The selected module the pointer is on, else the last chosen one, and where the pointer holds it. */
  const holding = (): [leader: string, grip: Point | null] => {
    const pointed = w.pointed(),
      leader = ids.find(id => pointed?.gripOn(id)) ?? primary!;
    return [leader, pointed?.gripOn(leader) ?? null];
  };
  const plugUnder = () => {
    const target = w.pointed()?.target;
    return ids.length === 0 && !cable && target?.on === 'plug' ? target : null;
  };
  const pickUp = () => {
    const plug = plugUnder();
    if (plug) w.pullPlug(plug.cableId, plug.side);
    else if (cable) {
      const pointed = w.pointed()?.target,
        side =
          pointed?.on === 'plug' && pointed.cableId === cable.id
            ? pointed.side
            : jack && equalEndpoints(jack, cable.from)
              ? 'from'
              : 'to';
      w.pullPlug(cable.id, side);
    } else if (primary) w.takeModules(ids, ...holding());
  };
  /** The selected modules, wherever the pointer is; without a selection what is under it. */
  const copy = () => {
    if (ids.length) {
      w.copyModules(ids, ...holding());
      return;
    }
    const target = w.pointed()?.target,
      original =
        target && (target.on === 'cable' || target.on === 'plug')
          ? project.patch.connections.find(({ id }) => id === target.cableId)
          : undefined;
    if (original) {
      w.takeCopy({
        color: original.color ?? PALETTE[0]!,
        tagIds: tagsOfCable(project, original.id).map(({ id }) => id),
      });
      return;
    }
    const like = instances.get((target && moduleOf(target)) || '');
    const module = like && project.definitions.find(({ id }) => id === like.definitionId);
    if (module) w.takeNewModule(module, like.variant);
  };
  return [
    {
      id: 'pick-up',
      title: 'Pick up what is selected',
      words: 'move grab',
      group: 'Modules',
      keys: ['g'],
      when: () => empty && (!!cable || ids.length > 0 || !!plugUnder()),
      run: pickUp,
      hint: cable || ids.length ? { label: 'Pick up', rank: 1 } : undefined,
    },
    {
      id: 'module.put-down',
      title: 'Put the modules down',
      group: 'Modules',
      keys: ['enter'],
      when: () => carriesModules,
      run: w.putDown,
      hint: { label: 'Put down', rank: 1 },
    },
    {
      id: 'module.next-fit',
      title: 'Next place that fits',
      group: 'Modules',
      keys: ['shift+arrowright'],
      repeats: true,
      when: () => carriesModules,
      run: () => w.nextFit(1),
      hint: { label: 'Next free place', rank: 2 },
    },
    {
      id: 'module.previous-fit',
      title: 'Previous place that fits',
      group: 'Modules',
      keys: ['shift+arrowleft'],
      repeats: true,
      when: () => carriesModules,
      run: () => w.nextFit(-1),
    },
    {
      id: 'module.place',
      title: 'Move to an exact place',
      words: 'position hp row type',
      group: 'Modules',
      keys: ['shift+g'],
      when: () => carriesModules || (oneOrMore && chosen.every(canMove)),
      run: () => {
        if (carriesModules) w.openSheet('place');
        else if (primary) w.placeExactly(ids, primary);
      },
    },
    {
      id: 'copy',
      title: oneOrMore ? `Copy ${many} into the hand` : 'Copy what is under the pointer into the hand',
      words: 'duplicate pipette same',
      group: 'Modules',
      keys: ['q', 'mod+d'],
      when: () => empty,
      run: copy,
      hint: oneOrMore ? { label: 'Copy', rank: 2.4 } : undefined,
    },
    {
      id: 'hand.empty',
      title: 'Empty the hand',
      group: 'Modules',
      keys: ['q', 'mod+d'],
      when: () => !empty,
      run: w.putBack,
    },
    {
      id: 'module.add',
      title: 'Add a module',
      words: 'new insert library',
      group: 'Modules',
      keys: ['a'],
      when: () => empty,
      run: () => w.openSheet('modules'),
      hint: w.focusedId || primary || cables.length ? undefined : { label: 'Add a module', rank: 2 },
    },
    {
      id: 'hand.turn',
      title: 'Turn the modules in hand',
      words: 'rotate',
      group: 'Modules',
      keys: ['r'],
      when: () => carriesModules,
      run: w.turnHand,
      hint: { label: 'Turn', rank: 4 },
    },
    {
      id: 'module.turn',
      title: `Turn ${many} by 180°`,
      words: 'rotate',
      group: 'Modules',
      keys: ['r'],
      when: () => oneOrMore && chosen.every(canRotateInstance),
      run: () => change(current => rotateModules(current, ids)),
      hint: { label: 'Turn', rank: 2.2 },
    },
    {
      id: 'module.lock',
      title: chosen.every(({ locked }) => locked) ? `Unlock ${many}` : `Lock ${many} in place`,
      group: 'Modules',
      keys: ['l'],
      when: () => oneOrMore,
      run: () => change(current => lockModules(current, ids, !chosen.every(({ locked }) => locked))),
    },
    {
      id: 'module.park',
      title: `Put ${many} on the desk`,
      words: 'remove from rack park',
      group: 'Modules',
      keys: ['d'],
      when: () => oneOrMore && rights.park,
      run: free(() => change(current => parkModules(current, ids))),
      hint: { label: 'On the desk', rank: 2.5 },
    },
    {
      id: 'hand.desk',
      title: 'Put the modules in hand on the desk',
      group: 'Modules',
      keys: ['d'],
      when: () => carriesModules,
      run: () => {
        w.aim({ on: 'desk' });
        w.putDown();
      },
    },
    ...(empty ? panelActions(w, ids) : []),
    {
      id: 'module.remove',
      title: `Remove ${many}`,
      words: 'delete',
      group: 'Modules',
      keys: ['delete', 'backspace'],
      when: () => oneOrMore && rights.remove && !w.focusedId,
      run: free(() => change(current => ids.reduce(removeModule, current))),
      hint: { label: 'Remove', rank: 2.6 },
    },
  ];
}
