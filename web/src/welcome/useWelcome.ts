import { useEffect } from 'react';
import { changePreference, usePreference } from '../client/preferences';
import { askedFor } from '../share/link/address';
import { welcomeDue, type Answer } from './due';
import { ARRIVED_WITH } from './visit';

const KEY = 'welcome';

/** Turning to one of these answers the welcome: a file, or a rack of one's own begun elsewhere. */
const ANSWERING = ['files.load', 'planning.new-rack', 'planning.import'];

/** Puts the welcome up again for who asks. */
export const showWelcomeAgain = () => changePreference<Answer>(KEY, null, () => 'open');

/** Whether the welcome still waits to be answered; other help holds back meanwhile. */
export function useWelcomePending(): boolean {
  const [answer] = usePreference<Answer>(KEY, null);
  return welcomeDue({ ...ARRIVED_WITH, answer, lookOnly: false });
}

/** The welcome is up while `open`, until it is answered here or by opening a file or a shared link. */
export function useWelcome(lookOnly: boolean, sheet: string | null): { open: boolean; answer(): void } {
  const [answer, keep] = usePreference<Answer>(KEY, null),
    open = welcomeDue({ ...ARRIVED_WITH, answer, lookOnly }),
    turnedAway = !!sheet && ANSWERING.includes(sheet.split(':')[0]!);
  useEffect(() => {
    // Kept at once, so that a reload before the answer asks again; a link instead of an answer ends it.
    if (open && answer === null) keep('open');
    if (answer === 'open' && ARRIVED_WITH.link) keep('done');
  }, [open, answer]);
  useEffect(() => {
    if (open && turnedAway) keep('done');
  }, [open, turnedAway]);
  useEffect(() => {
    const pasted = () => {
      if (open && askedFor(window.location.hash) !== null) keep('done');
    };
    window.addEventListener('hashchange', pasted);
    return () => window.removeEventListener('hashchange', pasted);
  }, [open]);
  return { open, answer: () => keep('done') };
}
