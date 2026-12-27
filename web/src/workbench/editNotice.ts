/** What is said when an edit of a click was not made and nothing else says why. */
import type { Outcome } from '../model/edits/list.ts';
import { NO_ROOM_ON_DESK } from '../model/edits/words.ts';
import type { Notice } from './api.ts';

export function editNotice({ refused, why }: Extract<Outcome, { done: false }>): Notice | null {
  // Nothing to do, or a failed write, which the session shows.
  if (why === 'unchanged' || why === 'failed') return null;
  // A full desk is no fault of the user's.
  return refused === NO_ROOM_ON_DESK ? { text: refused } : { text: refused, tone: 'problem' };
}
