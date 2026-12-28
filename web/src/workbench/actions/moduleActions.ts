import { canRotateInstance, lockModules, parkModules, rotateModules } from '../../model/commands.ts';
import { PALETTE } from '../../model/cableColor.ts';
import type { Point } from '../../model/moduleInHand.ts';
import { moduleRights } from '../../model/moduleRights.ts';
import { createNames } from '../../model/names.ts';
import { canMove } from '../../model/placement.ts';
import { equalEndpoints } from '../../model/projectIndex.ts';
import { tagsOfCable } from '../../model/tags.ts';
import { cableLead } from '../../model/leads.ts';
import { panelActions } from '../../views/focus/panelActions.ts';
import { cableUnder, moduleOf } from '../../views/rackGesture.ts';
import type { Action, RackInView } from '../api.ts';
import type { WorkbenchInside } from '../coreActions.ts';
import type { Chosen } from './chosen.ts';

/** Copies the cable under the pointer into the hand, and says whether there was one. */
export function copyPointedCable(w: WorkbenchInside): boolean {
  const target = w.pointed()?.target,
    cableId = target && cableUnder(target),
    original = cableId ? w.wiring.project.patch.connections.find(({ id }) => id === cableId) : undefined;
  if (original)
    w.takeCopy({
      color: original.color ?? PALETTE[0]!,
      tags: tagsOfCable(w.tags.project, original.id),
      lead: cableLead(w.wiring.project, original),
    });
  return !!original;
}

/** What goes into the hand by copying, and out of it again, whether or not a rack is in view. */
export function handActions(w: WorkbenchInside, { empty, oneOrMore, ids }: Chosen, copy: () => void): Action[] {
  const many = ids.length > 1 ? `${ids.length} modules` : 'the module';
  return [
    {
      id: 'copy',
      title: oneOrMore ? `Copy ${many} into the hand` : 'Copy what is under the pointer into the hand',
      words: 'duplicate pipette same',
      // Without a rack only cables are copied.
      group: w.rack ? 'Modules' : 'Cables',
      keys: ['q', 'mod+d'],
      when: () => empty,
      run: copy,
      hint: oneOrMore ? { label: 'Copy', rank: 2.4 } : undefined,
    },
    {
      id: 'hand.empty',
      title: 'Empty the hand',
      group: w.rack ? 'Modules' : 'Cables',
      keys: ['q', 'mod+d'],
      when: () => !empty,
      run: w.putBack,
    },
  ];
}

/** Picking up, copying, placing, turning, locking and removing modules, and the settings on their panels. */
export function moduleActions(w: WorkbenchInside, rack: RackInView, chosen: Chosen): Action[] {
  const { ids, instances, empty, primary, cables, cable, jack, carriesModules, oneOrMore, change } = chosen;
  const { project } = rack,
    names = createNames(project);
  const picked = ids.flatMap(id => instances.get(id) ?? []),
    many = ids.length > 1 ? `${ids.length} modules` : 'the module';
  const rights = moduleRights(project, ids, rack.modulesLocked);
  /** Does it unless a lock holds them; then that is said, with the way out. */
  const free = (work: () => void) => () => {
    if (rights.held === 'rack') w.refusesRebuild();
    else if (rights.held === 'modules') {
      const locked = picked.filter(item => item.locked).map(({ id }) => id);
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
    if (copyPointedCable(w)) return;
    const target = w.pointed()?.target;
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
      when: () => carriesModules || (oneOrMore && picked.every(canMove)),
      run: () => {
        if (carriesModules) w.openSheet('place');
        else if (primary) w.placeExactly(ids, primary);
      },
    },
    ...handActions(w, chosen, copy),
    {
      id: 'module.add',
      title: 'Add a module',
      words: 'new insert library',
      group: 'Modules',
      keys: ['a'],
      // A desk of somebody else that has no rack has nowhere to put one.
      when: () => empty && w.shown?.visit?.rack !== null,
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
      when: () => oneOrMore && picked.every(canRotateInstance),
      run: () => change(current => rotateModules(current, ids)),
      hint: { label: 'Turn', rank: 2.2 },
    },
    {
      id: 'module.lock',
      title: picked.every(({ locked }) => locked) ? `Unlock ${many}` : `Lock ${many} in place`,
      group: 'Modules',
      keys: ['l'],
      when: () => oneOrMore,
      run: () => change(current => lockModules(current, ids, !picked.every(({ locked }) => locked))),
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
    ...(empty ? panelActions(rack, ids) : []),
    {
      id: 'module.remove',
      title: `Remove ${many}`,
      words: 'delete',
      group: 'Modules',
      keys: ['delete', 'backspace'],
      when: () => oneOrMore && rights.remove && !w.focusedId,
      run: free(() => void w.carryOut({ name: 'remove_module', params: { instances: ids } })),
      hint: { label: 'Remove', rank: 2.6 },
    },
  ];
}
