import type { Project } from '../generated/contracts';
import { projectsEqual, sameContent } from '../model/preserveProjectReferences.ts';

/**
 * What became of a write whose answer did not come or said no: `applied` although the answer was lost, `refused` with
 * the stored project as it was, or `elsewhere` if someone else has changed it meanwhile.
 */
const holdsOwn = (stored: Project, sent: Project): boolean =>
  stored.definitions.every(
    module =>
      module.asShipped ||
      sent.definitions.some(
        ({ asShipped: _, ...other }) =>
          other.id === module.id &&
          projectsEqual({ ...stored, definitions: [module] }, { ...stored, definitions: [other] }),
      ),
  );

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
  // The library's modules may be stored in another form than they were sent in, or not at all; the rack's own, which
  // the core hands out without a stamp, are stored as sent.
  return target && sameContent(stored, target) && holdsOwn(stored, target) ? 'applied' : 'elsewhere';
}
