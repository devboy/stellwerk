import { useSyncExternalStore } from 'react';
import type { Workbench } from './api';

/** The module under the pointer, told anew only when it is another one. */
export function usePointedModule({ onPointed, pointed }: Pick<Workbench, 'onPointed' | 'pointed'>): string | null {
  return useSyncExternalStore(onPointed, () => {
    const target = pointed()?.target;
    return target && 'instanceId' in target ? (target.instanceId ?? null) : null;
  });
}
