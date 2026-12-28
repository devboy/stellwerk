import type { Document } from './session';
import { OPEN_RACK_KEY } from '../backend/local/names.ts';

/** The rack this window had open, for a reload, or else the one used last in this browser, for a new window. */
export function lastRack(): Document | null {
  const stored = window.sessionStorage.getItem(OPEN_RACK_KEY) ?? window.localStorage.getItem(OPEN_RACK_KEY);
  try {
    return stored ? (JSON.parse(stored) as Document | null) : null;
  } catch {
    // One that cannot be read must not keep the app from opening.
    return null;
  }
}

export function rememberRack(rack: Document | null) {
  const stored = JSON.stringify(rack);
  window.sessionStorage.setItem(OPEN_RACK_KEY, stored);
  window.localStorage.setItem(OPEN_RACK_KEY, stored);
}
