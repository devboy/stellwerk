import { MAX_ROW_HP } from '../generated/contracts.ts';
import type { Placement, Project } from '../generated/contracts';
import { indexProject } from './projectIndex.ts';
import {
  groupPlacement,
  lockedProblem,
  mounts,
  NOT_MOUNTABLE,
  overlaps,
  samePlace,
  tallProblem,
  tooTall,
} from './placement.ts';

type Plan = { placements: Placement[]; error: string | null; displacedIds: string[] };
type Item = { id: string; width: number; original: number; locked: boolean; proposal: Placement | null };

/** The move as asked, or the nearest one that pushes neighbors aside within their rows. */
export function planPlacement(
  project: Project,
  selection: ReadonlySet<string>,
  driverId: string,
  rowId: string,
  xHp: number,
): Plan {
  const strict = groupPlacement(project, selection, driverId, rowId, xHp);
  if (!strict.error)
    return sameAsCurrent(project, strict.placements)
      ? { placements: [], error: null, displacedIds: [] }
      : { ...strict, displacedIds: [] };

  const proposed = strict.placements;
  const selectedIds = new Set(selection);
  selectedIds.add(driverId);
  if (proposed.length !== selectedIds.size) return failed(strict.error);
  const indexes = indexProject(project),
    current = indexes.placements;
  const problem = unmovable(indexes, current, selectedIds, proposed, strict.error);
  if (problem) return failed(problem);
  const proposalInfo = new Map(
    proposed.map(({ instanceId }) => [
      instanceId,
      {
        width: indexes.definitionOf(instanceId)!.hp,
        instanceLocked: indexes.instances.get(instanceId)!.locked ?? false,
      },
    ]),
  );

  const driverProposal = proposed.find(item => item.instanceId === driverId)!;
  const driverStart = current.get(driverId)?.xHp ?? driverProposal.xHp;
  const driverWidth = proposalInfo.get(driverId)!.width;
  const driverRow = indexes.rows.get(driverProposal.rowId)!;
  if (driverRow.capacityHp > MAX_ROW_HP) return failed(`Placement search is limited to ${MAX_ROW_HP} HP per row.`);

  // No shift along its rows helps where one of them cannot hold what would be in it.
  const crowded = [...new Set(proposed.map(item => item.rowId))].some(row => {
    const stays = project.case.placements.filter(item => item.rowId === row && !selectedIds.has(item.instanceId));
    return (
      [...stays, ...proposed.filter(item => item.rowId === row)].reduce(
        (sum, item) => sum + (indexes.definitionOf(item.instanceId)?.hp ?? 0),
        0,
      ) > indexes.rows.get(row)!.capacityHp
    );
  });

  // Search snapped driver anchors by distance to the requested anchor. Group offsets remain rigid.
  const minimumDelta = Math.max(...proposed.map(item => -item.xHp));
  const maximumDelta = Math.min(
    ...proposed.map(
      item => indexes.rows.get(item.rowId)!.capacityHp - item.xHp - proposalInfo.get(item.instanceId)!.width,
    ),
  );
  if (minimumDelta > maximumDelta) return failed(strict.error);
  const direction = Math.sign(xHp - driverStart);
  for (const delta of crowded
    ? []
    : byDistance(minimumDelta, maximumDelta, xHp - driverProposal.xHp, direction, driverProposal.xHp - driverStart)) {
    const candidate = proposed.map(item => ({ ...item, xHp: item.xHp + delta }));
    if (direction !== 0 && candidate.every(item => samePlace(current.get(item.instanceId), item))) continue;
    if (
      candidate.some(
        item => proposalInfo.get(item.instanceId)!.instanceLocked && !samePlace(current.get(item.instanceId), item),
      )
    )
      continue;
    const completed = solveCandidate(project, candidate, selectedIds, indexes, current, direction);
    if (!completed) continue;
    if (sameAsCurrent(project, completed)) return { placements: [], error: null, displacedIds: [] };
    return {
      placements: completed,
      error: null,
      displacedIds: completed.filter(item => !selectedIds.has(item.instanceId)).map(item => item.instanceId),
    };
  }
  if (driverWidth > driverRow.capacityHp)
    return failed(`The module needs ${driverWidth} HP inside the ${driverRow.capacityHp} HP of ${driverRow.label}.`);
  return failed(`No legal insertion fits in ${driverRow.label} without moving locked modules or reordering neighbors.`);
}

/** What keeps the block as proposed from being moved at all, however the neighbours are pushed, or null. */
function unmovable(
  indexes: ReturnType<typeof indexProject>,
  current: ReadonlyMap<string, Placement>,
  selectedIds: ReadonlySet<string>,
  proposed: readonly Placement[],
  otherwise: string,
): string | null {
  for (const proposal of proposed) {
    const instance = indexes.instances.get(proposal.instanceId);
    const definition = indexes.definitionOf(proposal.instanceId);
    const row = indexes.rows.get(proposal.rowId);
    if (!instance || !definition || !row) return otherwise;
    if (!mounts(instance)) return NOT_MOUNTABLE;
    if (tooTall(definition, row)) return tallProblem(definition, row);
    if (instance.locked && !samePlace(current.get(instance.id), proposal)) return lockedProblem(definition);
  }
  for (const id of selectedIds) {
    const instance = indexes.instances.get(id);
    if (!instance || !indexes.definitionOf(id)) return 'The selection contains an unavailable module.';
    if (!current.has(id) && selectedIds.size > 1) return 'Move unplaced modules individually before grouping.';
  }
  return null;
}

/**
 * The ways the block can be shifted, the nearest to what was asked for first. None that would take the driver the other
 * way than asked; `ahead` is how far beyond its start it is proposed.
 */
