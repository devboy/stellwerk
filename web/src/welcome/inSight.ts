/** After a look around was chosen, the way to a rack of one's own stays named for as long as the page is open. */
import { useSyncExternalStore } from 'react';

let kept = false;
const listeners = new Set<() => void>();

export function keepNewRackInSight() {
  kept = true;
  listeners.forEach(listener => listener());
}

export const useNewRackInSight = () =>
  useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => kept,
  );
