import lake from '../../../data/library/cases/case-from-lake/15u-portable/case.json' with { type: 'json' };
import travel from '../../../data/library/cases/generic/travel/case.json' with { type: 'json' };
import type { Case } from '../generated/contracts.ts';

/** A case as the library has it. A travel case comes in many sizes, so its entry has none. */
export type CaseEntry = Pick<Case, 'name' | 'body' | 'geometryConfidence'> &
  Partial<Pick<Case, 'banks' | 'rows' | 'specification' | 'limits' | 'sourceNotes'>>;
export const TRAVEL_CASE: CaseEntry = travel as CaseEntry;
/** A case with a size of its own, as its maker builds it. */
export const LAKE_CASE: Case = lake;
/** The cases to choose from, in the order they are offered. */
export const CASES: readonly CaseEntry[] = [TRAVEL_CASE, LAKE_CASE];
