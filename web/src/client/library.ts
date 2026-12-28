/**
 * The public library as this page has it: the list of all modules, and those asked for in full. There is one for all
 * open racks. A module keeps the form it first came in, so that it stays the same while the page is open.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { BackendError } from '../backend/errors.ts';
import { backend } from '../backend/index.ts';
import { untilAnswered } from '../backend/retrying.ts';
import type { Definition } from '../generated/contracts.ts';
import { listedModule, listedModules } from '../model/listing.ts';

const NONE: readonly Definition[] = [];
let listed: readonly Definition[] | null = null,
  listing: Promise<void> | null = null,
  /** Counts what has arrived, for those who show it. */
  arrived = 0;
const full = new Map<string, Definition>(),
  asked = new Map<string, Promise<void>>(),
  watching = new Set<() => void>();

const tell = () => {
  arrived++;
  watching.forEach(run => run());
};
const subscribe = (run: () => void) => {
  watching.add(run);
  return () => void watching.delete(run);
};

/** Asks for the list, once. */
export function listLibrary(): Promise<void> {
  return (listing ??= untilAnswered(() => backend().loadLibrary(), { onTrouble: console.warn }).then(({ modules }) => {
    listed = modules.map(listedModule);
    tell();
  }));
}

/** The list of the library, once it is here. */
export const listedLibrary = (): Promise<readonly Definition[]> => listLibrary().then(() => listed!);

/** A module of the library in full, if it is here already. */
export const libraryModule = (id: string): Definition | undefined => full.get(id);

/** How long someone who asked for a module waits for it. */
const PATIENCE_MS = 8_000;
const UNREACHED = 'The module could not be loaded. Check the connection and try again.';

/**
 * Asks for those of these modules that are not here yet, and settles when they all are; unknown ids are left out. It
 * fails, with words for the user, if they do not come in time. Whoever asks again then asks anew.
 */
export function loadModules(ids: readonly string[], patience = PATIENCE_MS): Promise<void> {
  const missing = ids.filter(id => !full.has(id) && !asked.has(id));
  if (missing.length) {
    const answered = backend()
      .loadModules({ ids: missing })
      .then(
        ({ modules }) => {
          for (const module of modules) full.set(module.id, module);
          tell();
        },
        cause => {
          for (const id of missing) asked.delete(id);
          throw cause instanceof BackendError ? cause : new Error(UNREACHED, { cause });
        },
      );
    answered.catch(() => undefined);
    for (const id of missing) asked.set(id, answered);
  }
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error(UNREACHED)), patience);
    Promise.all(ids.map(id => asked.get(id)))
      .then(() => resolve(), reject)
      .finally(() => clearTimeout(late));
  });
}

/** The list of the library, empty until it is here. It is only asked for once it is `wanted`, not at the start. */
export function useLibrary(wanted = true): { modules: readonly Definition[]; here: boolean } {
  const modules = useSyncExternalStore(subscribe, () => listed);
  useEffect(() => {
    if (wanted) void listLibrary();
  }, [wanted]);
  return { modules: modules ?? NONE, here: !!modules };
}

/** Changes whenever more of the library has arrived. */
export const useArrivals = () => useSyncExternalStore(subscribe, () => arrived);

/** Every module there is to see beside a rack that holds these. */
export const useListed = (held: readonly Definition[], wanted = true) =>
  listedModules(held, useLibrary(wanted).modules);

/** A module in full: as the rack holds it, or else as the library has it, once that is here. */
export const moduleInFull = (held: readonly Definition[], id: string): Definition | undefined =>
  held.find(module => module.id === id) ?? full.get(id);
