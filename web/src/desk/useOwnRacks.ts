import { useMemo } from 'react';
import { pageRackList } from '../client/store/pageRackList.ts';
import { useKept } from '../client/store/useKept.ts';
import { deletedOnes, versions } from '../planning/model/workspace.ts';

export type OwnRack = { id: string; name: string };
/** `gone` are the deleted ones, by name, and `deleted` their ids. */
type OwnRacks = { racks: readonly OwnRack[]; gone: readonly OwnRack[]; deleted: ReadonlySet<string> };
const NONE: OwnRacks = { racks: [], gone: [], deleted: new Set() };

/** The racks of one's own as the list has them, and which are deleted, while the desk has to know. */
export function useOwnRacks(wanted: boolean): OwnRacks {
  const workspace = useKept(pageRackList, held => held.value, wanted);
  return useMemo(() => {
    if (!wanted || !workspace) return NONE;
    const named = ({ id, name }: OwnRack) => ({ id, name }),
      gone = deletedOnes(workspace).versions.map(named);
    return { racks: versions(workspace).map(named), gone, deleted: new Set(gone.map(({ id }) => id)) };
  }, [wanted, workspace]);
}
