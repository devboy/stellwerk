import type { Placed } from './patched.ts';
import type { Bank, Instance, Placement, Project, Row } from '../generated/contracts.ts';
import { indexProject } from './projectIndex.ts';

export type Place = { placement?: Placement; row?: Row; bank?: Bank };

const OUTSIDE_THE_CASE: Record<Instance['status'], string> = {
  owned: 'Not placed',
  'off-rack': 'On the desk',
  planned: 'Planned',
  'source-only': 'Source record only',
};

export function placeOf(project: Placed, id: string): Place {
  const { placements, rows, banks } = indexProject(project);
  const placement = placements.get(id),
    row = placement && rows.get(placement.rowId);
  return { placement, row, bank: row && banks.get(row.bankId) };
}

/** A spot in a row, as in "Top 2, HP 77". */
export const spotName = (row: Pick<Row, 'label'> | undefined, { rowId, xHp }: Pick<Placement, 'rowId' | 'xHp'>) =>
  `${row?.label ?? rowId}, HP ${xHp}`;

/** Where a module is, for example "Top 2, HP 77" or "On the desk". */
export function placeName(instance: Instance, { placement, row }: Place) {
  return placement ? spotName(row, placement) : OUTSIDE_THE_CASE[instance.status];
}
