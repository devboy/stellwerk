import { useEffect, type RefObject } from 'react';
import type { PlanningWorkspace } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api';
import { restoreVersions } from '../model/workspace';
import type { usePlanningWorkspace } from '../store/usePlanningWorkspace';

/** Says so when another window has deleted the rack that was in view, and offers it back. */
export function useDeletedElsewhere(
  latest: RefObject<Workbench>,
  store: ReturnType<typeof usePlanningWorkspace>,
  workspace: PlanningWorkspace | undefined | null,
  /** The rack this is about, also once its desk is in view without it, or null. */
  rack: string | null,
  attempt: (work: () => Promise<unknown>) => Promise<boolean>,
) {
  const deleted = workspace?.versions.find(({ id, deletedAt }) => id === rack && deletedAt);
  useEffect(() => {
    if (!deleted) return;
    latest.current.notify({
      text: `${deleted.name} was deleted in another window`,
      tone: 'problem',
      action: {
        label: 'Bring it back',
        run: () =>
          void attempt(async () => {
            await store.change(current => restoreVersions(current, [deleted.id]));
            await latest.current.broughtBack();
          }),
      },
    });
  }, [deleted?.id]);
}
