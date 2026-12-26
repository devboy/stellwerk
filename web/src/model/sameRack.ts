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

/** Whether `stored` says the same as `made` about the rack, holding no more than what of it has to be held. */
export function sameRack(made: Project, stored: Project): boolean {
  const own = byID(made.definitions),
    held = byID(stored.definitions),
    used = usedBy(made);
  return (
    projectsEqual({ ...made, definitions: [] }, { ...stored, definitions: [] }) &&
    stored.definitions.every(module => own.has(module.id) && sameModule(stored, own.get(module.id)!, module)) &&
    made.definitions.every(({ id }) => held.has(id) || !used.has(id))
  );
}

/**
 * The steps of a history without the modules that the snapshot they belong to holds and the stored rack no longer does,
 * wherever a step has them unchanged and unused: they are looked up in the library.
 */
export function lightened(steps: Project[], snapshot: Project, stored: Project): Project[] {
  const held = byID(stored.definitions),
    looked = byID(snapshot.definitions.filter(({ id }) => !held.has(id)));
  if (!looked.size) return steps;
  return steps.map(step => {
    const used = usedBy(step);
    return {
      ...step,
      definitions: step.definitions.filter(module => {
        const before = looked.get(module.id);
        return !before || used.has(module.id) || !sameModule(step, before, module);
      }),
    };
  });
}
