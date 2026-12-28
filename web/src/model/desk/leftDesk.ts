import type { Desk } from '../../generated/contracts.ts';

/** What is said when a new rack lands on a desk of its own, or nothing where it joins the one in view. */
export const leftDeskWords = (rack: string, joins: boolean): string | null =>
  joins ? null : `${rack} is under Desks and racks`;

/**
 * The desks that are left without a rack when these racks go: each has devices, names one of them, and every other rack
 * it names is deleted already.
 */
export const leftWithoutRack = (
  desks: readonly Desk[],
  going: ReadonlySet<string>,
  deleted: ReadonlySet<string>,
): Desk[] =>
  desks.filter(
    ({ things }) =>
      things.some(({ gear }) => gear) &&
      things.some(({ rack }) => rack && going.has(rack)) &&
      things.every(({ rack }) => !rack || going.has(rack) || deleted.has(rack)),
  );
