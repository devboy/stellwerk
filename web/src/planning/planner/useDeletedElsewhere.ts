import { useEffect, useRef, type RefObject } from 'react';
import type { PlanningWorkspace } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api';
import { restoreVersions } from '../model/workspace';
import type { usePlanningWorkspace } from '../store/usePlanningWorkspace';

/** Says so when another window has deleted the open rack, and offers it back. */
export function useDeletedElsewhere(
  latest: RefObject<Workbench>,
  store: ReturnType<typeof usePlanningWorkspace>,
  workspace: PlanningWorkspace | undefined | null,
  openId: string | null,
  attempt: (work: () => Promise<unknown>) => Promise<boolean>,
) {
  const open = workspace?.versions.find(({ id }) => id === openId),
    deleted = open?.deletedAt ? open : undefined,
    seen = useRef<string | null>(null);
  useEffect(() => {
    // At the start the first rack is on the screen for a moment, also if it was deleted long ago.
    if (deleted && seen.current === deleted.id)
      latest.current.notify({
        text: `${deleted.name} was deleted in another window`,
        tone: 'problem',
        action: {
          label: 'Bring it back',
          run: () => void attempt(() => store.change(current => restoreVersions(current, [deleted.id]))),
        },
      });
    if (open && !deleted) seen.current = open.id;
  }, [open?.id, deleted?.id]);
}
