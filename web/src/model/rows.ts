import type { Placement, Project, Row } from '../generated/contracts.ts';
import { indexProject } from './projectIndex.ts';

export type RowFill = { row: Row; name: string; usedHp: number; freeHp: number; gaps: { xHp: number; hp: number }[] };

/** Rows that share a label are told apart by a number. */
function rowNames(rows: readonly Row[]) {
  const counts = new Map<string, number>();
  for (const { label } of rows) counts.set(label, (counts.get(label) ?? 0) + 1);
  const seen = new Map<string, number>();
  return rows.map(({ label }) => {
    const index = (seen.get(label) ?? 0) + 1;
    seen.set(label, index);
    return counts.get(label)! > 1 ? `${label} ${index}` : label;
  });
}

function rowGaps(row: Row, placements: readonly Placement[], hpOf: (placement: Placement) => number) {
  const gaps: { xHp: number; hp: number }[] = [];
  let end = 0;
  for (const placement of [...placements].sort((a, b) => a.xHp - b.xHp)) {
    if (placement.xHp > end) gaps.push({ xHp: end, hp: placement.xHp - end });
    end = Math.max(end, placement.xHp + hpOf(placement));
  }
  if (row.capacityHp > end) gaps.push({ xHp: end, hp: row.capacityHp - end });
  return gaps;
}

/** What every row is called, how full it is and where it has room. */
export function rowFills(project: Project): RowFill[] {
  const { definitionOf } = indexProject(project),
    names = rowNames(project.case.rows);
  const hpOf = (placement: Placement) => definitionOf(placement.instanceId)?.hp ?? 0;
  return project.case.rows.map((row, index) => {
    const placed = project.case.placements.filter(placement => placement.rowId === row.id);
    const usedHp = placed.reduce((sum, placement) => sum + hpOf(placement), 0);
    return {
      row,
      name: names[index]!,
      usedHp,
      freeHp: Math.max(0, row.capacityHp - usedHp),
      gaps: rowGaps(row, placed, hpOf),
    };
  });
}
