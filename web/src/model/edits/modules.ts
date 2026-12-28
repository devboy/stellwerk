/** Adding, moving and removing modules, placed as the hand places them. */
import type { Definition, Project } from '../../generated/contracts.ts';
import { canRotateInstance, ONLY_ROTATABLE, removeModule } from '../commands.ts';
import { MONITOR_MODULE } from '../desk/speakers.ts';
import {
  fittingPlaces,
  heldInPlace,
  newInstance,
  planDrop,
  projectWithHand,
  putDown,
  type Aim,
  type ModulesInHand,
} from '../moduleInHand.ts';
import { panelChoices, panelKept } from '../moduleLook.ts';
import { createNames } from '../names.ts';
import { isReal, NOT_MOUNTABLE } from '../placement.ts';
import { indexProject } from '../projectIndex.ts';
import { missingModule, openRacks, rackOfModule, type OpenRack } from './desk.ts';
import type { Edit, ParamsOf, Refusal } from './list.ts';
import type { Planned, Snapshot } from './plan.ts';
import { lockedWords, noModule, noRack, refuse } from './words.ts';

/** Puts what the hand holds down at the aim. */
function dropped(rack: string, project: Project, hand: ModulesInHand, aim: Aim, value?: string): Planned | Refusal {
  const drop = planDrop(projectWithHand(project, hand), hand, aim);
  if (drop.error) return refuse(drop.error);
  const next = putDown(project, hand, drop);
  return {
    racks: new Map(next === project ? [] : [[rack, next]]),
    ops: [],
    lead: new Set(hand.ids),
    value,
  };
}

/** Whether this is a module that can be added: no stand-in, no record of a source, not what the speakers replaced. */
const mayBeAdded = (project: Project, definition: Definition) =>
  !definition.standIn &&
  definition.id !== MONITOR_MODULE &&
  !project.instances.some(item => item.definitionId === definition.id && !isReal(item));

/** What the hand holds, put down at the aim, as an edit; null where the edits cannot say it. */
export function puttingDown(project: Project, hand: ModulesInHand, aim: Aim): Edit | null {
  if (aim.on !== 'row') return null;
  const { ids, leader, added, definitions, turned } = hand,
    at = { row: aim.rowId, hp: aim.xHp },
    one = added[0];
  if (one) {
    const definition = [...project.definitions, ...(definitions ?? [])].find(({ id }) => id === one.definitionId),
      { variant } = one;
    // A faceplate that is no longer on offer stays on the copy, which adding the module anew would not give it.
    return added.length === 1 &&
      definition &&
      mayBeAdded(project, definition) &&
      (variant === undefined || panelChoices(definition).some(({ id }) => id === variant))
      ? {
          name: 'add_module',
          params: { module: definition.id, ...at, variant, turned: (one.rotationDeg === 180) !== turned },
        }
      : null;
  }
  // Modules without a place line up in the order they are held, which putting the leader first would change.
  const { placements } = indexProject(project);
  if (ids.length > 1 && !ids.every(id => placements.has(id))) return null;
  return { name: 'move_module', params: { instances: [leader, ...ids.filter(id => id !== leader)], ...at, turned } };
}

export function addModule(params: ParamsOf<'add_module'>, snapshot: Snapshot): Planned | Refusal {
  if (snapshot.rack === null) return noRack();
  const rack = params.rack ?? snapshot.rack,
    project = openRacks(snapshot).find(({ id }) => id === rack)?.project;
  if (!project) return refuse(`There is no rack "${rack}".`);
  const definition = [...project.definitions, ...snapshot.library].find(({ id }) => id === params.module);
  if (!definition) return refuse(`There is no module "${params.module}".`);
  if (!mayBeAdded(project, definition)) return refuse(NOT_MOUNTABLE);
  const { variant } = params;
  if (variant !== undefined && !panelChoices(definition).some(({ id }) => id === variant))
    return refuse(`${definition.model} has no faceplate "${variant}"`);
  const made = newInstance(definition.id, { variant: variant && panelKept(definition, variant) }),
    added = snapshot.newId ? { ...made, id: snapshot.newId } : made,
    hand: ModulesInHand = {
      ids: [added.id],
      leader: added.id,
      grip: null,
      added: [added],
      definitions: [definition],
      formation: null,
      turned: !!params.turned,
    },
    shown = projectWithHand(project, hand),
    { row, hp } = params;
  if (row !== undefined && !indexProject(shown).rows.has(row)) return refuse('Choose a rack row.');
  const place =
    row !== undefined && hp !== undefined
      ? { rowId: row, xHp: hp }
      : fittingPlaces(shown, hand).find(
          item => (row === undefined || item.rowId === row) && (hp === undefined || item.xHp === hp),
        );
  if (!place) return refuse(`No free place for ${createNames(shown).module(added.id)}`);
  return dropped(rack, project, hand, { on: 'row', rowId: place.rowId, xHp: place.xHp }, added.id);
}

export function moveModules(params: ParamsOf<'move_module'>, snapshot: Snapshot): Planned | Refusal {
  const ids = [...new Set(params.instances)],
    leader = ids[0]!,
    found = rackOfModule(snapshot, leader);
  if (!found) return missingModule(snapshot, leader);
  const { instances } = indexProject(found.project);
  for (const id of ids)
    if (!instances.has(id)) return rackOfModule(snapshot, id) ? refuse('Modules move within one rack') : noModule(id);
  const locked = heldInPlace(found.project, ids);
  if (locked) return refuse(`${createNames(found.project).module(locked)} is locked`, 'module-locked');
  if (params.turned && !ids.every(id => canRotateInstance(instances.get(id)))) return refuse(ONLY_ROTATABLE);
  const hand: ModulesInHand = { ids, leader, grip: null, added: [], formation: null, turned: !!params.turned };
  return dropped(found.id, found.project, hand, { on: 'row', rowId: params.row, xHp: params.hp });
}

export function removeModules(params: ParamsOf<'remove_module'>, snapshot: Snapshot): Planned | Refusal {
  const ids = new Set(params.instances),
    perRack = new Map<string, { rack: OpenRack; ids: string[] }>(),
    locked: string[] = [];
  for (const id of ids) {
    const rack = rackOfModule(snapshot, id);
    if (!rack) return missingModule(snapshot, id);
    let held = perRack.get(rack.id);
    if (!held) perRack.set(rack.id, (held = { rack, ids: [] }));
    held.ids.push(id);
    if (indexProject(rack.project).instances.get(id)!.locked) locked.push(createNames(rack.project).module(id));
  }
  if (locked.length) return refuse(lockedWords(locked), 'module-locked');
  return {
    racks: new Map([...perRack].map(([id, { rack, ids }]) => [id, ids.reduce(removeModule, rack.project)])),
    ops: [],
    lead: ids,
  };
}
