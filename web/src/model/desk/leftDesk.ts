import type { Desk, RackVersion } from '../../generated/contracts.ts';

/** What is said when a new rack lands on a desk of its own, or nothing where it joins the one in view. */
export const leftDeskWords = (rack: string, joins: boolean): string | null =>
  joins ? null : `${rack} is under Desks and racks`;

/** Whether the desk in view, as it is seen, stays there when these racks go: it has devices and no other rack. */
export const staysWithout = ({ things }: Desk, going: ReadonlySet<string>): boolean =>
  things.some(({ gear }) => gear) && things.every(({ rack }) => !rack || going.has(rack));

/**
 * The day of the first Stellwerk that shows a desk without a rack. Before it nobody could see that a desk was left when
 * its racks were deleted, those of examples among them, so such desks do not turn up now.
 */
const LEFT_DESKS_SHOW_SINCE = '2026-12-28T00:00:00.000Z';

/** Whether a desk is found in no other way than by itself: no rack that is there stands on it. */
export function goesByItself({ things }: Desk, versions: readonly RackVersion[]): boolean {
  const racks = things.flatMap(({ rack }) => rack ?? []);
  if (!racks.length) return true;
  const deleted = racks.map(id => versions.find(version => version.id === id)?.deletedAt);
  return deleted.every(Boolean) && deleted.some(at => at! >= LEFT_DESKS_SHOW_SINCE);
}
