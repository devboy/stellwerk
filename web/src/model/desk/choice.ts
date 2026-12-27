/** How a rack comes to the desk, and which of one's own are there to pick. */
import type { Project } from '../../generated/contracts.ts';
import { counted } from '../counted.ts';
import { matches } from './gearWords.ts';

export type RackOffer = { id: string; name: string; detail: string };

export type RackWay = 'new' | 'file' | 'own';

/** One of one's own is only offered while there is one that is not on this desk. */
export const rackWays = (offered: number): readonly RackWay[] => (offered ? ['new', 'file', 'own'] : ['new', 'file']);

/** With more racks than this, they are searched rather than looked through. */
const MANY_RACKS = 8;

export const pickedRacks = (racks: readonly RackOffer[], sought: string) => ({
  searched: racks.length > MANY_RACKS,
  found: racks.filter(({ name }) => matches(name, sought)),
});

/** "21 modules · 3 × 104 HP"; rows of unlike widths are only counted. */
export function rackLine(modules: number, rows: NonNullable<Project['case']>['rows']): string {
  const alike = rows.length > 0 && rows.every(({ capacityHp }) => capacityHp === rows[0]!.capacityHp);
  return `${counted(modules, 'module')} · ${alike ? `${rows.length} × ${rows[0]!.capacityHp} HP` : counted(rows.length, 'row')}`;
}
