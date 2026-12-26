/**
 * A rack holds the modules it uses and those its user has changed. What it was before may hold more, such as one whose
 * last instance was just removed, or all of the library, as racks once did.
 */
import type { Definition, Project } from '../generated/contracts.ts';
import { projectsEqual } from './preserveProjectReferences.ts';

const usedBy = (project: Project) => new Set(project.instances.map(({ definitionId }) => definitionId));
const byID = (definitions: readonly Definition[]) => new Map(definitions.map(module => [module.id, module]));

const sameModule = (project: Project, one: Definition, other: Definition) =>
  projectsEqual({ ...project, definitions: [one] }, { ...project, definitions: [other] });

/** Whether both have the same modules standing and patched in the same case. */
export const sameContent = (one: Project, other: Project): boolean =>
  projectsEqual({ ...one, definitions: [] }, { ...other, definitions: [] });

/** Whether `stored` says the same as `made` about the rack, holding no more than what of it has to be held. */
export function sameRack(made: Project, stored: Project): boolean {
  const own = byID(made.definitions),
    held = byID(stored.definitions),
    used = usedBy(made);
  return (
    sameContent(made, stored) &&
    stored.definitions.every(module => own.has(module.id) && sameModule(stored, own.get(module.id)!, module)) &&
    made.definitions.every(({ id }) => held.has(id) || !used.has(id))
  );
}

/**
 * The steps of a history brought onto the stored rack: a module that a step has as the snapshot of the history had it is
 * as the stored rack has it, or is looked up in the library.
 */
export function rebased(steps: Project[], snapshot: Project, stored: Project): Project[] {
  const held = byID(stored.definitions),
    before = byID(snapshot.definitions);
  return steps.map(step => {
    const used = usedBy(step);
    return {
      ...step,
      definitions: step.definitions.flatMap(module => {
        const was = before.get(module.id);
        if (!was || !sameModule(step, was, module)) return [module];
        const now = held.get(module.id);
        return now ? [now] : used.has(module.id) ? [module] : [];
      }),
    };
  });
}
