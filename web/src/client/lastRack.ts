import type { Document } from './session';

const KEY = 'stellwerk.openRack';

/** The rack this window had open, for a reload, or else the one used last in this browser, for a new window. */
export function lastRack(): Document | null {
  const stored = window.sessionStorage.getItem(KEY) ?? window.localStorage.getItem(KEY);
  return stored ? (JSON.parse(stored) as Document | null) : null;
}

export function rememberRack(rack: Document | null) {
  const stored = JSON.stringify(rack);
  window.sessionStorage.setItem(KEY, stored);
  window.localStorage.setItem(KEY, stored);
}
