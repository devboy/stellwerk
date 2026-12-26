import type { Placement, Project } from '../generated/contracts.ts';
import type { DropPlan, ModulesInHand } from './moduleInHand.ts';
import { createNames } from './names.ts';
import { indexProject } from './projectIndex.ts';
import { spotName } from './place.ts';
import { ownLine } from './caseChange.ts';
import { isOffered } from './offeredRows.ts';

export type DropDescription = { tone: 'idle' | 'free' | 'shifts' | 'blocked'; title: string; detail?: string };

const LISTED = 2;

/** Says before the click what the click would do. */
export function describeDrop(project: Project, hand: ModulesInHand, plan: DropPlan): DropDescription {
  const names = createNames(project),
    { rows } = indexProject(project);
  const what = hand.ids.length > 1 ? `${hand.ids.length} modules` : names.module(hand.leader);
  const place = (at: Pick<Placement, 'rowId' | 'xHp'>) => spotName(rows.get(at.rowId), at);
  if (plan.aim.on === 'nowhere') return { tone: 'idle', title: what, detail: 'Point at a row or at the desk' };
  if (plan.error)
    return {
      tone: 'blocked',
      title: `${what} does not fit here`.replace('modules does', 'modules do'),
      detail: plan.error,
    };
  if (plan.aim.on === 'desk') return { tone: 'free', title: `${what} on the desk` };
  const leader = plan.placements.find(({ instanceId }) => instanceId === hand.leader) ?? plan.aim;
  if (!plan.changes)
    return {
      tone: 'idle',
      title: `${what} back in its place`.replace('modules back in its place', 'modules back in place'),
      detail: 'Nothing changes',
    };
  if ('rowId' in leader && isOffered(leader.rowId)) {
    // The line is about the case as it is, without the rows that are only offered.
    const real = { ...project.case, rows: project.case.rows.filter(row => !isOffered(row.id)) };
    return { tone: 'free', title: `${what} to a new 1U row`, detail: ownLine(real) ?? 'Adds the row' };
  }
  if (!plan.displaced.length) return { tone: 'free', title: `${what} to ${place(leader)}`, detail: 'Free' };
  const listed = plan.displaced.slice(0, LISTED).map(({ id, to }) => `${names.module(id)} to HP ${to.xHp}`),
    more = plan.displaced.length - LISTED;
  if (more > 0)
    return {
      tone: 'shifts',
      title: `${what} to ${place(leader)}`,
      detail: `Moves ${plan.displaced.length} modules: ${listed.join(', ')} and ${more} more`,
    };
  return { tone: 'shifts', title: `${what} to ${place(leader)}`, detail: `Moves ${listed.join(', ')}` };
}
