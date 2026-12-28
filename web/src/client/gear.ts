/** The shipped gear as this page has it: asked for once, and only when a desk or the choice for it wants it. */
import { useEffect, useSyncExternalStore } from 'react';
import { backend } from '../backend/index.ts';
import { untilAnswered } from '../backend/retrying.ts';
import type { Gear } from '../generated/contracts.ts';

const NONE: readonly Gear[] = [];
let gear: readonly Gear[] = NONE,
  loading: Promise<readonly Gear[]> | null = null;
const watching = new Set<() => void>();
const subscribe = (run: () => void) => {
  watching.add(run);
  return () => void watching.delete(run);
};

/** The shipped gear, asked for once. */
export function loadGear(): Promise<readonly Gear[]> {
  return (loading ??= untilAnswered(() => backend().loadGear(), { onTrouble: console.warn }).then(answer => {
    gear = answer.gear;
    watching.forEach(run => run());
    return gear;
  }));
}

export function useGear(wanted: boolean): readonly Gear[] {
  useEffect(() => {
    if (wanted) void loadGear();
  }, [wanted]);
  return useSyncExternalStore(subscribe, () => gear);
}
