import type { Case, Project } from '../generated/contracts.ts';
import type { RackMark } from '../model/marks.ts';
import { notFitting, recase, sameCase } from '../model/caseChange.ts';
import { HP_MM } from '../generated/contracts.ts';
import { indexProject } from '../model/projectIndex.ts';
import { TRAVEL_LIMITS } from '../generated/contracts.ts';
import { COMMON_HP, travelSize } from '../model/travelCase.ts';

/** The case as it was when case mode began, and as it is being made. */
export type CaseDraft = { from: Case; to: Case };

export const draftOf = (saved: Case): CaseDraft => ({ from: saved, to: saved });
export const isEdited = ({ from, to }: CaseDraft): boolean => !sameCase(from, to);
/**
 * The draft when the saved case is this one. "Undo" in a notice changes it underneath: what was tried on the old one
 * then starts over, so that nothing undone comes back with "Done".
 */
export const followSaved = (draft: CaseDraft, saved: Case): CaseDraft =>
  sameCase(draft.from, saved) ? draft : draftOf(saved);

/** This close to a common width, in HP, a drag settles on it. */
const CATCH_HP = 1.5;

export function snapHp(wanted: number): number {
  const whole = Math.round(Math.min(TRAVEL_LIMITS.hp.max, Math.max(TRAVEL_LIMITS.hp.min, wanted)));
  return COMMON_HP.find(common => Math.abs(common - wanted) <= CATCH_HP) ?? whole;
}

/** The next common width or end of the range in this direction. */
export function commonHpBeyond(hp: number, direction: 1 | -1): number {
  const stops = [TRAVEL_LIMITS.hp.min, ...COMMON_HP, TRAVEL_LIMITS.hp.max];
  return (direction > 0 ? stops.find(stop => stop > hp) : stops.findLast(stop => stop < hp)) ?? hp;
}

/**
 * The project as the views show it while the case is being made. Modules that would not fit stay where they are and are
 * marked, unless their row is gone. During a drag the left side of the case stays where it was.
 */
export function previewOf(
  project: Project,
  { to }: CaseDraft,
  draggedFromHp: number | null,
): { project: Project; marks: readonly RackMark[]; toDesk: number } {
  const { rowGone, over } = notFitting(project, to),
    { definitionOf, placements } = indexProject(project);
  const marks = [...over].map((id): RackMark => {
    const { rowId, xHp } = placements.get(id)!,
      { hp, model } = definitionOf(id)!;
    return { kind: 'removed', rowId, xHp, hp, label: `${model} would not fit` };
  });
  // Only the rows that are gone take their modules along; everything else stays in the picture as it is.
  const stays = recase(project, {
    ...to,
    rows: to.rows.map(row => ({
      ...row,
      capacityHp: Math.max(row.capacityHp, ...project.case.rows.map(before => before.capacityHp)),
    })),
  }).project;
  const size = travelSize(to),
    shift = draggedFromHp === null || !size ? 0 : ((size.hp - draggedFromHp) / 2) * HP_MM;
  return {
    project: {
      ...stays,
      case: {
        ...to,
        banks: shift ? to.banks.map(bank => ({ ...bank, xMm: bank.xMm + shift })) : to.banks,
        placements: stays.case.placements,
      },
    },
    marks,
    toDesk: rowGone.size + over.size,
  };
}
