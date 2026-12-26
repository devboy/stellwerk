/** The shipped gear as this page has it: asked for once, and only when a desk or the choice for it wants it. */
import { useEffect, useSyncExternalStore } from 'react';
import { backend } from '../backend/index.ts';
import { untilAnswered } from '../backend/retrying.ts';
import type { Gear } from '../generated/contracts.ts';

const NONE: readonly Gear[] = [];
let gear: readonly Gear[] = NONE,
  asked = false;
const watching = new Set<() => void>();
const subscribe = (run: () => void) => {
  watching.add(run);
  return () => void watching.delete(run);
};

export function useGear(wanted: boolean): readonly Gear[] {
  useEffect(() => {
    if (!wanted || asked) return;
    asked = true;
    void untilAnswered(() => backend().loadGear(), { onTrouble: console.warn }).then(answer => {
      gear = answer.gear;
      watching.forEach(run => run());
    });
  }, [wanted]);
  return useSyncExternalStore(subscribe, () => gear);
}
