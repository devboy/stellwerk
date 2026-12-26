import type { TogetherStep } from '../client/desk/racks.ts';
import type { Desk, DeskOp, Project } from '../generated/contracts.ts';
import { deskOfOne } from '../model/desk/ownDesk.ts';
import { speakerStep } from '../model/desk/speakers.ts';
import { moduleIds, type Selection } from '../model/selection.ts';
import type { Action, Workbench } from '../workbench/api.ts';

type Options = {
  project: Project | undefined;
  desk: Desk | null;
  rack: string;
  rackName: string;
  selection: Selection;
  focusedId: string | null;
  /** Nothing is in the hand and the rack can be changed. */
  available: boolean;
  camera: Workbench['camera'];
  notify: Workbench['notify'];
  changeTogether(step: TogetherStep): Promise<boolean>;
};

/** "Use the speakers" for a chosen stereo monitor of the rack at hand. */
export function useSpeakerStep(options: Options): Action[] {
  const { project, desk, rack, rackName, selection, focusedId, available, camera, notify } = options;

  const stepFor = (ids: readonly string[]) => {
    if (!available || !project) return null;
    const stands = desk?.things.find(thing => thing.rack === rack),
      // The rack at hand goes by its own id until it stands on a desk.
      thing = stands?.id ?? rack;
    const step = speakerStep(project, ids, { thing, cables: desk?.cables ?? [] }, () => crypto.randomUUID());
    if (!step) return null;
    const ops: DeskOp[] = stands ? step.ops : [{ put: { thing: deskOfOne(rack).things[0]! } }, ...step.ops];
    return async () => {
      const done = await options.changeTogether({
        desk: desk?.id ?? { ownOf: rack },
        title: 'Used the speakers instead of the stereo monitor',
        ops,
        members: [rack, ...(desk?.things.flatMap(other => other.rack ?? []) ?? [])],
        racks: [{ id: rack, name: rackName, change: step.rack, arrived: [] }],
      });
      if (!done) return;
      camera({ to: 'desk' });
      if (step.untagged.length)
        notify({
          text: `Only cables in the rack have tags: ${step.untagged.join(', ')} no longer lead to the speakers`,
        });
    };
  };

  const run = stepFor(focusedId ? [focusedId] : moduleIds(selection));
  return run
    ? [
        {
          id: 'module.use-speakers',
          title: 'Use the speakers',
          words: 'stereo monitor replace',
          group: 'Modules',
          hint: { label: 'Use the speakers', rank: 1.5 },
          run: () => void run(),
        },
      ]
    : [];
}
