import { useEffect, useMemo, useState } from 'react';
import { pageRacks } from '../../client/store/pageRacks.ts';
import { useKept } from '../../client/store/useKept.ts';
import type { Project } from '../../generated/contracts';

export type RackSize = { modules: number; cables: number };
const sizeOf = ({ case: { placements }, patch }: Project): RackSize => ({
  modules: placements.length,
  cables: patch.connections.length,
});

/**
 * How much is in each rack. The open one is read off the screen; of the others those that are `wanted` are read, and
 * keep what was last read while they are read again. A rack that cannot be read says why when it is opened; here it
 * just has no facts.
 */
export function useRackSizes(open: { id: string; project: Project } | null, wanted: readonly string[]) {
  const key = wanted.join();
  const source = useMemo(() => pageRacks.many(wanted), [key]);
  const read = useKept(source, held => held.value);
  const [sizes, setSizes] = useState<ReadonlyMap<string, RackSize>>(new Map());
  useEffect(() => {
    if (read?.size)
      setSizes(current => new Map([...current, ...[...read].map(([id, rack]) => [id, sizeOf(rack)] as const)]));
  }, [read]);
  const of = (id: string) => (open && id === open.id ? sizeOf(open.project) : sizes.get(id));
  return { of };
}
export type RackSizes = ReturnType<typeof useRackSizes>;
