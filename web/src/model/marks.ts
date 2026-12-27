import type { LinkedTable, Project } from '../generated/contracts.ts';

// How a project that is only being looked at is said to the views.

/** Something that stands out in a project that is only being looked at. */
export type RackMark = { kind: 'added' | 'removed' | 'moved' } & (
  { rowId: string; xHp: number; hp: number; label: string } | { cableId: string }
);

export type Shown = {
  project: Project;
  marks: readonly RackMark[];
  name: string;
  /** What is said of its cables to someone who does not see it, where counting them would mislead. */
  told?: string;
  /**
   * On a look that is only a glance at something while choosing: ends it. Such a look makes way for Undo and Redo,
   * which any other one refuses.
   */
  giveWay?(): void;
  /** The desk it stands on, if it comes with one; `project` is then the rack of it that is looked at closely. */
  table?: LinkedTable;
};

/** Whether Undo and Redo may step while this is looked at. */
export const letsHistoryStep = (shown: Shown | null): boolean => !shown || !!shown.giveWay;
