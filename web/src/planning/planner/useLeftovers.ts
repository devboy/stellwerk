import { useState } from 'react';
import type { Project } from '../../generated/contracts';
import type { PlacedPatch } from '../model/savedPatch';
import type { Leftovers } from '../usePlanner';

const patchKey = ({ patch }: Project) => JSON.stringify(patch);

/** What could not be placed of the patch opened last, as long as that patch is the one in the rack. */
export function useLeftovers(openId: string | null, project: Project | undefined) {
  const [leftovers, setLeftovers] = useState<{ found: Leftovers; versionId: string; before: string | null } | null>(
    null,
  );
  return {
    // Undoing the patch brings the one from before back, and with it there is nothing left over.
    found:
      project && leftovers?.versionId === openId && leftovers.before !== patchKey(project) ? leftovers.found : null,
    /** Told what opening a patch did to the project as it was. */
    note(
      { missing, lostControls, project: after }: PlacedPatch,
      patchName: string,
      versionId: string,
      before: Project,
    ) {
      setLeftovers(
        missing.length || lostControls.length
          ? {
              found: { missing, lostControls, patchName },
              versionId,
              before: after === before ? null : patchKey(before),
            }
          : null,
      );
    },
    forget: () => setLeftovers(null),
  };
}
