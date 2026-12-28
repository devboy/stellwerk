import { messageOf } from '../../loading/parts.ts';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { PlanningWorkspace, RackVersion } from '../../generated/contracts.ts';
import type { Workbench } from '../../workbench/api.ts';
import { instead } from '../model/racks.ts';
import { rackOfVersion } from '../store/planningClient.ts';

/**
 * Which rack is on the workbench, and the waiting it takes to get there and to change it. The page loads with the rack
 * used last; if that one has been deleted meanwhile, another one is opened.
 */
export function useShownVersion(latest: RefObject<Workbench>, workspace: PlanningWorkspace | undefined | null) {
  const attempt = useCallback(async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      return (await work()) !== false;
    } catch (cause) {
      latest.current.notify({ text: messageOf(cause), tone: 'problem' });
      return false;
    }
  }, []);
  /** Waits for what a change brings about only after it has been drawn, and tells whether it came. */
  const until = useCallback(async (isTrue: () => boolean) => {
    for (let looks = 0; looks < 60 && !isTrue(); looks++) await new Promise(done => setTimeout(done, 16));
    return isTrue();
  }, []);
  const isShown = useCallback((versionId: string) => latest.current.rack?.id === versionId, []);
  /** Waits until the workbench has this version with its modules locked or free. */
  const lockShown = useCallback(
    (versionId: string, locked: boolean) =>
      until(() => isShown(versionId) && latest.current.rack?.modulesLocked === locked),
    [until, isShown],
  );
  /** Ends looking at something else and waits until this version can be changed, which takes a render. If it cannot, the workbench says why. */
  const changeable = useCallback(
    async (versionId: string) => {
      const isReady = () => latest.current.canChange && isShown(versionId);
      latest.current.show(null);
      await until(isReady);
      if (!latest.current.canChange) await latest.current.rack?.change(current => current);
      return isReady();
    },
    [until, isShown],
  );
  /** Waits for changes of the open version that are still being saved, so that a copy has them. */
  const settle = useCallback(
    async (versionId: string | null) => {
      // With no rack in view nothing of one waits to be saved.
      if (versionId !== null && (await changeable(versionId))) await latest.current.rack!.change(current => current);
    },
    [changeable],
  );
  /** Puts a rack on the workbench. Another one than before arrives as a whole. */
  const show = useCallback(async (version: Pick<RackVersion, 'id'>) => {
    const rack = rackOfVersion(version.id),
      isOther = latest.current.rack?.id !== version.id,
      opened = await latest.current.openDocument(rack ? { rack } : null);
    if (!opened) return false;
    if (isOther) latest.current.camera({ to: 'rack' });
    return true;
  }, []);

  const checked = useRef(false);
  useEffect(() => {
    if (!workspace || checked.current) return;
    checked.current = true;
    const { rack } = latest.current,
      open = rack && workspace.versions.find(({ id }) => id === rack.id);
    if (open?.deletedAt) void show(instead(workspace, open));
  }, [workspace, show]);

  return { attempt, lockShown, changeable, settle, show };
}
export type ShownVersion = ReturnType<typeof useShownVersion>;
