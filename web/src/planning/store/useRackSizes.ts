import { useCallback, useState } from 'react';
import { pageRacks } from '../../client/store/pageRacks';
import type { Project } from '../../generated/contracts';

export type RackSize = { modules: number; cables: number };
const sizeOf = ({ case: { placements }, patch }: Project): RackSize => ({
  modules: placements.length,
  cables: patch.connections.length,
});

/**
 * How much is in each rack. The open one is read off the screen; the others are read when `read` asks for them, and
 * keep what was last read while they are read again.
 */
export function useRackSizes(open: { id: string; project: Project }) {
  const [sizes, setSizes] = useState<ReadonlyMap<string, RackSize>>(new Map());
  const read = useCallback((ids: readonly string[]) => {
    for (const id of ids)
      void pageRacks.refresh(id).then(({ value, trouble }) => {
        // A rack that cannot be read says why when it is opened; here it just has no new facts.
        if (value && !trouble) setSizes(current => new Map(current).set(id, sizeOf(value)));
      });
  }, []);
  const of = (id: string) => (id === open.id ? sizeOf(open.project) : sizes.get(id));
  return { of, read };
}
export type RackSizes = ReturnType<typeof useRackSizes>;
