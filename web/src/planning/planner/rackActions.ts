import { backend } from '../../backend/index.ts';
import { asHere, deskOps } from '../../model/desk/arrival.ts';
import { pageDesks } from '../../client/store/pageDesks.ts';
import { ownDeskId } from '../../model/desk/ownDesk.ts';
import type { Project, RackVersion } from '../../generated/contracts.ts';
import { sameContent } from '../../model/preserveProjectReferences.ts';
import { counted } from '../../model/counted.ts';
import { download } from '../../workbench/fileActions.ts';
import { sameBuild } from '../model/build.ts';
import { besideDeleted, canDelete, duplicateName, goesWith } from '../model/racks.ts';
import {
  deleteVersions,
  detachVersion,
  freeAmong,
  isLocked,
  libraryRack,
  markRealRack,
  markSteps,
  renameVersion,
  restoreVersions,
  RACK_ID,
  unlockRealRack,
  unmarkRealRack,
  versions,
} from '../model/workspace.ts';
import { loadVersionStateNow, noteFile, rackOfVersion, restateRack } from '../store/planningClient.ts';
import type { PlannerContext } from './context.ts';
import type { Planner } from '../usePlanner.ts';

type RackActions = Pick<
  Planner,
  | 'openRack'
  | 'duplicate'
  | 'newRack'
  | 'importRack'
  | 'addFile'
  | 'saveRackFile'
  | 'receiveFile'
  | 'showKnown'
  | 'takeFile'
  | 'keepLinked'
  | 'keepLinkedDesk'
  | 'rename'
  | 'remove'
  | 'restore'
  | 'detach'
  | 'makeLike'
  | 'needsRebuilding'
  | 'acceptChange'
  | 'setLocked'
  | 'markDone'
>;

