/**
 * The cables of a patch as they are counted and said: those of the rack at hand, and those of the desk, which have no
 * tags. Every total of cables is said here, so that it names what it counts.
 */
import type { Project } from '../generated/contracts.ts';
import { counted } from './counted.ts';

export type CableCount = { rack: number; desk: number; /** In the other racks of the desk. */ others?: number };

/** What the cables of the desk are called where only those with an end in the rack are counted. */
export const TO_THE_DESK = 'to the desk';

/** All of them, or with `among` only those of these ids. */
export function countCables(
  { patch: { connections } }: Pick<Project, 'patch'>,
  between: readonly { id: string }[],
  among: ReadonlySet<string> | null = null,
): CableCount {
  const count = (cables: readonly { id: string }[]) =>
    among ? cables.filter(({ id }) => among.has(id)).length : cables.length;
  return { rack: count(connections), desk: count(between) };
}

/** Of a list that may reach all over the desk: what is neither the rack's nor the desk's is another rack's. */
export function countEverywhere(
  rack: Pick<Project, 'patch'>,
  between: readonly { id: string }[],
  listed: ReadonlySet<string>,
): CableCount {
  const count = countCables(rack, between, listed);
  return { ...count, others: listed.size - count.rack - count.desk };
}

export const allCablesWords = ({ rack, desk, others }: CableCount, deskWords = 'on the desk'): string =>
  desk || others
    ? [`${rack} in the rack`, desk && `${desk} ${deskWords}`, others && `${others} in other racks`]
        .filter(Boolean)
        .join(' · ')
    : counted(rack, 'cable');

/** What a rack that is to go holds, as in "53 modules, 129 cables and 3 cables to the desk". */
export const heldWords = (modules: number, { rack, desk }: CableCount): string =>
  new Intl.ListFormat('en-GB').format([
    counted(modules, 'module'),
    counted(rack, 'cable'),
    ...(desk ? [`${counted(desk, 'cable')} ${TO_THE_DESK}`] : []),
  ]);

/** Where the patch guide is, for someone who does not see the rack fill up; `total` is the number of its steps. */
export const stepWords = (index: number, total: number, count: CableCount): string =>
  count.desk || count.others
    ? `step ${index + 1} of ${counted(total, 'cable')}: ${allCablesWords(count)}`
    : `step ${index + 1} of ${counted(total, 'cable')}`;

/** Where only the rack is counted and nothing around says so. */
export const rackCablesWords = (rack: number): string => `${counted(rack, 'cable')} in the rack`;

/** How many of all cables are shown. With cables on the desk it says which ones it counts. */
export function shownCablesWords(shown: CableCount, all: CableCount): string {
  if (!shown.rack && !shown.desk) return 'No cables';
  if (!all.desk) return `${shown.rack} of ${counted(all.rack, 'cable')}`;
  const rack = `${shown.rack} of ${counted(all.rack, 'rack cable')}`;
  return shown.desk ? `${rack} · ${shown.desk} of ${all.desk} on the desk` : rack;
}
