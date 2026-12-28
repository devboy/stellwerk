import { cableIds, moduleIds } from '../../model/selection.ts';
import { NOTHING_PATCHED } from '../../model/patched.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { positioningOf } from '../../model/knobPosition.ts';
import type { Project } from '../../generated/contracts.ts';
import type { WorkbenchInside } from '../coreActions.ts';

/** What the hand holds and what is chosen, as the actions ask about it. */
export function chosenOf(w: WorkbenchInside) {
  const { hand, selection, part } = w,
    project = w.rack?.project ?? NOTHING_PATCHED,
    ids = moduleIds(selection),
    { instances, definitionOf } = indexProject(project);
  const control =
    w.focusedId && part?.kind === 'control' && part.instanceId === w.focusedId
      ? definitionOf(part.instanceId)?.controls.find(({ id }) => id === part.id)
      : undefined;
  const empty = hand.kind === 'empty';
  const primary = selection.kind === 'modules' ? selection.primary : null;
  /** The selected cables while their menu is up. Most that can be done to a cable is done to one only. */
  const cables = empty && w.menuCableId ? cableIds(selection) : [];
  return {
    ids,
    instances,
    empty,
    primary,
    cables,
    /** The cables a tag or a note goes onto: the selected ones of the rack, or the chosen one of the desk. */
    marked: w.deskCableId ? [w.deskCableId] : cables,
    carriesCable: hand.kind === 'cable',
    carriesModules: hand.kind === 'modules',
    oneOrMore: empty && ids.length > 0,
    /** The knob, slider or switch chosen on the module in focus, which the keys turn. */
    knob: control && positioningOf(control) ? { instanceId: w.focusedId!, controlId: control.id } : null,
    jack: part?.kind === 'port' ? { instanceId: part.instanceId, portId: part.id } : null,
    cable: cables.length === 1 ? project.patch.connections.find(({ id }) => id === cables[0]) : undefined,
    change: (work: (project: Project) => Project) => {
      void w.rack?.change(work, new Set(ids));
    },
  };
}
export type Chosen = ReturnType<typeof chosenOf>;
