import { useEffect, useState } from 'react';
import { afterFailure } from '../backend/retrying.ts';

/**
 * For a picture element that may not get its picture. Give it a key with `attempt` in it, so that it is made anew and
 * asks again, and call `failed` when it reports an error.
 */
export function useAskingAgain() {
  const [attempt, setAttempt] = useState(0),
    [failures, setFailures] = useState(0);
  useEffect(() => (failures ? afterFailure(failures, () => setAttempt(failures)) : undefined), [failures]);
  return { attempt, failed: () => setFailures(attempt + 1) };
}
