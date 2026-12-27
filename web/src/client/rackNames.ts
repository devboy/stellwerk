/**
 * What racks are called. The list of racks says so and nothing else does: a rack at hand carries no name of its own
 * that could be shown, so whoever wants to name one asks here.
 */
import { useSyncExternalStore } from 'react';

type Named = { id: string; name: string };
let names: ReadonlyMap<string, string> = new Map();
const watching = new Set<() => void>();
const subscribe = (run: () => void) => {
  watching.add(run);
  return () => void watching.delete(run);
};

/** Takes over what the list says about these racks. */
export function learnRackNames(racks: readonly Named[]) {
  if (racks.every(({ id, name }) => names.get(id) === name)) return;
  names = new Map([...names, ...racks.map(({ id, name }) => [id, name] as const)]);
  watching.forEach(run => run());
}

/** What the rack is called, as part of a sentence if that is not known. */
export const rackNameOf = (id: string): string => names.get(id) ?? 'your rack';

/** The same, for what is on the screen and has to follow a rename. */
export const useRackName = (id: string): string => useSyncExternalStore(subscribe, () => names.get(id) ?? '');
