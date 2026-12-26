import { useState } from 'react';

type Edited = { id: string; /** Opened from outside the library, so finishing leads back there. */ visiting: boolean };

/** Which module definition is being edited. An unsaved draft is only left behind when the user says so. */
export function useDefinitionEditor() {
  const [current, setCurrent] = useState<Edited | null>(null);
  const [waiting, setWaiting] = useState<Edited | null>(null);
  const [dirty, setDirty] = useState(false);
  const show = (next: Edited | null) => {
    setCurrent(next);
    setDirty(false);
    setWaiting(null);
  };
  return {
    definitionId: current?.id ?? null,
    visiting: current?.visiting ?? false,
    waitingId: waiting?.id ?? null,
    dirty,
    setDirty,
    edit: (id: string, visiting = false) => {
      if (current?.id === id) return;
      if (current && dirty) setWaiting({ id, visiting });
      else show({ id, visiting });
    },
    switchToWaiting: () => show(waiting),
    keepCurrent: () => setWaiting(null),
    close: () => show(null),
  };
}

export type DefinitionEditor = ReturnType<typeof useDefinitionEditor>;
