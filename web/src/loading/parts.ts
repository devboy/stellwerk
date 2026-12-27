/**
 * The one way to a part of the app that is loaded when it is first wanted. A release takes the files of the version
 * before off the server, so a page that was open then may find a part gone: that is noted here, and never thrown.
 */
import { isLoadFailure, isStaleBuild } from './stale.ts';

export type Release = {
  /** A new version is out. */ outdated: boolean;
  /** A reload was asked for. */ reload: boolean;
};

let release: Release = { outdated: false, reload: false };
const listeners = new Set<() => void>();
function note(change: Partial<Release>) {
  release = { ...release, ...change };
  for (const listener of listeners) listener();
}

export const releaseState = () => release;
export function onRelease(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
/** The page is loaded anew as soon as what is being saved is stored. */
export const askForReload = () => note({ reload: true });
export const forgetNewVersion = () => note({ outdated: false });

/** A file of the app that did not come where no error says why, as a worker's script does. */
export function missed(message?: string) {
  if (navigator.onLine && (!message || isLoadFailure(message))) note({ outdated: true });
}

/** What went wrong, in words for the screen: never the browser's own about a part that did not come. */
export function messageOf(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (!isLoadFailure(message)) return message;
  missed(message);
  return navigator.onLine
    ? 'A new version of Stellwerk is out. Reload the page.'
    : 'Something did not load. Reload the page.';
}

// Vite says it too, also for a style sheet or a preload that goes with a part.
if (typeof window !== 'undefined')
  window.addEventListener('vite:preloadError', event =>
    missed((event as Event & { payload?: Error }).payload?.message),
  );

/** The part, or null if it can't be had: then only a reload brings it. */
export async function loadPart<Part>(load: () => Promise<Part>): Promise<Part | null> {
  try {
    return await load();
  } catch (cause) {
    if (isStaleBuild(cause, navigator.onLine)) note({ outdated: true });
    else console.error(cause);
    return null;
  }
}
