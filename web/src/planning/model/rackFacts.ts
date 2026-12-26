import type { Instance, Project } from '../../generated/contracts.ts';
import { makersWord } from '../../model/caseChange.ts';
import { rowFills } from '../../model/rows.ts';
import { takes } from '../../model/rowFormat.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { createPlaces } from './places.ts';

export type RowFacts = {
  rowId: string;
  name: string;
  usedHp: number;
  freeHp: number;
  capacityHp: number;
  /** The widest gap in one piece. */ widestGapHp: number;
};
export type WaitingModule = {
  instanceId: string;
  name: string;
  hp: number;
  status: Instance['status'];
  place: string;
  /** The free places it fits into, for one that is not in the rack. */ fitsInto: readonly {
    rowId: string;
    xHp: number;
    text: string;
  }[];
};
export type RackFacts = {
  rows: readonly RowFacts[];
  usedHp: number;
  freeHp: number;
  capacityHp: number;
  installed: number;
  /** Planned, so not there in reality. */
  planned: readonly WaitingModule[];
  onDesk: readonly WaitingModule[];
  external: readonly string[];
  cables: number;
  /** What is known about the case itself. */
  equipment: readonly string[];
};

/** How full the rack is and what waits for a place. */
export function rackFacts(project: Project): RackFacts {
  const rows = rowFills(project),
    places = createPlaces(project),
    { placements, definitionOf } = indexProject(project),
    specification = makersWord(project.case)?.build;
  const waiting = ({ id, status }: Instance): WaitingModule => {
    const hp = places.hp(id),
      definition = definitionOf(id);
    return {
      instanceId: id,
      name: places.module(id),
      hp,
      status,
      place: places.of(id),
      fitsInto: placements.has(id)
        ? []
        : rows
            .filter(({ row }) => definition && takes(row, definition))
            .flatMap(({ row, name, gaps }) =>
              gaps.filter(gap => gap.hp >= hp).map(({ xHp }) => ({ rowId: row.id, xHp, text: `${name}, HP ${xHp}` })),
            ),
    };
  };
  const withStatus = (...wanted: Instance['status'][]) =>
    project.instances.filter(({ status }) => wanted.includes(status));
  const sum = (read: (row: (typeof rows)[number]) => number) => rows.reduce((total, row) => total + read(row), 0);
  return {
    rows: rows.map(({ row, name, usedHp, freeHp, gaps }) => ({
      rowId: row.id,
      name,
      usedHp,
      freeHp,
      capacityHp: row.capacityHp,
      widestGapHp: Math.max(0, ...gaps.map(({ hp }) => hp)),
    })),
    usedHp: sum(({ usedHp }) => usedHp),
    freeHp: sum(({ freeHp }) => freeHp),
    capacityHp: sum(({ row }) => row.capacityHp),
    installed: withStatus('owned').filter(({ id }) => placements.has(id)).length,
    planned: withStatus('planned').map(waiting),
    onDesk: withStatus('owned', 'off-rack')
      .filter(({ id }) => !placements.has(id))
      .map(waiting),
    external: withStatus('external').map(({ id }) => places.module(id)),
    cables: project.patch.connections.length,
    equipment: specification
      ? [
          `${specification.manufacturer} ${specification.model}`,
          `${specification.powerSupplyCount} power supplies (${specification.powerSupplyLabel}), ${specification.busBoardCount} bus boards`,
          `Open ${specification.openMm.widthMm} × ${specification.openMm.heightMm} × ${specification.openMm.depthMm} mm, closed ${specification.closedMm.widthMm} × ${specification.closedMm.heightMm} × ${specification.closedMm.depthMm} mm`,
        ]
      : [],
  };
}
