/** When to say something about data that only this browser keeps, and what. */
import type { Condition } from '../backend/keeping';

/** What this browser remembers about the user's work. Whatever deletes the work takes this along. */
export type Work = {
  /** Changes saved so far. */ saves: number;
  /** It has been said what becomes of the work, or a file saved. */ reminded: boolean;
  /** The latest file with everything: when it was saved, and how many of the changes it holds. */
  file?: { at: number; saves: number };
};

export const NO_WORK: Work = { saves: 0, reminded: false };
/** So many changes count as real work: fewer if the browser has not promised to keep them. */
const WORTH_A_FILE = { kept: 30, unkept: 8 };

/** Whether something was changed that no file holds. */
export const unfiled = ({ saves, file }: Work) => saves > (file?.saves ?? 0);

/** `full`: nearly out of space. `forgets`: the browser deletes it after a time away. `remind`: time for a file. */
export type Advice = 'full' | 'forgets' | 'remind' | null;

/** After a change was saved. A browser that deletes is said at once, any other after some real work, each once. */
export function adviceOnChange(work: Work, { kept, nearlyFull, forgets }: Condition): Advice {
  if (nearlyFull) return 'full';
  if (work.reminded || !unfiled(work)) return null;
  if (forgets) return 'forgets';
  return work.saves >= (kept ? WORTH_A_FILE.kept : WORTH_A_FILE.unkept) ? 'remind' : null;
}

/** On coming to the page. `told` says that this visit has heard it. */
export const adviceOnVisit = (work: Work, { forgets }: Condition, told: boolean): Advice =>
  forgets && !told && unfiled(work) ? 'forgets' : null;

const dayOf = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** How safe the work is, in a line: the latest file, and what the browser does with its own copy. */
export function howSafe(work: Work, { kept, forgets }: Condition, now: number): string {
  let file = 'Never saved to a file';
  if (work.file) {
    // Rounded, as a day with a change of the clocks is not quite 24 hours.
    const days = Math.round((dayOf(now) - dayOf(work.file.at)) / 86_400_000);
    const when = days <= 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
    file = `Last file ${when}${unfiled(work) ? ', changed since' : ''}`;
  }
  const browser = kept
    ? 'this browser keeps it'
    : forgets
      ? 'Safari deletes it after a week away'
      : 'this browser has not promised to keep it';
  return `${file} · ${browser}`;
}
