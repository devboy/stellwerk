import { useSyncExternalStore } from 'react';
import type { Held, Reading } from './held.ts';

const unread = () => () => {};

/**
 * Reads one part of what the store keeps, and draws anew only when that part is another one. `select` picks a part of
 * what is held; what has to be worked out from it goes through `useMemo`. While not `wanted`, nothing is listened to
 * and nothing is read on this reader's account.
 */
export function useKept<Value, Part>(source: Reading<Value>, select: (held: Held<Value>) => Part, wanted = true): Part {
  return useSyncExternalStore(wanted ? source.subscribe : unread, () => select(source.held()));
}
