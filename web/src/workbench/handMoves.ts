import type { Placement, Project } from '../generated/contracts.ts';
import type { Aim, ModulesInHand } from '../model/moduleInHand.ts';
import { indexProject } from '../model/projectIndex.ts';
import { ladder } from '../model/placement.ts';

/** Where the hand aims after a move made without the pointer. */
export type Spot = { rowId: string; xHp: number };

/**
 * Moves the modules in hand by HP and rows, staying inside the case. Without an aim in a row the first move only goes to
 * where the leading module is, or to its first free place. `hp` of the result is how wide the leader is.
 */
export function nudged(
  project: Project,
  modules: ModulesInHand,
  aim: Aim,
  places: readonly Placement[],
  hp: number,
  rows: number,
): Spot & { hp: number } {
  const { placements, definitionOf } = indexProject(project),
    // Up and down go on to the next row that takes what is in the hand.
    all = ladder(project, modules.ids);
  const from = aim.on === 'row' ? aim : (placements.get(modules.leader) ?? places[0] ?? { rowId: all[0]!.id, xHp: 0 });
  const row = all[Math.max(0, Math.min(all.length - 1, all.findIndex(({ id }) => id === from.rowId) + rows))]!;
  const width = definitionOf(modules.leader)?.hp ?? 1;
  return {
    rowId: row.id,
    xHp: Math.max(0, Math.min(row.capacityHp - width, from.xHp + (aim.on === 'row' ? hp : 0))),
    hp: width,
  };
}

/** The free place after or before the aim, going round; null where nothing is free. */
export function nextFitting(places: readonly Placement[], aim: Aim, step: 1 | -1): Spot | null {
  if (!places.length) return null;
  // Neighbouring places in one gap count as one.
  const starts = places.filter((place, index) => {
    const before = places[index - 1];
    return !before || before.rowId !== place.rowId || before.xHp !== place.xHp - 1;
  });
  const at = aim.on === 'row' ? starts.findLastIndex(({ rowId, xHp }) => rowId === aim.rowId && xHp <= aim.xHp) : -1;
  return starts[(at + step + starts.length) % starts.length]!;
}
