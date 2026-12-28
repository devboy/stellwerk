import { useEffect, useRef, useState } from 'react';
import type { Project } from '../../generated/contracts.ts';
import type { Workbench } from '../../workbench/api.ts';
import { bounded } from '../studio/pictureWait.ts';
import { messageOf } from '../../loading/parts.ts';
import { openPhotoStudio, type PhotoStudio } from '../studio/photoStudio.ts';

function has3D(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

/**
 * Borrows the studio for as long as a component is shown; afterwards the view is as it was before. Null while it is not there yet, and for good once `refused` has
 * been told why. Closes the sheet where there is no 3D to photograph.
 */
export function usePhotoStudio(
  workbench: Workbench,
  project: Project | null,
  refused: (why: string) => void,
  /** The picture is framed in the 3D view, which is shown meanwhile. */
  seen = false,
): PhotoStudio | null {
  const [studio, setStudio] = useState<PhotoStudio | null>(null),
    now = useRef(workbench);
  now.current = workbench;
  useEffect(() => {
    if (!now.current.scene3D() && !has3D()) {
      now.current.openSheet(null);
      const of = project ? 'rack' : 'desk';
      now.current.notify({
        text: `Pictures of the ${of} need 3D, which this browser does not offer.`,
        tone: 'problem',
      });
      return;
    }
    const leaving = new AbortController(),
      giveStudioBack = now.current.borrowStudio(seen);
    let opened: PhotoStudio | null = null;
    void bounded(signal => openPhotoStudio(() => now.current.scene3D(), project, signal), leaving.signal).then(
      next => {
        if (leaving.signal.aborted) {
          void next?.close();
          return;
        }
        opened = next;
        setStudio(next);
      },
      error => {
        if (leaving.signal.aborted) return;
        console.error(error);
        refused(messageOf(error));
      },
    );
    return () => {
      leaving.abort();
      // The studio is taken down only once it has everything back.
      void Promise.resolve(opened?.close()).then(giveStudioBack);
    };
    // The picture shows what there is as it was when the camera came out, whatever is saved meanwhile.
  }, []);
  return studio;
}
