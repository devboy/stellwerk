import { useEffect, useState } from 'react';
import { loadWorkspace } from '../planning/store/planningClient.ts';

export type OwnRack = { id: string; name: string };
const NONE: readonly OwnRack[] = [];

/** The racks of one's own, as the list has them, while something is being chosen from them. */
export function useOwnRacks(wanted: boolean): readonly OwnRack[] {
  const [racks, setRacks] = useState(NONE);
  useEffect(() => {
    if (wanted)
      void loadWorkspace().then(({ workspace }) =>
        setRacks(workspace.versions.filter(({ deletedAt }) => !deletedAt).map(({ id, name }) => ({ id, name }))),
      );
  }, [wanted]);
  return wanted ? racks : NONE;
}
