/** What a window starts with, and what is remembered for that. */
import type { Document } from '../session';

const KEY = 'stellwerk.openRack';

/** The rack this window had open, for a reload, or else the one used last in this browser, for a new window. */
function lastRack(): Document | null {
  const stored = window.sessionStorage.getItem(KEY) ?? window.localStorage.getItem(KEY);
  return stored ? (JSON.parse(stored) as Document | null) : null;
}

/** Takes the last rack into view. It may be gone, as after other data was opened: then the first one is taken. */
export function openLastRack(take: (rack: Document | null) => Promise<boolean>) {
  return take(lastRack()).then(opened => opened || take(null));
}

/**
 * Remembers the rack in view, now and whenever its window is come back to: switching to a rack uses it, and so does
 * coming back. Gives what stops that.
 */
export function rememberWhileShown(rack: Document | null): () => void {
  const remember = () => {
    const stored = JSON.stringify(rack);
    window.sessionStorage.setItem(KEY, stored);
    window.localStorage.setItem(KEY, stored);
  };
  remember();
  window.addEventListener('focus', remember);
  return () => window.removeEventListener('focus', remember);
}
