import type { Project } from '../../generated/contracts';
import { CASE_MODE } from '../../workbench/api';
import { sameBuild } from '../model/build';
import {
  deleteVersion,
  freeAmong,
  isLocked,
  markRealRack,
  markSteps,
  RACK_ID,
  renameVersion,
  restoreVersion,
  unlockRealRack,
  unmarkRealRack,
} from '../model/workspace';
import { loadVersionState } from '../store/planningClient';
import type { PlannerContext } from './context';
import type { Planner } from '../usePlanner';

type VersionActions = Pick<
  Planner,
  | 'openVersion'
  | 'startIdea'
  | 'newRack'
  | 'keepLinked'
  | 'keepCopy'
  | 'rename'
  | 'remove'
  | 'restore'
  | 'makeCurrent'
  | 'needsRebuilding'
  | 'acceptChange'
  | 'setLocked'
  | 'markDone'
>;

/** Everything that can be done with versions of the rack. `takeOver` is told of the two ways the rack may then be built. */
export function versionActions(
  context: PlannerContext,
  takeOver: (agreed: readonly Project[]) => void,
): VersionActions {
  const { latest, store, workspace, openId, attempt, say, list, undoTo, show, settle, changeable, lockShown } = context;
  const version = (id: string) => workspace.versions.find(item => item.id === id) ?? workspace.versions[0]!;
  /** Does something to the modules of the rack that was agreed to, also while they are locked. */
  const rebuildRack = async <Result>(work: () => Promise<Result>): Promise<Result> => {
    if (!isLocked(workspace, RACK_ID)) return work();
    await store.change(current => unlockRealRack(current, true));
    try {
      await lockShown(RACK_ID, false);
      return await work();
    } finally {
      await store.change(current => unlockRealRack(current, false));
    }
  };
  const openVersion = (id: string) =>
    attempt(async () => {
      // While another version is being opened, choosing this one means staying here.
      if (id === openId && latest.current.canChange) return true;
      return show(version(id));
    });

  return {
    openVersion,
    startIdea: (fromId, name) =>
      attempt(async () => {
        if (fromId === openId) await settle(openId);
        const id = await store.copy(fromId, name);
        return show({ id, name, createdAt: '' });
      }),
    newRack: name =>
      attempt(async () => {
        await settle(openId);
        const id = await store.empty(openId, name);
        if (!(await show({ id, name, createdAt: '' }))) return false;
        await lockShown(id, false);
        latest.current.openSheet(CASE_MODE);
        return true;
      }),
    keepLinked: (link, name) =>
      attempt(async () => {
        const wanted = freeAmong(name, workspace.versions),
          id = await store.adopt(link, wanted);
        if (!(await show({ id, name: wanted, createdAt: '' }))) return false;
        say(`${wanted} is yours now, under Versions`);
        return true;
      }),
    keepCopy: (fromId, name) =>
      attempt(async () => {
        if (fromId === openId) await settle(openId);
        await store.copy(fromId, name);
        say(`Kept a copy as ${name}`);
      }),
    rename: (id, name) =>
      attempt(async () => {
        await store.change(current => renameVersion(current, id, name));
        if (id === openId && id !== RACK_ID) await show({ ...version(id), name });
      }),
    remove: id =>
      attempt(async () => {
        if (id === RACK_ID) throw new Error(`${version(RACK_ID).name} stays. Try an idea if you want something else.`);
        if (workspace.realRack?.versionId === id)
          throw new Error('Its modules are locked. Unlock them before you delete it.');
        if (id === openId && !(await openVersion(RACK_ID))) return false;
        await store.change(current => deleteVersion(current, id));
        say(`Deleted ${version(id).name}`, () => void list(current => restoreVersion(current, id)));
      }),
    restore: id =>
      attempt(async () => {
        await store.change(current => restoreVersion(current, id));
        say(`${version(id).name} is back`);
      }),
    makeCurrent: id =>
      attempt(async () => {
        await settle(openId);
        const { project: wanted } = await loadVersionState(id);
        latest.current.openSheet(null);
        if (openId !== RACK_ID && !(await openVersion(RACK_ID))) return false;
        if (!(await changeable(RACK_ID))) return false;
        const kept = freeAmong(`${version(RACK_ID).name} before ${version(id).name}`, workspace.versions);
        await store.copy(RACK_ID, kept);
        const before = latest.current.project;
        const rebuilt = await rebuildRack(
          async () =>
            (await latest.current.change(() => wanted, undefined, {
              title: `Used ${version(id).name} as ${version(RACK_ID).name}`,
            })) && sameBuild((await loadVersionState(RACK_ID)).project, wanted),
        );
        if (!rebuilt) return false;
        takeOver([before, wanted]);
        say(
          `${version(RACK_ID).name} is now like ${version(id).name}. How it was is kept as ${kept}.`,
          undoTo(RACK_ID, before),
        );
      }),
    needsRebuilding: async id => {
      if (!isLocked(workspace, RACK_ID)) return false;
      await settle(openId);
      const [rack, wanted] = await Promise.all([loadVersionState(RACK_ID), loadVersionState(id)]);
      return !sameBuild(rack.project, wanted.project);
    },
    acceptChange: () =>
      attempt(async () => {
        await store.change(current => unlockRealRack(current, true));
        await store.change(current => unlockRealRack(current, false));
      }),
    setLocked: locked => {
      takeOver([]);
      return list(current => (locked ? markRealRack(current, openId) : unmarkRealRack(current)));
    },
    markDone: (versionId, keys, done) => list(current => markSteps(current, versionId, keys, done)),
  };
}
