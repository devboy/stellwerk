import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { PlanningWorkspace, RackVersion } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api';
import { RACK_ID, versions } from '../model/workspace';
import { rackOfVersion } from '../store/planningClient';

const OPEN_KEY = 'stellwerk.openVersion';

/**
 * Which rack is on the workbench, and the waiting it takes to get there and to change it. The rack that was open
 * is opened again when the page is loaded anew, and another one if the first one is deleted.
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
    window.sessionStorage.setItem(OPEN_KEY, version.id);
    if (isOther) latest.current.camera({ to: 'rack' });
    return true;
  }, []);

  const restored = useRef(false);
  useEffect(() => {
    if (!workspace || restored.current) return;
    restored.current = true;
    const living = versions(workspace),
      find = (wanted: string | null) => living.find(({ id }) => id === wanted),
      last = find(window.sessionStorage.getItem(OPEN_KEY)) ?? find(RACK_ID) ?? living[0];
    if (last && last.id !== RACK_ID) void show(last);
  }, [workspace, show]);

  return { attempt, lockShown, changeable, settle, show };
}
export type ShownVersion = ReturnType<typeof useShownVersion>;
