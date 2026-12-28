import { useMemo } from 'react';
import { pageRackList } from '../client/store/pageRackList.ts';
import { useKept } from '../client/store/useKept.ts';
import { deletedOnes, versions } from '../planning/model/workspace.ts';

export type OwnRack = { id: string; name: string };
type OwnRacks = { racks: readonly OwnRack[]; deleted: ReadonlySet<string> };
const NONE: OwnRacks = { racks: [], deleted: new Set() };

/** The racks of one's own as the list has them, and which are deleted, while the desk has to know. */
export function useOwnRacks(wanted: boolean): OwnRacks {
  const workspace = useKept(pageRackList, held => held.value, wanted);
  return useMemo(
    () =>
      wanted && workspace
        ? {
            racks: versions(workspace).map(({ id, name }) => ({ id, name })),
            deleted: new Set(deletedOnes(workspace).versions.map(({ id }) => id)),
          }
        : NONE,
    [wanted, workspace],
  );
}
