import { useCallback, useEffect, useState } from 'react';
import type { Notice } from './api';

const SHOWN_MS = 6000;
type ShownNotice = Notice & { serial: number };

/** The one thing the studio has to say right now. A new one takes the place of the last. */
export function useNotices() {
  const [notice, setNotice] = useState<ShownNotice | null>(null);
  const notify = useCallback((next: Notice) => setNotice(last => ({ ...next, serial: (last?.serial ?? 0) + 1 })), []);
  const dismiss = useCallback(() => setNotice(null), []);
  useEffect(() => {
    if (!notice || notice.stays) return;
    const timer = window.setTimeout(dismiss, SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [notice, dismiss]);
  return { notice, notify, dismiss };
}
