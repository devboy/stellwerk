import { useMemo } from 'react';
import type { Project } from '../generated/contracts.ts';
import type { Around } from '../model/desk/around.ts';
import type { RackInView, Workbench } from './api.ts';

type Parts = Omit<RackInView, 'project' | 'around' | 'history'> &
  Workbench['history'] & {
    /** Undefined, as `around` is null, while there is no rack. */ project: Project | undefined;
    around: Around | null;
  };

/** The rack in view, built here alone: the same value until something of it changes. */
export function useRackInView({
  id,
  document,
  project,
  around,
  change,
  past,
  future,
  modulesLocked,
}: Parts): RackInView | null {
  const history = useMemo(() => ({ past, future }), [past, future]);
  return useMemo(
    () => (project && around ? { id, document, project, around, change, history, modulesLocked } : null),
    [id, document, project, around, change, history, modulesLocked],
  );
}
