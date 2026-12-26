import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { PlanningWorkspace, RackVersion } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api';
import { instead } from '../model/racks';
import { RACK_ID } from '../model/workspace';
import { rackOfVersion } from '../store/planningClient';

/**
 * Which rack is on the workbench, and the waiting it takes to get there and to change it. The page loads with the rack
 * used last; if that one has been deleted meanwhile, another one is opened.
 */
export function useShownVersion(latest: RefObject<Workbench>, workspace: PlanningWorkspace | undefined | null) {
  const attempt = useCallback(async (work: () => Promise<unknown>): Promise<boolean> => {
    try {
      return (await work()) !== false;
    } catch (cause) {
      latest.current.notify({ text: cause instanceof Error ? cause.message : String(cause), tone: 'problem' });
      return false;
    }
  }, []);
  /** Waits for what a change brings about only after it has been drawn, and tells whether it came. */
  const until = useCallback(async (isTrue: () => boolean) => {
    for (let looks = 0; looks < 60 && !isTrue(); looks++) await new Promise(done => setTimeout(done, 16));
    return isTrue();
  }, []);
  const isShown = useCallback((versionId: string) => latest.current.document?.rack === rackOfVersion(versionId), []);
  /** Waits until the workbench has this version with its modules locked or free. */
  const lockShown = useCallback(
    (versionId: string, locked: boolean) => until(() => isShown(versionId) && latest.current.modulesLocked === locked),
    [until, isShown],
  );
  /** Ends looking at something else and waits until this version can be changed, which takes a render. If it cannot, the workbench says why. */
  const changeable = useCallback(
    async (versionId: string) => {
      const isReady = () => latest.current.canChange && isShown(versionId);
      latest.current.show(null);
      await until(isReady);
      if (!latest.current.canChange) await latest.current.change(current => current);
      return isReady();
    },
    [until, isShown],
  );
  /** Waits for changes of the open version that are still being saved, so that a copy has them. */
  const settle = useCallback(
    async (versionId: string) => {
      if (await changeable(versionId)) await latest.current.change(current => current);
    },
    [changeable],
  );
  /** Puts a rack on the workbench. Another one than before arrives as a whole. */
  const show = useCallback(async (version: RackVersion) => {
    const rack = rackOfVersion(version.id),
      isOther = latest.current.document?.rack !== rack,
      opened = await latest.current.openDocument(rack ? { rack, name: version.name } : null);
    if (!opened) return false;
    if (isOther) latest.current.camera({ to: 'rack' });
    return true;
  }, []);

  const checked = useRef(false);
  useEffect(() => {
    if (!workspace || checked.current) return;
    checked.current = true;
    const { document } = latest.current,
      open = workspace.versions.find(({ id }) => id === (document?.rack ?? RACK_ID))!;
    // Also a rack that was renamed since is opened again, under its new name.
    const wanted = open.deletedAt ? instead(workspace, open) : open;
    if (wanted !== open || (document && document.name !== open.name)) void show(wanted);
  }, [workspace, show]);

  return { attempt, lockShown, changeable, settle, show };
}
export type ShownVersion = ReturnType<typeof useShownVersion>;
