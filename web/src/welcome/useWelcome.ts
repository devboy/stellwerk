import { useEffect } from 'react';
import { changePreference, usePreference } from '../client/preferences';
import { welcomeDue, type Answer } from './due';
import { ARRIVED_WITH } from './visit';

const KEY = 'welcome';

/** Puts the welcome up again for who asks. */
export const showWelcomeAgain = () => changePreference<Answer>(KEY, null, () => 'open');

/** The welcome is up while `open`; anything else the user turns to answers it, too. */
export function useWelcome(lookOnly: boolean, turnedAway: boolean): { open: boolean; answer(): void } {
  const [answer, keep] = usePreference<Answer>(KEY, null),
    open = welcomeDue({ ...ARRIVED_WITH, answer, lookOnly });
  useEffect(() => {
    if (open && answer === null) keep('open');
  }, [open, answer]);
  useEffect(() => {
    if (open && turnedAway) keep('done');
  }, [turnedAway]);
  return { open, answer: () => keep('done') };
}
