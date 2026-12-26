import type { Project } from '../../generated/contracts.ts';
import { describeChange } from '../../model/changeSummary.ts';

/** One saved state of the open version. `text` says what led to it. */
export type HistoryState = { project: Project; text: string; current: boolean };

/** Everything undo and redo can reach, oldest first. The last of `future` is the next redo. */
export function historyStates(past: readonly Project[], present: Project, future: readonly Project[]): HistoryState[] {
  const states = [...past, present, ...future.toReversed()];
  return states.map((project, index) => {
    const before = states[index - 1];
    return {
      project,
      current: index === past.length,
      text: before ? (describeChange(before, project) ?? 'Changed a detail') : 'The oldest state kept',
    };
  });
}
