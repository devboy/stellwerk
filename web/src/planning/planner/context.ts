import type { RefObject } from 'react';
import type { PlanningWorkspace, Project } from '../../generated/contracts';
import type { Workbench } from '../../workbench/api';
import type { usePlanningWorkspace } from '../store/usePlanningWorkspace';
import type { ShownVersion } from './useShownVersion';

/** What the actions on racks and patches are made of: the workbench as it is now, the stored list, and how to say things. */
export type PlannerContext = ShownVersion & {
  latest: RefObject<Workbench>;
  store: ReturnType<typeof usePlanningWorkspace>;
  workspace: PlanningWorkspace;
  /** The rack on the workbench, or null while none is in view. */
  openId: string | null;
  say(text: string, undo?: () => void): void;
  /** One change of the stored list. */
  list(work: (current: PlanningWorkspace) => PlanningWorkspace): Promise<boolean>;
  /** Takes back the one change that was made from this state, and nothing else once there are others. */
  undoTo(versionId: string, before: Project): () => void;
};

export function plannerContext(base: Omit<PlannerContext, 'say' | 'list' | 'undoTo'>): PlannerContext {
  const { latest, store, attempt, changeable } = base;
  return {
    ...base,
    say: (text, undo) =>
      latest.current.notify({ text, ofOwnRacks: true, action: undo && { label: 'Undo', run: undo } }),
    list: work => attempt(() => store.change(work)),
    undoTo: (versionId, before) => () =>
      void attempt(async () => {
        if (!(await changeable(versionId))) return;
        if (latest.current.rack?.history.past.at(-1) !== before)
          throw new Error('This is not the last change any more');
        latest.current.undo();
      }),
  };
}