function byDistance(from: number, to: number, asked: number, direction: number, ahead: number): number[] {
  const deltas: number[] = [];
  for (let delta = from; delta <= to; delta++)
    if (direction > 0 ? ahead + delta >= 0 : direction < 0 ? ahead + delta <= 0 : true) deltas.push(delta);
  return deltas.sort(
    (a, b) =>
      Math.abs(a - asked) - Math.abs(b - asked) ||
      (direction > 0 ? b - a : direction < 0 ? a - b : Math.abs(a) - Math.abs(b)) ||
      a - b,
  );
}

function solveCandidate(
  project: Project,
  proposed: Placement[],
  selectedIds: ReadonlySet<string>,
  indexes: ReturnType<typeof indexProject>,
  current: ReadonlyMap<string, Placement>,
  direction: number,
): Placement[] | null {
  const result = new Map<string, Placement>(proposed.map(item => [item.instanceId, item]));
  const affectedRows = new Set(proposed.map(item => item.rowId));
  for (const rowId of affectedRows) {
    const row = indexes.rows.get(rowId)!;
    if (row.capacityHp > MAX_ROW_HP) return null;
    const fixed: Item[] = [];
    for (const proposal of proposed) {
      if (proposal.rowId !== rowId) continue;
      const info = indexes.instances.get(proposal.instanceId)!;
      const definition = indexes.drawn(info)!;
      if (!Number.isInteger(proposal.xHp) || proposal.xHp < 0 || proposal.xHp + definition.hp > row.capacityHp)
        return null;
      fixed.push({
        id: proposal.instanceId,
        width: definition.hp,
        original: current.get(proposal.instanceId)?.xHp ?? proposal.xHp,
        locked: info.locked ?? false,
        proposal,
      });
    }
    for (let i = 0; i < fixed.length; i++) {
      for (let j = i + 1; j < fixed.length; j++) {
        if (overlaps(fixed[i].proposal!.xHp, fixed[i].width, fixed[j].proposal!.xHp, fixed[j].width)) return null;
      }
    }

    const neighbors: Item[] = [];
    for (const placement of project.case.placements) {
      if (placement.rowId !== rowId || selectedIds.has(placement.instanceId)) continue;
      const instance = indexes.instances.get(placement.instanceId);
      const definition = indexes.definitionOf(placement.instanceId);
      if (!instance || !definition) return null;
      neighbors.push({
        id: instance.id,
        width: definition.hp,
        original: placement.xHp,
        locked: instance.locked ?? false,
        proposal: null,
      });
    }
    neighbors.sort((a, b) => a.original - b.original || a.id.localeCompare(b.id));
    const starts = solveRow(neighbors, fixed, row.capacityHp, direction);
    if (!starts) return null;
    for (let i = 0; i < neighbors.length; i++) {
      if (starts[i] !== neighbors[i].original)
        result.set(neighbors[i].id, { instanceId: neighbors[i].id, rowId, xHp: starts[i] });
    }
  }
  return [...result.values()];
}

/**
 * Where the neighbors of the fixed modules go, in their order, with as few of them moved as little as possible. Null if
 * they don't fit. The planner runs this while modules are dragged, so it keeps to flat arrays.
 */
function solveRow(neighbors: Item[], fixed: Item[], capacity: number, direction: number): number[] | null {
  if (neighbors.length === 0) return [];
  const starts = capacity + 1;
  /** How many of the HP before each position the fixed modules cover. */
  const covered = new Int16Array(starts);
  for (const { proposal, width } of fixed) covered.fill(1, proposal!.xHp + 1, proposal!.xHp + width + 1);
  for (let at = 1; at < starts; at++) covered[at] += covered[at - 1];
  let costs = new Float64Array(starts),
    next = new Float64Array(starts);
  const parents = new Int16Array(starts * neighbors.length);
  const movementWeight = starts * (neighbors.length + 1) ** 2;
  const movedWeight = starts * (neighbors.length + 1);
  for (let index = 0; index < neighbors.length; index++) {
    const { width, original, locked } = neighbors[index],
      before = index > 0 ? neighbors[index - 1].width : 0;
    next.fill(Infinity);
    let bestCost = Infinity,
      bestStart = -1;
    for (let start = 0; start + width <= capacity; start++) {
      if (index > 0 && start >= before && costs[start - before] < bestCost) {
        bestCost = costs[start - before];
        bestStart = start - before;
      }
      if ((locked && start !== original) || covered[start + width] !== covered[start] || (index > 0 && bestStart < 0))
        continue;
      const moved = start !== original ? 1 : 0,
        tie = direction > 0 ? capacity - start : start;
      next[start] =
        (index > 0 ? bestCost : 0) + Math.abs(start - original) * movementWeight + moved * movedWeight + tie;
      parents[index * starts + start] = bestStart;
    }
    [costs, next] = [next, costs];
  }
  let end = 0;
  for (let start = 1; start < starts; start++) if (costs[start] < costs[end]) end = start;
  if (costs[end] === Infinity) return null;
  const result = new Array<number>(neighbors.length);
  for (let index = neighbors.length - 1; index >= 0; index--) {
    result[index] = end;
    end = parents[index * starts + end];
  }
  return result;
}

function sameAsCurrent(project: Project, placements: Placement[]) {
  const current = indexProject(project).placements;
  return placements.every(
    item => current.get(item.instanceId)?.rowId === item.rowId && current.get(item.instanceId)?.xHp === item.xHp,
  );
}
function failed(error: string): Plan {
  return { placements: [], error, displacedIds: [] };
}
