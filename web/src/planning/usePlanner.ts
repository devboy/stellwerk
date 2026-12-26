import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PlanningWorkspace, Project, RackVersion, SavedPatch } from '../generated/contracts';
import type { Workbench } from '../workbench/api';
import { isOpenPatch, type PlacedPatch } from './model/savedPatch';
import { isLocked, RACK_ID, savedPatches } from './model/workspace';
import { sameBuild } from './model/build';
import { plannerContext } from './planner/context';
import { patchActions } from './planner/patchActions';
import { useDeletedElsewhere } from './planner/useDeletedElsewhere';
import { useLeftovers } from './planner/useLeftovers';
import { useShownVersion } from './planner/useShownVersion';
import { versionActions } from './planner/versionActions';
import { rackOfVersion } from './store/planningClient';
import { useOutsideChange } from './store/useOutsideChange';
import { usePlanningWorkspace } from './store/usePlanningWorkspace';

/** What could not be placed when a patch was opened. */
export type Leftovers = Omit<PlacedPatch, 'project'> & { patchName: string };

/** Everything that can be done with versions and saved patches, in words the sheets and keys share. */
export type Planner = {
  workbench: Workbench;
  workspace: PlanningWorkspace;
  versions: readonly RackVersion[];
  patches: readonly SavedPatch[];
  open: RackVersion;
  locked: boolean;
  /** Whether a locked rack may go from one state to the other. */
  allowsWhileLocked(before: Project, after: Project): boolean;
  /** What another program did to the real rack while it was locked, or null. */
  changedOutside: string | null;
  openVersion(id: string): Promise<boolean>;
  startIdea(fromId: string, name: string): Promise<boolean>;
  keepCopy(fromId: string, name: string): Promise<boolean>;
  /** Starts an empty rack with the same module library and opens case mode, to choose its case. */
  newRack(name: string): Promise<boolean>;
  rename(id: string, name: string): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  restore(id: string): Promise<boolean>;
  /** Rebuilds the rack itself like this version, and keeps how it was as a version. */
  makeCurrent(id: string): Promise<boolean>;
  /** Whether the modules of the rack are locked and it would have to be built differently first. */
  needsRebuilding(id: string): Promise<boolean>;
  /** Locks the modules of the open version in place, or lets them move again. */
  setLocked(locked: boolean): Promise<boolean>;
  /** Takes what another program did to the real rack as right. */
  acceptChange(): Promise<boolean>;
  markDone(versionId: string, keys: readonly string[], done: boolean): Promise<boolean>;

  /** The saved patch that is plugged in right now, if it is exactly one of them. */
  openPatch: SavedPatch | null;
  unsavedCables: boolean;
  savePatch(name: string): Promise<boolean>;
  updatePatch(id: string): Promise<boolean>;
  renamePatch(id: string, name: string): Promise<boolean>;
  notePatch(id: string, note: string): Promise<boolean>;
  removePatch(id: string): Promise<boolean>;
  restorePatch(id: string): Promise<boolean>;
  plugPatch(id: string): Promise<boolean>;
  clearCables(): Promise<boolean>;
  leftovers: Leftovers | null;
  forgetLeftovers(): void;
  /** Keeps the rack of a share link as a version of its own and opens it. */
  keepLinked(link: string, name: string): Promise<boolean>;
};
export type PlannerState = { planner: Planner | null; problem: string | null; retry(): void; restore(): void };

export function usePlanner(workbench: Workbench): PlannerState {
  const store = usePlanningWorkspace(),
    { workspace } = store,
    { document, project } = workbench;
  const latest = useRef(workbench);
  latest.current = workbench;
  const openId = workspace?.versions.find(({ id }) => rackOfVersion(id) === document?.rack)?.id ?? RACK_ID;
  const shown = useShownVersion(latest, workspace);
  const leftovers = useLeftovers(openId, project);

  /** The two ways the rack is meant to be built after an idea was taken over: undo and redo go between them, also while it is locked. */
  const [takenOver, setTakenOver] = useState<readonly Project[]>([]);
  const allowsWhileLocked = useCallback(
    (before: Project, after: Project) => sameBuild(before, after) || takenOver.some(agreed => sameBuild(agreed, after)),
    [takenOver],
  );

  // Another window may have changed the list meanwhile.
  useEffect(() => {
    void store.refresh();
  }, [workbench.sheet, openId]);
  useDeletedElsewhere(latest, store, workspace, openId, shown.attempt);
  const changedOutside = useOutsideChange(workspace?.realRack);
  const openPatch = useMemo(
    () => workspace && (savedPatches(workspace).findLast(saved => isOpenPatch(project, saved)) ?? null),
    [workspace, project],
  );

  const createPlanner = (): Planner | null => {
    if (!workspace) return null;
    const context = plannerContext({ ...shown, latest, store, workspace, openId });
    const versions = workspace.versions.filter(({ id, deletedAt }) => !deletedAt || id === openId);
    return {
      workbench,
      workspace,
      versions,
      patches: savedPatches(workspace),
      open: workspace.versions.find(item => item.id === openId) ?? workspace.versions[0]!,
      locked: isLocked(workspace, openId),
      allowsWhileLocked,
      changedOutside,
      openPatch: openPatch ?? null,
      unsavedCables: project.patch.connections.length > 0 && !openPatch,
      leftovers: leftovers.found,
      forgetLeftovers: leftovers.forget,
      ...versionActions(context, setTakenOver),
      ...patchActions(context, project, leftovers),
    };
  };

  return {
    planner: createPlanner(),
    problem: store.problem,
    retry: () => void store.refresh(),
    restore: () => void store.restore(),
  };
}
