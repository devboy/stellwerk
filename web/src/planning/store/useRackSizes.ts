import { useCallback, useState } from 'react';
import type { Project } from '../../generated/contracts';
import { loadVersion } from './planningClient';

export type RackSize = { modules: number; cables: number };
const sizeOf = ({ case: { placements }, patch }: Project): RackSize => ({
  modules: placements.length,
  cables: patch.connections.length,
});

/**
 * How much is in each rack. The open one is read off the screen; the others are loaded when `read` asks for them, and
 * keep what was last read while they are loaded again.
 */
export function useRackSizes(open: { id: string; project: Project }) {
  const [sizes, setSizes] = useState<ReadonlyMap<string, RackSize>>(new Map());
  const read = useCallback((ids: readonly string[]) => {
    for (const id of ids)
      loadVersion(id).then(
        // A rack that cannot be read says why when it is opened; here it just has no facts.
        project => setSizes(current => new Map(current).set(id, sizeOf(project))),
        () => undefined,
      );
  }, []);
  const of = (id: string) => (id === open.id ? sizeOf(open.project) : sizes.get(id));
  return { of, read };
}
export type RackSizes = ReturnType<typeof useRackSizes>;
