import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Case,
  Choice,
  FileContent,
  LinkedTable,
  PlanningWorkspace,
  Project,
  RackVersion,
  SavedPatch,
} from '../generated/contracts';
import type { Workbench } from '../workbench/api';
import { hasUnsavedCables, openPatchOf, type PlacedPatch } from './model/savedPatch';
import { isLocked, savedPatches } from './model/workspace';
import { sameBuild } from './model/build';
import { rackFamilies, type RackFamily } from './model/racks';
import { plannerContext } from './planner/context';
import { deskFileActions } from './planner/deskActions';
import type { DeskArrival, RackChoice } from './model/deskArrival';
import { patchActions } from './planner/patchActions';
import { useDeletedElsewhere } from './planner/useDeletedElsewhere';
import { useLeftovers } from './planner/useLeftovers';
import { useShownVersion } from './planner/useShownVersion';
import { rackActions } from './planner/rackActions';
import { useOutsideChange } from './store/useOutsideChange';
import { usePlanningWorkspace } from './store/usePlanningWorkspace';

/** What could not be placed when a patch was opened. */
export type Leftovers = Omit<PlacedPatch, 'project' | 'ops'> & { patchName: string };

/** Everything that can be done with racks and saved patches, in words the sheets and keys share. */
export type Planner = {
  workbench: Workbench;
  workspace: PlanningWorkspace;
  /** Every rack and variation; the open one also if it has just been deleted. */
  versions: readonly RackVersion[];
  families: readonly RackFamily[];
  patches: readonly SavedPatch[];
  /** The rack on the workbench as listed, or null while none is in view. */
  open: RackVersion | null;
  locked: boolean;
  /** The rack whose modules are locked in place, wherever one is, by the id of its document. */
  heldRack: { rack: string; name: string } | null;
  /** Whether a locked rack may go from one state to the other. */
  allowsWhileLocked(before: Project, after: Project): boolean;
  /** What another program did to the real rack while it was locked, or null. */
  changedOutside: string | null;
  openRack(id: string): Promise<boolean>;
  /** Opens a copy of this as a new variation, and gives back its id. */
  duplicate(id: string): Promise<string | null>;
  /** Starts an empty rack in this case, with the module library of the open one. */
  newRack(name: string, inCase: Case): Promise<string | null>;
  /** Starts a rack with the modules of a ModularGrid file in this case. */
  importRack(name: string, inCase: Case, csv: string, choices: Record<string, Choice>): Promise<string | null>;
  /** Adds the rack of a project file and opens it, and gives it back as listed. */
  addFile(file: File): Promise<RackVersion | null>;
  /** Saves a desk with its racks as a file for somebody else. */
  saveDeskFile(desk: string, called?: string): Promise<boolean>;
  /**
   * Opens a desk from a file: its racks come in or are taken as chosen, and the desk is made or changed, all as one
   * step of Undo.
   */
  openDesk(arrival: DeskArrival, choices: ReadonlyMap<string, RackChoice>, takesDesk: boolean): Promise<boolean>;
  /** Adds an example with all its racks and shows it; Undo takes them out again. */
  addExample(arrival: DeskArrival, title: string): Promise<boolean>;
  /** Saves this rack as a file for somebody else. */
  saveRackFile(called?: string): Promise<boolean>;
  /** Adds the rack of a .stellwerk file, on its own or as a variation of the target, and opens it. */
  receiveFile(file: File, as: 'new' | 'variation', target: string): Promise<boolean>;
  /** Opens the rack that has what is in this file already. */
  showKnown(file: File, target: string): Promise<boolean>;
  /**
   * Makes a rack what the file has, as one change that Undo takes back. `seen` is the rack as it was shown; `spare` the
   * rack the file had come in as, which goes then.
   */
  takeFile(file: File, found: FileContent, seen: Project, spare?: string): Promise<boolean>;
  /** Keeps the rack of a share link as a rack of its own and opens it. */
  keepLinked(link: string, name: string): Promise<boolean>;
  /** Takes the desk of a link over, with all its racks, as one's own. */
  keepLinkedDesk(link: string, table: LinkedTable): Promise<boolean>;
  rename(id: string, name: string): Promise<boolean>;
  /** Deletes a variation, or a rack with its variations. It can be brought back. */
  remove(id: string): Promise<boolean>;
  restore(ids: readonly string[]): Promise<boolean>;
  /** Makes a variation a rack of its own. */
  detach(id: string): Promise<boolean>;
  /** Rebuilds one rack like another, and keeps how it was as a variation of it. */
  makeLike(targetId: string, sourceId: string): Promise<boolean>;
  /** Whether the modules of the rack are locked and it would have to be built differently first. */
  needsRebuilding(targetId: string, sourceId: string): Promise<boolean>;
  /** Locks the modules of the open rack in place, or lets them move again. */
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
};
export type PlannerState = { planner: Planner | null; problem: string | null; retry(): void; restore(): void };

/** A version and its document go by the same id. */
function heldRack(workspace: PlanningWorkspace) {
  const held = workspace.versions.find(({ id }) => isLocked(workspace, id));
  return held ? { rack: held.id, name: held.name } : null;
}

export function usePlanner(workbench: Workbench): PlannerState {
  const store = usePlanningWorkspace(),
    { workspace } = store,
    { rack } = workbench;
  const latest = useRef(workbench);
  latest.current = workbench;
  const openId = rack?.id ?? null;
  const shown = useShownVersion(latest, workspace);
  const leftovers = useLeftovers(openId, rack?.project);

  /** The two ways the rack is meant to be built after one rack was made like another: undo and redo go between them, also while it is locked. */
  const [takenOver, setTakenOver] = useState<readonly Project[]>([]);
  const allowsWhileLocked = useCallback(
    (before: Project, after: Project) => sameBuild(before, after) || takenOver.some(agreed => sameBuild(agreed, after)),
    [takenOver],
  );

  // Another window may have changed the list meanwhile.
  useEffect(() => {
    void store.refresh();
  }, [workbench.sheet, openId]);
  useDeletedElsewhere(latest, store, workspace, workbench.deletedElsewhere, shown.attempt);
  const changedOutside = useOutsideChange(workspace?.realRack);
  const openPatch = useMemo(
    () => workspace && rack && openPatchOf(rack.project, savedPatches(workspace), rack.around),
    [workspace, rack?.project, rack?.around],
  );

  const createPlanner = (): Planner | null => {
    if (!workspace) return null;
    const context = plannerContext({ ...shown, latest, store, workspace, openId });
    const versions = workspace.versions.filter(({ id, deletedAt }) => !deletedAt || id === openId);
    return {
      workbench,
      workspace,
      versions,
      families: rackFamilies(workspace),
      patches: savedPatches(workspace),
      open: openId === null ? null : (workspace.versions.find(item => item.id === openId) ?? workspace.versions[0]!),
      locked: openId !== null && isLocked(workspace, openId),
      heldRack: heldRack(workspace),
      allowsWhileLocked,
      changedOutside,
      openPatch: openPatch ?? null,
      unsavedCables: !!rack && hasUnsavedCables(rack.project, openPatch ?? null, rack.around),
      leftovers: leftovers.found,
      forgetLeftovers: leftovers.forget,
      ...rackActions(context, setTakenOver),
      ...deskFileActions(context),
      ...patchActions(context, rack, leftovers),
    };
  };

  return {
    planner: createPlanner(),
    problem: store.problem,
    retry: () => void store.refresh(),
    restore: () => void store.restore(),
  };
}
