import { useEffect, useState } from 'react';
import { onSavedElsewhere, onSavedHere } from '../backend/windows.ts';
import { deletedOnes, versions } from '../planning/model/workspace.ts';
import { loadWorkspace } from '../planning/store/planningClient.ts';

export type OwnRack = { id: string; name: string };
type OwnRacks = { racks: readonly OwnRack[]; deleted: ReadonlySet<string> };
const NONE: OwnRacks = { racks: [], deleted: new Set() };

/** The racks of one's own as the list has them, and which are deleted, while the desk has to know. */
export function useOwnRacks(wanted: boolean): OwnRacks {
  const [own, setOwn] = useState(NONE);
  useEffect(() => {
    if (!wanted) return;
    const read = () =>
      void loadWorkspace().then(({ workspace }) =>
        setOwn({
          racks: versions(workspace).map(({ id, name }) => ({ id, name })),
          deleted: new Set(deletedOnes(workspace).versions.map(({ id }) => id)),
        }),
      );
    read();
    // A rack may be deleted, renamed or brought back at any time.
    const stop = [onSavedHere(read), onSavedElsewhere(read)];
    return () => stop.forEach(off => off());
  }, [wanted]);
  return wanted ? own : NONE;
}
