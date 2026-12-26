import type { Project } from '../generated/contracts';
import { projectsEqual, sameContent } from '../model/preserveProjectReferences.ts';

/**
 * Whether the modules that the write changed are stored as it meant them. Those it did not change may have been brought
 * up to date with the library on the way, and the library's that are not in use are not stored at all.
 */
function holdsChanges(stored: Project, target: Project, previous: Project | undefined): boolean {
  const alike = (modules: Project['definitions'] | undefined, module: Project['definitions'][number]) =>
    !!modules?.some(
      other =>
        other.id === module.id &&
        projectsEqual({ ...target, definitions: [other] }, { ...target, definitions: [module] }),
    );
  const kept = new Set(stored.definitions.map(({ id }) => id));
  return target.definitions.every(
    module => !kept.has(module.id) || alike(previous?.definitions, module) || alike(stored.definitions, module),
  );
}

/**
 * What became of a write whose answer did not come or said no: `applied` although the answer was lost, `refused` with
 * the stored project as it was, or `elsewhere` if someone else has changed it meanwhile.
 */
export type Reconciled = 'applied' | 'refused' | 'elsewhere';

export function reconcile({
  previous,
  target,
  stored,
  matches,
}: {
  previous: Project | undefined;
  /** What the write was meant to store; unknown for an imported file. */ target: Project | undefined;
  stored: Project;
  /** Recognises the target where the server names things itself. */
  matches?(stored: Project): boolean;
}): Reconciled {
  if (target && (projectsEqual(stored, target) || matches?.(stored))) return 'applied';
  if (previous && projectsEqual(stored, previous)) return 'refused';
  return target && sameContent(stored, target) && holdsChanges(stored, target, previous) ? 'applied' : 'elsewhere';
}
