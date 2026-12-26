import type { Definition, Instance, Placement, Project, Row } from '../generated/contracts.ts';
import { formatName, formatOf, takes } from './rowFormat.ts';
import { indexProject } from './projectIndex.ts';

// Which modules can go where. The planner of an insertion and the description of a drop build on these rules.

/** Rows of this bank are in no case: a block of modules stands in them while it is in the hand, and nothing lands there. */
export const HAND_BANK = 'in-hand';

/** A real module, not only the record of a source. */
export const isReal = ({ status }: Pick<Instance, 'status'>) => status !== 'source-only';
/** It has a panel that could go into the rack, unlike external gear and source records. */
export const mounts = ({ status }: Pick<Instance, 'status'>) => status !== 'external' && status !== 'source-only';
/** It can be taken out of its place. */
export const canMove = (instance: Pick<Instance, 'status' | 'locked'>) => mounts(instance) && !instance.locked;

/** Whether two stretches of a row share anything. */
export const overlaps = (a: number, aWidth: number, b: number, bWidth: number) => a < b + bWidth && b < a + aWidth;
export const samePlace = (a: Placement | undefined, b: Placement) => a?.rowId === b.rowId && a.xHp === b.xHp;

export const NOT_MOUNTABLE = 'This module does not go into the rack.';
export const lockedProblem = ({ model }: Definition) => `${model} is locked and cannot be moved.`;

/** Why the module can't stand in this row, however free it is, or null. */
export function unfit(definition: Definition, row: Row): string | null {
  if (!takes(row, definition))
    return `${definition.model} is ${formatName(formatOf(definition))} and ${row.label} takes ${formatName(row.format)}.`;
  return definition.panelHeightMm > row.pitchMm ? `${definition.model} is too tall for ${row.label}.` : null;
}

/**
 * The rows a block of these modules moves through: those of their formats, and the hand's own. So a block of 3U modules
 * passes over a 1U row.
 */
export function ladder(project: Project, ids: Iterable<string>, rows: readonly Row[] = project.case.rows): Row[] {
  const { definitionOf } = indexProject(project),
    formats = new Set([...ids].map(id => formatOf(definitionOf(id) ?? { panelHeightMm: 0 })));
  return rows.filter(row => row.bankId === HAND_BANK || formats.has(row.format));
}

/** The selection moved as a rigid block, so that the leader stands at this place, and what is wrong with that. */
export function groupPlacement(
  project: Project,
  selection: ReadonlySet<string>,
  driverId: string,
  rowId: string,
  xHp: number,
): { placements: Placement[]; error: string | null } {
  const { instances, definitionOf, rows, placements: current } = indexProject(project);
  const driver = instances.get(driverId);
  const targetRow = rows.get(rowId);
  if (!driver) return { placements: [], error: 'Choose a module to move.' };
  if (!targetRow) return { placements: [], error: 'Choose a rack row.' };

  const memberIds = new Set(selection);
  memberIds.add(driverId);
  const members = [...memberIds].map(id => ({
    instance: instances.get(id),
    definition: definitionOf(id),
    placement: current.get(id),
  }));
  if (members.some(member => !member.instance || !member.definition)) {
    return { placements: [], error: 'The selection contains an unavailable module.' };
  }

  const driverMember = members.find(member => member.instance!.id === driverId)!;
  // Aimed at a row none of them goes into, the block is counted through all rows, to be shown there as it is refused.
  const own = ladder(project, memberIds),
    rungs = own.includes(targetRow) ? own : project.case.rows;
  const rowIndex = new Map(rungs.map((row, index) => [row.id, index]));
  const placedCount = members.filter(member => member.placement).length;
  if (members.length > 1 && placedCount !== members.length) {
    return { placements: [], error: 'Move unplaced modules individually before grouping.' };
  }
  if (members.length === 1 && !driverMember.placement) {
    const { instance } = driverMember;
    if (!mounts(instance!)) {
      return { placements: [], error: NOT_MOUNTABLE };
    }
    const proposal = { instanceId: driverId, rowId, xHp };
    const error = validateGroupProposals(project, [proposal]);
    return { placements: [proposal], error };
  }

  const originRowIndex = rowIndex.get(driverMember.placement!.rowId),
    landing = rungs.filter(({ bankId }) => bankId !== HAND_BANK);
  if (originRowIndex === undefined) return { placements: [], error: 'The driver is not in a rack row.' };
  const placements: Placement[] = [];
  let error: string | null = null;
  for (const member of members) {
    const { instance, definition, placement } = member;
    const sourceRowIndex = rowIndex.get(placement!.rowId);
    if (sourceRowIndex === undefined) {
      error ??= `${definition!.model} is not in a rack row.`;
      continue;
    }
    const proposedRow = landing[rowIndex.get(rowId)! + sourceRowIndex - originRowIndex];
    if (!proposedRow) {
      error ??= `${definition!.model} would move outside the available rack rows.`;
      continue;
    }
    placements.push({
      instanceId: instance!.id,
      rowId: proposedRow.id,
      xHp: xHp + placement!.xHp - driverMember.placement!.xHp,
    });
    if (!mounts(instance!)) {
      error ??= NOT_MOUNTABLE;
    }
  }

  const sameAsCurrent =
    placements.length === members.length &&
    placements.every(proposal => {
      const original = current.get(proposal.instanceId);
      return samePlace(original, proposal);
    });
  if (!sameAsCurrent) error ??= validateGroupProposals(project, placements);
  return { placements, error };
}

function validateGroupProposals(project: Project, proposals: Placement[]): string | null {
  const { instances, definitionOf, rows, placements: current } = indexProject(project);
  const moving = new Set(proposals.map(proposal => proposal.instanceId));
  for (const proposal of proposals) {
    const instance = instances.get(proposal.instanceId)!;
    const definition = definitionOf(proposal.instanceId)!;
    const original = current.get(proposal.instanceId);
    if (instance.locked && !samePlace(original, proposal)) {
      return lockedProblem(definition);
    }
    const row = rows.get(proposal.rowId)!;
    if (!Number.isInteger(proposal.xHp) || proposal.xHp < 0 || proposal.xHp + definition.hp > row.capacityHp) {
      return `${definition.model} needs ${definition.hp} HP inside the ${row.capacityHp} HP of ${row.label}.`;
    }
    const problem = unfit(definition, row);
    if (problem) return problem;
  }
  for (let i = 0; i < proposals.length; i++) {
    const proposal = proposals[i];
    const definition = definitionOf(proposal.instanceId)!;
    for (const other of project.case.placements) {
      if (moving.has(other.instanceId) || other.rowId !== proposal.rowId) continue;
      const neighborDefinition = definitionOf(other.instanceId);
      if (neighborDefinition && overlaps(proposal.xHp, definition.hp, other.xHp, neighborDefinition.hp)) {
        return `That position overlaps ${neighborDefinition.model} at HP ${other.xHp}.`;
      }
    }
    for (let j = 0; j < i; j++) {
      const other = proposals[j];
      if (other.rowId !== proposal.rowId) continue;
      const otherDefinition = definitionOf(other.instanceId)!;
      if (overlaps(proposal.xHp, definition.hp, other.xHp, otherDefinition.hp)) {
        return `That position overlaps ${otherDefinition.model} at HP ${other.xHp}.`;
      }
    }
  }
  return null;
}
