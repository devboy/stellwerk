/**
 * The cables of a patch as they are counted and said: those of the rack at hand, and those of the desk, which have no
 * tags.
 */
import type { Project } from '../generated/contracts.ts';
import { counted } from './counted.ts';

export type CableCount = { rack: number; desk: number };

/** All of them, or with `among` only those of these ids. */
export function countCables(
  { patch: { connections } }: Project,
  between: readonly { id: string }[],
  among: ReadonlySet<string> | null = null,
): CableCount {
  const count = (cables: readonly { id: string }[]) =>
    among ? cables.filter(({ id }) => among.has(id)).length : cables.length;
  return { rack: count(connections), desk: count(between) };
}

export const allCablesWords = ({ rack, desk }: CableCount): string =>
  desk ? `${rack} in the rack · ${desk} on the desk` : counted(rack, 'cable');

/** How many of all cables are shown. With cables on the desk it says which ones it counts. */
export function shownCablesWords(shown: CableCount, all: CableCount): string {
  if (!shown.rack && !shown.desk) return 'No cables';
  if (!all.desk) return `${shown.rack} of ${counted(all.rack, 'cable')}`;
  const rack = `${shown.rack} of ${counted(all.rack, 'rack cable')}`;
  return shown.desk ? `${rack} · ${shown.desk} of ${all.desk} on the desk` : rack;
}
