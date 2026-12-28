/** What a window starts with, and what is remembered for that: a rack, or a desk by itself. */
import { OPEN_DESK_KEY, OPEN_RACK_KEY } from '../../backend/local/names.ts';
import type { Document } from '../session';

/** What cannot be read counts as nothing: it must not keep the app from opening. */
function read(stored: string | null): unknown {
  try {
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

/** The rack this window had open, for a reload, or else the one used last in this browser, for a new window. */
function lastRack(): Document | null {
  return read(
    window.sessionStorage.getItem(OPEN_RACK_KEY) ?? window.localStorage.getItem(OPEN_RACK_KEY),
  ) as Document | null;
}

/** The desk by itself that this window, or else this browser, had in view after any rack. */
function lastDesk(): string | null {
  for (const kind of ['sessionStorage', 'localStorage'] as const) {
    const desk = read(window[kind].getItem(OPEN_DESK_KEY));
    if (typeof desk === 'string') return desk;
    if (window[kind].getItem(OPEN_RACK_KEY) !== null) return null;
  }
  return null;
}

/**
 * Takes the last desk or rack into view. It may be gone, as after other data was opened: then the first rack is taken.
 */
export async function openLastRack(
  take: (rack: Document | null) => Promise<boolean>,
  takeDesk?: (desk: string) => Promise<boolean>,
) {
  const desk = takeDesk && lastDesk();
  return (await (desk ? takeDesk(desk) : take(lastRack()))) || take(null);
}

/**
 * Remembers what is in view, now and whenever its window is come back to: switching to a rack uses it, and so does
 * coming back. Gives what stops that.
 *
 * A rack is kept as older versions keep it, so that their tabs still find it; they leave the key of the desk alone.
 */
export function rememberWhileShown(shown: Document | { desk: string } | null): () => void {
  const remember = () => {
    for (const storage of [window.sessionStorage, window.localStorage]) {
      if (shown && 'desk' in shown) storage.setItem(OPEN_DESK_KEY, JSON.stringify(shown.desk));
      else {
        storage.setItem(OPEN_RACK_KEY, JSON.stringify(shown));
        if (storage.getItem(OPEN_DESK_KEY) !== null) storage.removeItem(OPEN_DESK_KEY);
      }
    }
  };
  remember();
  window.addEventListener('focus', remember);
  return () => window.removeEventListener('focus', remember);
}
