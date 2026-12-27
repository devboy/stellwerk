import { messageOf } from '../../loading/parts.ts';
import { useEffect, useState } from 'react';
import type { Project } from '../../generated/contracts';
import { loadVersion } from './planningClient';

/** The content of a version. The open one is given back as it is on the screen; another one is loaded when asked for. */
export function useVersionProject(
  id: string | null,
  open: { id: string; project: Project } | null,
): { project: Project | null; problem: string | null } {
  const isOpen = id !== null && id === open?.id,
    [loaded, setLoaded] = useState<{ id: string; project: Project | null; problem: string | null } | null>(null);
  useEffect(() => {
    if (id === null || isOpen) return;
    let current = true;
    setLoaded(null);
    loadVersion(id).then(
      project => {
        if (current) setLoaded({ id, project, problem: null });
      },
      cause => {
        if (current) setLoaded({ id, project: null, problem: messageOf(cause) });
      },
    );
    return () => {
      current = false;
    };
  }, [id, isOpen]);
  if (isOpen) return { project: open.project, problem: null };
  return loaded && loaded.id === id ? loaded : { project: null, problem: null };
}
