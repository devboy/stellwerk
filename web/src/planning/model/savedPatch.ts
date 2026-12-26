import type { DeskOp, Endpoint, Instance, PatchedModule, Project, SavedPatch } from '../../generated/contracts.ts';
import { cablesAt, type Around } from '../../model/desk/around.ts';
import { validateControlValue } from '../../model/controlValueValidation.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { captureAway, placeAway, type Unplugged } from './awayCables.ts';
import { createPlaces } from './places.ts';
import { projectsEqual } from '../../model/preserveProjectReferences.ts';
import { isReal } from '../../model/placement.ts';

export type PatchContent = Pick<SavedPatch, 'patch' | 'modules' | 'away'>;
/** A cable that has no place here, and why. */
export type MissingCable = Unplugged;
export type PlacedPatch = {
  project: Project;
  /** What the desk has to change for the cables that leave the rack. */
  ops: DeskOp[];
  missing: readonly MissingCable[];
  /** Controls that are not there any more. */ lostControls: readonly string[];
};

/** Everything the open patch consists of, with the names it takes to understand it in a rack without some of its modules. */
export function capturePatch(project: Project, around: Around | null): PatchContent {
  const away = around ? captureAway(around) : undefined,
    places = createPlaces(project),
    jacks = new Map<string, Record<string, string>>();
  for (const end of [
    ...project.patch.connections.flatMap(({ from, to }) => [from, to]),
    ...(away ?? []).map(({ jack }) => jack),
  ]) {
    const known = jacks.get(end.instanceId) ?? {};
    known[end.portId] = places.jack(end);
    jacks.set(end.instanceId, known);
  }
  const hasSettings = ({ values, settings }: Instance) =>
    Object.keys(values).length > 0 || Object.keys(settings ?? {}).length > 0;
  const modules = project.instances
    .filter(instance => isReal(instance) && (jacks.has(instance.id) || hasSettings(instance)))
    .map((instance): PatchedModule => ({
      instanceId: instance.id,
      name: places.module(instance.id),
      jacks: jacks.get(instance.id) ?? {},
      values: instance.values,
      ...(instance.settings && { settings: instance.settings }),
    }));
  return { patch: project.patch, modules, away };
}

/**
 * Opens a saved patch in a rack: its cables, tags and control positions replace the present ones. Cables without a
 * place are left out and named; they stay in the saved patch.
 */
export function placePatch(
  project: Project,
  { patch, modules, away }: PatchContent,
  around: Around | null,
): PlacedPatch {
  const places = createPlaces(project),
    { instances, definitionOf } = indexProject(project),
    saved = new Map(modules.map(module => [module.instanceId, module]));
  const nameOf = (id: string) => (instances.has(id) ? places.module(id) : (saved.get(id)?.name ?? id));
  const jackOf = (jack: Endpoint) => saved.get(jack.instanceId)?.jacks[jack.portId] ?? places.jack(jack);
  const problem = (jack: Endpoint) =>
    places.jackExists(jack)
      ? null
      : instances.has(jack.instanceId)
        ? `${nameOf(jack.instanceId)} has no jack ${jackOf(jack)}`
        : `${nameOf(jack.instanceId)} is not in this rack`;
  const missing = patch.connections.flatMap((cable): MissingCable[] => {
    const reasons = [...new Set([problem(cable.from), problem(cable.to)].filter(reason => reason !== null))];
    const end = (jack: Endpoint) => `${nameOf(jack.instanceId)} ${jackOf(jack)}`;
    return reasons.length
      ? [{ cable, name: `${end(cable.from)} to ${end(cable.to)}`, reason: reasons.join(', ') }]
      : [];
  });

  const lostControls: string[] = [],
    lost = new Set(missing.map(({ cable }) => cable.id));
  const withSettings = (instance: Instance): Instance => {
    if (!isReal(instance)) return instance;
    const module = saved.get(instance.id),
      controls = new Map(definitionOf(instance.id)?.controls.map(control => [control.id, control]));
    const values = Object.fromEntries(
      Object.entries(module?.values ?? {}).filter(([id, value]) => {
        const control = controls.get(id),
          fits = !!control && !validateControlValue(control, value);
        if (!fits) lostControls.push(`${places.module(instance.id)} ${control?.label ?? id}`);
        return fits;
      }),
    );
    return { ...instance, values, ...(module?.settings && { settings: module.settings }) };
  };
  const next: Project = {
    ...project,
    instances: project.instances.map(withSettings),
    patch: {
      connections: patch.connections.filter(({ id }) => !lost.has(id)),
      paths: lost.size
        ? patch.paths.map(path => ({ ...path, connectionIds: path.connectionIds.filter(id => !lost.has(id)) }))
        : patch.paths,
    },
  };
  // A patch from before there were desks says nothing about their cables, so they stay as they are.
  const desk = away
    ? placeAway(next, around, away, jack => `${nameOf(jack.instanceId)} ${jackOf(jack)}`, problem)
    : { ops: [], missing: [] };
  return {
    project: projectsEqual(next, project) ? project : next,
    ops: desk.ops,
    missing: [...missing, ...desk.missing],
    lostControls,
  };
}

/** How many noted controls and settings are different. */
export function countChangedSettings(before: Project, after: Project): number {
  const { instances } = indexProject(before);
  const changed = (old: Instance['values'] = {}, now: Instance['values'] = {}) =>
    [...new Set([...Object.keys(old), ...Object.keys(now)])].filter(key => old[key] !== now[key]).length;
  return after.instances.reduce(
    (sum, { id, values, settings }) =>
      sum + changed(instances.get(id)?.values, values) + changed(instances.get(id)?.settings, settings),
    0,
  );
}

/** Takes all cables and tags out. Controls keep their positions, as they do on the real rack. */
export const clearPatch = (project: Project): Project =>
  project.patch.connections.length || project.patch.paths.length
    ? { ...project, patch: { connections: [], paths: [] } }
    : project;

/** Whether the open patch is this saved one, as far as it fits into the rack and onto the desk. */
export function isOpenPatch(project: Project, saved: PatchContent, around: Around | null): boolean {
  const placed = placePatch(project, saved, around);
  return placed.project === project && !placed.ops.length;
}

/**
 * The saved patch that is plugged in right now, if it is exactly one of them; one that knows the desk's cables goes
 * before one that says nothing about them.
 */
export function openPatchOf<Patch extends PatchContent>(
  project: Project,
  patches: readonly Patch[],
  around: Around | null,
): Patch | null {
  const open = patches.filter(saved => isOpenPatch(project, saved, around));
  return open.findLast(saved => saved.away) ?? open.at(-1) ?? null;
}

/** Whether cables are plugged in that no saved patch holds, so that taking them out would lose them. */
export const hasUnsavedCables = (project: Project, open: PatchContent | null, around: Around | null) =>
  open ? !open.away && cablesAt(around).length > 0 : cableCount(project, around) > 0;

/** How many cables a saved patch has, those that leave the rack included. */
export const patchSize = ({ patch, away }: PatchContent) => patch.connections.length + (away?.length ?? 0);
/** How many cables are plugged in at the rack at hand. */
export const cableCount = (project: Project, around: Around | null) =>
  project.patch.connections.length + cablesAt(around).length;
