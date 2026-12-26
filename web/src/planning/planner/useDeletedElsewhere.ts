import { useEffect, type RefObject } from 'react';
import type { PlanningWorkspace } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api';
import { restoreVersion } from '../model/workspace';
import type { usePlanningWorkspace } from '../store/usePlanningWorkspace';

/** Says so when another window has deleted the open version, and offers it back. */
export function useDeletedElsewhere(
  latest: RefObject<Workbench>,
  store: ReturnType<typeof usePlanningWorkspace>,
  workspace: PlanningWorkspace | undefined | null,
  openId: string,
  attempt: (work: () => Promise<unknown>) => Promise<boolean>,
) {
  const deleted = workspace?.versions.find(({ id, deletedAt }) => id === openId && deletedAt);
  useEffect(() => {
    if (deleted)
      latest.current.notify({
        text: `${deleted.name} was deleted in another window`,
        tone: 'problem',
        action: {
          label: 'Bring it back',
          run: () => void attempt(() => store.change(current => restoreVersion(current, deleted.id))),
        },
      });
  }, [deleted?.id]);
}