/** Everything that can be done with racks and variations. `takeOver` is told of the two ways a rack may then be built. */
export function rackActions(context: PlannerContext, takeOver: (agreed: readonly Project[]) => void): RackActions {
  const { latest, store, workspace, openId, attempt, say, list, undoTo, show, settle, changeable, lockShown } = context;
  const version = (id: string) => workspace.versions.find(item => item.id === id) ?? workspace.versions[0]!;
  const freeName = (wanted: string) => freeAmong(wanted, versions(workspace));
  /** Does something to the modules of a rack that was agreed to, also while they are locked. */
  const rebuild = async <Result>(id: string, work: () => Promise<Result>): Promise<Result> => {
    if (!isLocked(workspace, id)) return work();
    await store.change(current => unlockRealRack(current, true));
    try {
      await lockShown(id, false);
      return await work();
    } finally {
      await store.change(current => unlockRealRack(current, false));
    }
  };
  const openRack = (id: string) =>
    attempt(async () => {
      // While another rack is being opened, choosing this one means staying here.
      if (id === openId && latest.current.canChange) return true;
      return show(version(id));
    });

  return {
    openRack,
    duplicate: async id => {
      let made: string | null = null;
      await attempt(async () => {
        if (id === openId) await settle(openId);
        const name = duplicateName(version(id).name, versions(workspace)),
          copy = await store.copy(id, name);
        if (await show({ id: copy })) made = copy;
      });
      return made;
    },
    newRack: async (name, inCase) => {
      let made: string | null = null;
      await attempt(async () => {
        await settle(openId);
        const id = await store.empty(libraryRack(openId), name, inCase);
        if (!(await show({ id }))) return false;
        made = id;
        return true;
      });
      return made;
    },
    importRack: async (name, inCase, csv, choices) => {
      let made: string | null = null;
      await attempt(async () => {
        await settle(openId);
        const id = await store.imported(libraryRack(openId), name, inCase, csv, choices);
        if (!(await show({ id }))) return false;
        made = id;
        return true;
      });
      return made;
    },
    addFile: async file => {
      let made: RackVersion | null = null;
      await attempt(async () => {
        await settle(openId);
        const added = await store.addFile(await file.text());
        if (!(await show(added))) return false;
        made = added;
        say(`${added.name} is in your racks`);
        return true;
      });
      return made;
    },
    saveRackFile: called =>
      attempt(async () => {
        if (openId === null) return false;
        await settle(openId);
        const name = download(await backend().saveRackFile({ rack: rackOfVersion(openId) }), called);
        say(`${version(openId).name} is in ${name}`);
      }),
    receiveFile: (file, as, target) =>
      attempt(async () => {
        await settle(openId);
        const added = await store.receive(file, as, target);
        if (!(await show(added))) return false;
        say(
          as === 'new'
            ? `${added.name} is in your racks`
            : `${added.name} is a variation of ${version(target).name} now`,
        );
        return true;
      }),
    showKnown: (file, target) =>
      attempt(async () => {
        await noteFile(file, target);
        if (!(await openRack(target))) return false;
        say(`You have this already, as ${version(target).name}`);
        return true;
      }),
    takeFile: (file, found, seen, spare) =>
      attempt(async () => {
        const id = found.target!,
          target = version(id).name;
        if (!(await openRack(id)) || !(await changeable(id))) return false;
        const before = latest.current.rack!.project;
        if (!sameContent(before, seen)) throw new Error(`${target} has changed meanwhile. Open the file once more.`);
        // A project file doesn't say which rack it is, so there is nothing to note.
        const arrived = spare ? [] : await noteFile(file, id);
        const about = { title: `Took the newer ${target}`, arrived };
        if (!(await latest.current.rack!.change(() => found.taken!, undefined, about))) {
          await restateRack(id, arrived, false);
          return false;
        }
        if (spare) await store.change(current => deleteVersions(current, [spare]));
        const undo = undoTo(id, before);
        say(`${target} is now as in the file`, () => {
          if (spare) void list(current => restoreVersions(current, [spare]));
          undo();
        });
        return true;
      }),
    keepLinked: (link, name) =>
      attempt(async () => {
        const wanted = freeName(name),
          id = await store.adopt(link, wanted);
        if (!(await show({ id }))) return false;
        say(`${wanted} is in your racks now`);
        return true;
      }),
    keepLinkedDesk: (link, { desk, racks }) =>
      attempt(async () => {
        const here = new Map<string, string>(),
          others = [...versions(workspace)];
        for (const { rack: member } of desk.things) {
          if (!member) continue;
          const name = freeAmong(racks[member]!.name, others);
          here.set(member, await store.adopt(link, name, member));
          others.push({ id: here.get(member)!, name, createdAt: '' });
        }
        const [first] = here.values();
        // A desk that arrives keeps no id of its own: the first desk of everybody is called alike.
        const own = first === undefined ? crypto.randomUUID() : ownDeskId(first, []);
        await pageDesks.bringDesk(asHere(desk, null, own, member => here.get(member)!));
        const shown = first === undefined ? latest.current.openDesk(own) : show(others.find(({ id }) => id === first)!);
        if (!(await shown)) return false;
        say('The desk is yours now');
        return true;
      }),
    rename: (id, name) =>
      attempt(async () => {
        await store.change(current => renameVersion(current, id, name));
      }),
    remove: id =>
      attempt(async () => {
        if (!canDelete(workspace, id))
          throw new Error('This is your only rack. Start another one before you delete it.');
        const ids = goesWith(workspace, id).map(item => item.id),
          inView = openId !== null && ids.includes(openId),
          desk = latest.current.desk,
          devices = desk?.things.filter(thing => thing.gear).length ?? 0,
          // The rack in view is the last one of a desk with devices: that desk stays, without it.
          stays = inView && devices > 0 && desk!.things.every(({ rack }) => !rack || ids.includes(rack));
        if (stays) {
          const off = desk!.things.flatMap(thing => (thing.rack ? [{ takeAway: { thing: thing.id } }] : []));
          if (!(await latest.current.changeCables(null, off, `Took ${version(id).name} off the desk`))) return false;
        } else if (inView && !(await openRack(besideDeleted(workspace, id).id))) return false;
        await store.change(current => deleteVersions(current, ids));
        latest.current.deletedRacks(ids, stays ? desk!.id : undefined);
        const left = stays ? `. Its desk stays, with ${counted(devices, 'device')}` : '';
        say(`Deleted ${version(id).name}${left}`, () => latest.current.undo());
      }),
    restore: ids =>
      attempt(async () => {
        await store.change(current => restoreVersions(current, ids));
        say(`${version(ids[0]!).name} is back`);
      }),
    detach: id =>
      attempt(async () => {
        await store.change(current => detachVersion(current, id));
        say(`${version(id).name} is a rack of its own now`);
      }),
    makeLike: (targetId, sourceId) =>
      attempt(async () => {
        await settle(openId);
        const { project: wanted } = await loadVersionStateNow(sourceId);
        latest.current.openSheet(null);
        if (!(await openRack(targetId)) || !(await changeable(targetId))) return false;
        const target = version(targetId).name,
          source = version(sourceId).name,
          kept = freeName(`${target} before ${source}`);
        await store.copy(targetId, kept);
        const before = latest.current.rack!.project;
        const rebuilt = await rebuild(
          targetId,
          async () =>
            (await latest.current.rack!.change(() => wanted, undefined, { title: `Made ${target} like ${source}` })) &&
            sameBuild((await loadVersionStateNow(targetId)).project, wanted),
        );
        if (!rebuilt) return false;
        takeOver([before, wanted]);
        say(`${target} is now like ${source}. How it was is kept as ${kept}.`, undoTo(targetId, before));
      }),
    needsRebuilding: async (targetId, sourceId) => {
      if (!isLocked(workspace, targetId)) return false;
      await settle(openId);
      const [target, source] = await Promise.all([loadVersionStateNow(targetId), loadVersionStateNow(sourceId)]);
      return !sameBuild(target.project, source.project);
    },
    acceptChange: () =>
      attempt(async () => {
        await store.change(current => unlockRealRack(current, true));
        await store.change(current => unlockRealRack(current, false));
      }),
    setLocked: async locked => {
      if (openId === null) return false;
      takeOver([]);
      const other = workspace.realRack?.versionId;
      const saved = await list(current => (locked ? markRealRack(current, openId) : unmarkRealRack(current)));
      // Only one rack is locked at a time, so the other one has just come free.
      if (saved && locked && other && other !== openId)
        say(`Locked here. The modules of ${version(other).name} can move again.`);
      return saved;
    },
    markDone: (versionId, keys, done) => list(current => markSteps(current, versionId, keys, done)),
  };
}
