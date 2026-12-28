import type { LinkedTable, Project } from '../generated/contracts.ts';

// How a project that is only being looked at is said to the views.

/** Something that stands out in a project that is only being looked at. */
export type RackMark = { kind: 'added' | 'removed' | 'moved' } & (
  { rowId: string; xHp: number; hp: number; label: string } | { cableId: string }
);

/** A desk of somebody else that is looked at. */
export type Visit = {
  table: LinkedTable;
  /** Which of its racks is at hand, whose project is the one shown; null for a desk without one. */
  rack: string | null;
  /** Makes it one's own. */
  keep(): void;
};

export type Shown = {
  /** None for a desk without a rack. */
  project?: Project;
  /** Set to show the empty table alone, whatever stands on the desk. */
  bare?: true;
  marks: readonly RackMark[];
  name: string;
  /** What is said of its cables to someone who does not see it, where counting them would mislead. */
  told?: string;
  /**
   * On a look that is only a glance at something while choosing: ends it. Such a look makes way for Undo and Redo,
   * which any other one refuses.
   */
  giveWay?(): void;
  /** Set for what came from elsewhere: everything around the picture is then about that, and nothing about one's own. */
  visit?: Visit;
};

/** Whether Undo and Redo may step while this is looked at. */
export const letsHistoryStep = (shown: Shown | null): boolean => !shown || !!shown.giveWay;
