/** What a window starts with, and what is remembered for that. */
import { OPEN_RACK_KEY } from '../../backend/local/names.ts';
import type { Document } from '../session';

/** The rack this window had open, for a reload, or else the one used last in this browser, for a new window. */
function lastRack(): Document | null {
  const stored = window.sessionStorage.getItem(OPEN_RACK_KEY) ?? window.localStorage.getItem(OPEN_RACK_KEY);
  try {
    return stored ? (JSON.parse(stored) as Document | null) : null;
  } catch {
    // One that cannot be read must not keep the app from opening.
    return null;
  }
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
    window.sessionStorage.setItem(OPEN_RACK_KEY, stored);
    window.localStorage.setItem(OPEN_RACK_KEY, stored);
  };
  remember();
  window.addEventListener('focus', remember);
  return () => window.removeEventListener('focus', remember);
}
