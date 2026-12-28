import type { RefObject } from 'react';
import type { PlanningWorkspace } from '../../generated/contracts';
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
  say(text: string, undo?: () => unknown): void;
  /** One change of the stored list. */
  list(work: (current: PlanningWorkspace) => PlanningWorkspace): Promise<boolean>;
  /**
   * Gives what takes back the step so named, which is what was just done, and nothing else once there are others. The
   * name is asked for where the step did not say it; nobody waits for the answer before it is needed.
   */
  undoing(step: number | null | Promise<number | null>): () => Promise<boolean>;
};

export function plannerContext(base: Omit<PlannerContext, 'say' | 'list' | 'undoing'>): PlannerContext {
  const { latest, store, attempt, changeable } = base;
  return {
    ...base,
    say: (text, undo) =>
      latest.current.notify({ text, ofOwnRacks: true, action: undo && { label: 'Undo', run: () => void undo() } }),
    list: work => attempt(() => store.change(work)),
    undoing: step => () =>
      attempt(async () => {
        // Something else may be looked at meanwhile, which changing the rack in view puts away.
        const rack = latest.current.rack?.id;
        if (rack !== undefined && !(await changeable(rack))) return false;
        return latest.current.undoStep(await step);
      }),
  };
}
