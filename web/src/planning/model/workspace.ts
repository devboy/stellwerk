import type { PlanningWorkspace, RackVersion, SavedPatch } from '../../generated/contracts.ts';
import type { PatchContent } from './savedPatch.ts';
import { freeName } from '../../model/names.ts';

/** The version whose content is the project file itself. It is always listed. */
export const RACK_ID = 'rack';

/**
 * Whose module library a new rack or an import starts from: that of the rack in view, or on a desk without one that of
 * the first rack, which is always kept.
 */
export const libraryRack = (inView: string | null): string => (inView === null ? RACK_ID : inView);

export const versions = ({ versions: all }: PlanningWorkspace): RackVersion[] =>
  all.filter(({ deletedAt }) => !deletedAt);
export const savedPatches = ({ patches }: PlanningWorkspace): SavedPatch[] =>
  patches.filter(({ deletedAt }) => !deletedAt);
export const deletedOnes = ({ versions: all, patches }: PlanningWorkspace) => ({
  versions: all.filter(({ deletedAt }) => deletedAt),
  patches: patches.filter(({ deletedAt }) => deletedAt),
});

const now = () => new Date().toISOString();
const without = <Item extends object, Key extends keyof Item>(item: Item, key: Key): Omit<Item, Key> => {
  const { [key]: _, ...rest } = item;
  return rest;
};
const changeItem = <Item extends { id: string }>(items: Item[], id: string, change: (item: Item) => Item) =>
  items.map(item => (item.id === id ? change(item) : item));

const changeVersion = (
  workspace: PlanningWorkspace,
  id: string,
  change: (version: RackVersion) => RackVersion,
): PlanningWorkspace => ({ ...workspace, versions: changeItem(workspace.versions, id, change) });
const changePatch = (
  workspace: PlanningWorkspace,
  id: string,
  change: (patch: SavedPatch) => SavedPatch,
): PlanningWorkspace => ({ ...workspace, patches: changeItem(workspace.patches, id, change) });

export const renameVersion = (workspace: PlanningWorkspace, id: string, name: string) =>
  changeVersion(workspace, id, version => ({ ...version, name }));
/** Makes a variation a rack of its own. */
export const detachVersion = (workspace: PlanningWorkspace, id: string) =>
  changeVersion(workspace, id, version => without(version, 'fromId'));
/** Marks them as deleted at the same moment, so that they can be brought back together. */
export function deleteVersions(workspace: PlanningWorkspace, ids: readonly string[]): PlanningWorkspace {
  const deletedAt = now();
  return ids.reduce((next, id) => changeVersion(next, id, version => ({ ...version, deletedAt })), workspace);
}
export const restoreVersions = (workspace: PlanningWorkspace, ids: readonly string[]) =>
  ids.reduce((next, id) => changeVersion(next, id, version => without(version, 'deletedAt')), workspace);

export const markRealRack = (workspace: PlanningWorkspace, versionId: string): PlanningWorkspace => ({
  ...workspace,
  realRack: { versionId, unlocked: false },
});
export const unmarkRealRack = (workspace: PlanningWorkspace): PlanningWorkspace => without(workspace, 'realRack');
export const unlockRealRack = (workspace: PlanningWorkspace, unlocked: boolean): PlanningWorkspace =>
  workspace.realRack ? { ...workspace, realRack: { versionId: workspace.realRack.versionId, unlocked } } : workspace;
export const isLocked = ({ realRack }: PlanningWorkspace, versionId: string) =>
  realRack?.versionId === versionId && !realRack.unlocked;

export function markSteps(
  workspace: PlanningWorkspace,
  versionId: string,
  keys: readonly string[],
  done: boolean,
): PlanningWorkspace {
  return changeVersion(workspace, versionId, version => {
    const others = (version.guideDone ?? []).filter(key => !keys.includes(key)),
      guideDone = done ? [...others, ...keys] : others;
    return guideDone.length ? { ...version, guideDone } : without(version, 'guideDone');
  });
}

export const addPatch = (
  workspace: PlanningWorkspace,
  id: string,
  name: string,
  content: PatchContent,
): PlanningWorkspace => ({
  ...workspace,
  patches: [...workspace.patches, { id, name, createdAt: now(), updatedAt: now(), ...content }],
});
export const replacePatch = (workspace: PlanningWorkspace, id: string, content: PatchContent) =>
  changePatch(workspace, id, patch => ({ ...patch, ...content, updatedAt: now() }));
export const renamePatch = (workspace: PlanningWorkspace, id: string, name: string) =>
  changePatch(workspace, id, patch => ({ ...patch, name }));
export const notePatch = (workspace: PlanningWorkspace, id: string, note: string) =>
  changePatch(workspace, id, patch => (note ? { ...patch, note } : without(patch, 'note')));
export const deletePatch = (workspace: PlanningWorkspace, id: string) =>
  changePatch(workspace, id, patch => ({ ...patch, deletedAt: now() }));
export const restorePatch = (workspace: PlanningWorkspace, id: string) =>
  changePatch(workspace, id, patch => without(patch, 'deletedAt'));

/** A name nothing else in this list has yet. */
export function freeAmong(wanted: string, others: readonly { name: string }[]): string {
  const used = new Set(others.map(({ name }) => name.toLowerCase()));
  return freeName(wanted, name => used.has(name.toLowerCase()));
}
