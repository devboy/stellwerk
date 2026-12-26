import type { Project } from '../../generated/contracts';
import { counted } from '../../model/counted.ts';
import { capturePatch, clearPatch, countChangedSettings, placePatch, type PlacedPatch } from '../model/savedPatch';
import { addPatch, deletePatch, notePatch, renamePatch, replacePatch, restorePatch } from '../model/workspace';
import type { Planner } from '../usePlanner';
import type { PlannerContext } from './context';
import type { useLeftovers } from './useLeftovers';

type PatchActions = Pick<
  Planner,
  | 'savePatch'
  | 'updatePatch'
  | 'renamePatch'
  | 'notePatch'
  | 'removePatch'
  | 'restorePatch'
  | 'plugPatch'
  | 'clearCables'
>;

/** Everything that can be done with saved patches and the cables of the open rack. */
export function patchActions(
  { latest, store, workspace, openId, attempt, say, list, undoTo, changeable }: PlannerContext,
  project: Project,
  leftovers: ReturnType<typeof useLeftovers>,
): PatchActions {
  const patch = (id: string) => workspace.patches.find(item => item.id === id)!;
  return {
    savePatch: name =>
      attempt(async () => {
        await store.change(current => addPatch(current, `patch-${crypto.randomUUID()}`, name, capturePatch(project)));
        say(`Saved ${name}`);
      }),
    updatePatch: id =>
      attempt(async () => {
        const { name, patch: cables, modules } = patch(id);
        await store.change(current => replacePatch(current, id, capturePatch(project)));
        say(
          `${name} now has the cables of this rack`,
          () => void list(current => replacePatch(current, id, { patch: cables, modules })),
        );
      }),
    renamePatch: (id, name) => list(current => renamePatch(current, id, name)),
    notePatch: (id, note) => list(current => notePatch(current, id, note)),
    removePatch: id =>
      attempt(async () => {
        await store.change(current => deletePatch(current, id));
        say(`Deleted ${patch(id).name}`, () => void list(current => restorePatch(current, id)));
      }),
    restorePatch: id => list(current => restorePatch(current, id)),
    plugPatch: id =>
      attempt(async () => {
        const saved = patch(id);
        if (!(await changeable(openId))) return false;
        const seen: { placed?: PlacedPatch } = {};
        await latest.current.change(current => (seen.placed = placePatch(current, saved)).project, undefined, {
          title: `Opened patch ${saved.name}`,
        });
        const { placed } = seen;
        if (!placed) return false;
        const { missing } = placed,
          settings = countChangedSettings(project, placed.project);
        leftovers.note(placed, saved.name, openId, project);
        const facts = [
          `${saved.name} opened`,
          settings && counted(settings, 'setting') + ' changed',
          missing.length && counted(missing.length, 'cable') + ' left out',
        ]
          .filter(Boolean)
          .join(', ');
        say(facts, placed.project === project ? undefined : undoTo(openId, project));
        return true;
      }),
    clearCables: () =>
      attempt(async () => {
        leftovers.forget();
        return (
          (await changeable(openId)) && latest.current.change(clearPatch, undefined, { title: 'Took all cables out' })
        );
      }),
  };
}
