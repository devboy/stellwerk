import { useEffect, useMemo, useState } from 'react';
import { pageRacks } from '../../client/store/pageRacks';
import { useKept } from '../../client/store/useKept';
import type { Project } from '../../generated/contracts';
import { messageOf } from '../../loading/parts';
import { AS_LOCKED, loadVersionNow } from './planningClient';

type Version = { project: Project | null; problem: string | null };
const NONE: Version = { project: null, problem: null };

/** A rack of the list as held. */
function useHeldRack(id: string | null): Version {
  const source = useMemo(() => pageRacks.rack(id ?? ''), [id]);
  const { value, trouble } = useKept(source, held => held, id !== null);
  return useMemo(
    () => (id === null ? NONE : { project: value, problem: value ? null : trouble }),
    [id, value, trouble],
  );
}

/** The real rack as it was locked, which is no rack of the list: read each time it is wanted. */
function useLockedRack(wanted: boolean): Version {
  const [loaded, setLoaded] = useState(NONE);
  useEffect(() => {
    if (!wanted) return;
    let current = true;
    setLoaded(NONE);
    loadVersionNow(AS_LOCKED).then(
      project => {
        if (current) setLoaded({ project, problem: null });
      },
      cause => {
        if (current) setLoaded({ project: null, problem: messageOf(cause) });
      },
    );
    return () => {
      current = false;
    };
  }, [wanted]);
  return wanted ? loaded : NONE;
}

/** The content of a version. The open one is given back as it is on the screen; another one is read when asked for. */
export function useVersionProject(id: string | null, open: { id: string; project: Project } | null): Version {
  const isOpen = id !== null && id === open?.id,
    locked = id === AS_LOCKED;
  const held = useHeldRack(isOpen || locked ? null : id),
    asLocked = useLockedRack(locked);
  if (isOpen) return { project: open.project, problem: null };
  return locked ? asLocked : held;
}
