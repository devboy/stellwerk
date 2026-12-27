/**
 * The one way to a part of the app that is loaded when it is first wanted. A release takes the files of the version
 * before off the server, so a page that was open then may find a part gone: that is noted here, and never thrown.
 */
import { isStaleBuild } from './stale.ts';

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
