import type { Project } from '../../generated/contracts.ts';
import { cablesAt } from '../../model/desk/around.ts';
import { withoutCables } from '../../model/desk/cableTags.ts';
import { counted } from '../../model/counted.ts';
import type { RackInView } from '../../workbench/api.ts';
import { capturePatch, clearPatch, countChangedSettings, placePatch, type PlacedPatch } from '../model/savedPatch.ts';
import { addPatch, deletePatch, notePatch, renamePatch, replacePatch, restorePatch } from '../model/workspace.ts';
import type { Planner } from '../usePlanner.ts';
import type { PlannerContext } from './context.ts';
import type { useLeftovers } from './useLeftovers.ts';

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

/** Everything that can be done with saved patches and the cables of the open rack. Without one only the list changes. */
export function patchActions(
  { latest, store, workspace, openId, attempt, say, list, undoTo, changeable }: PlannerContext,
  rack: RackInView | null,
  leftovers: ReturnType<typeof useLeftovers>,
): PatchActions {
  const patch = (id: string) => workspace.patches.find(item => item.id === id)!;
  return {
    savePatch: name =>
      attempt(async () => {
        if (!rack) return false;
        await store.change(current =>
          addPatch(current, `patch-${crypto.randomUUID()}`, name, capturePatch(rack.project, rack.around)),
        );
        say(`Saved ${name}`);
      }),
    updatePatch: id =>
      attempt(async () => {
        if (!rack) return false;
        const { name, patch: cables, modules, away } = patch(id);
        await store.change(current => replacePatch(current, id, capturePatch(rack.project, rack.around)));
        say(
          `${name} now has the cables of this rack`,
          () => void list(current => replacePatch(current, id, { patch: cables, modules, away })),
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
        if (!rack || openId === null || !(await changeable(openId))) return false;
        const title = `Opened patch ${saved.name}`,
          { around, project: now, change } = latest.current.rack!;
        const seen: { placed?: PlacedPatch } = {};
        const plugged = (current: Project) => (seen.placed = placePatch(current, saved, around)).project;
        // What the desk has to change is one step with the rack's part.
        const desk = placePatch(now, saved, around);
        if (desk.ops.length) {
          seen.placed = desk;
          const changesRack = desk.project !== now;
          if (!(await latest.current.changeCables(changesRack ? plugged : null, desk.ops, title))) return false;
        } else await change(plugged, undefined, { title });
        const { placed } = seen;
        if (!placed) return false;
        const { missing } = placed,
          settings = countChangedSettings(rack.project, placed.project);
        leftovers.note(placed, saved.name, openId, rack.project);
        const facts = [
          `${saved.name} opened`,
          settings && counted(settings, 'setting') + ' changed',
          missing.length && counted(missing.length, 'cable') + ' left out',
        ]
          .filter(Boolean)
          .join(', ');
        say(
          facts,
          placed.ops.length
            ? () => latest.current.undo()
            : placed.project === rack.project
              ? undefined
              : undoTo(openId, rack.project),
        );
        return true;
      }),
    clearCables: () =>
      attempt(async () => {
        leftovers.forget();
        if (openId === null || !(await changeable(openId))) return false;
        const title = 'Took all cables out',
          { around, project, change } = latest.current.rack!,
          { ops } = withoutCables(around, new Set(cablesAt(around).map(({ id }) => id)));
        if (!ops.length) return change(clearPatch, undefined, { title });
        const hasRackCables = clearPatch(project) !== project;
        return latest.current.changeCables(hasRackCables ? clearPatch : null, ops, title);
      }),
  };
}
