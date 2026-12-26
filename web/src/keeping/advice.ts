/** When to say something about data that only this browser keeps. */

/** What this browser remembers about the user's work. */
export type Work = {
  /** Changes saved so far. */ saves: number;
  /** The reminder was shown, or a file saved. */ reminded: boolean;
};

export const NO_WORK: Work = { saves: 0, reminded: false };
/** So many changes count as real work: fewer if the browser has not promised to keep them. */
const WORTH_A_FILE = { kept: 30, unkept: 8 };

export function advice(
  work: Work,
  { kept, nearlyFull }: { kept: boolean; nearlyFull: boolean },
): 'full' | 'remind' | null {
  if (nearlyFull) return 'full';
  return !work.reminded && work.saves >= (kept ? WORTH_A_FILE.kept : WORTH_A_FILE.unkept) ? 'remind' : null;
}
