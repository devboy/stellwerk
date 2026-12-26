import type { Project } from '../generated/contracts.ts';
import { offsetsInHand, type ModulesInHand } from '../model/moduleInHand.ts';
import { HAND_BANK } from '../model/placement.ts';
import { indexProject } from '../model/projectIndex.ts';
import { TRAVEL_LIMITS } from '../generated/contracts.ts';
import { COMMON_HP } from '../model/travelCase.ts';

export type Room =
  | { room: true }
  | { room: false; /** A case this wide would take them; null where none is wide enough. */ widerHp: number | null };

/**
 * Whether the case has room for what is in the hand anywhere, if need be by sliding the neighbours together: each row of
 * the block needs a row with that much free HP, one below the other.
 */
export function roomFor(project: Project, modules: ModulesInHand): Room {
  const { definitionOf } = indexProject(project),
    rows = project.case.rows.filter(({ bankId }) => bankId !== HAND_BANK);
  const offsets = offsetsInHand(project, modules),
    carried = new Set(modules.ids);
  const hpOf = (id: string) => definitionOf(id)?.hp ?? 0;
  const block: { from: number; to: number }[] = [];
  const top = Math.min(...modules.ids.map(id => offsets.get(id)!.rows));
  for (const id of modules.ids) {
    const { rows: down, hp } = offsets.get(id)!,
      at = down - top,
      known = block[at];
    block[at] = { from: Math.min(known?.from ?? hp, hp), to: Math.max(known?.to ?? 0, hp + hpOf(id)) };
  }
  const taken = new Map<string, number>();
  for (const { instanceId, rowId } of project.case.placements)
    if (!carried.has(instanceId)) taken.set(rowId, (taken.get(rowId) ?? 0) + hpOf(instanceId));
  /** The HP missing where the block starts in this row. */
  const missing = (start: number) =>
    Math.max(
      ...block.map(({ from, to }, down) => {
        const row = rows[start + down];
        return row ? to - from - (row.capacityHp - (taken.get(row.id) ?? 0)) : Infinity;
      }),
    );
  const least = Math.min(...rows.map((_, start) => missing(start)));
  if (least <= 0) return { room: true };
  const wanted = Math.max(...rows.map(row => row.capacityHp)) + least;
  return {
    room: false,
    widerHp: wanted > TRAVEL_LIMITS.hp.max ? null : (COMMON_HP.find(hp => hp >= wanted) ?? wanted),
  };
}
