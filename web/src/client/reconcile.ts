import type { Project } from '../generated/contracts';
import { projectsEqual } from '../model/preserveProjectReferences.ts';
import { sameRack } from '../model/sameRack.ts';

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
  // The stored rack may hold fewer modules than what was sent: those it looks up in the library.
  return target && sameRack(target, stored) ? 'applied' : 'elsewhere';
}
