import { useMemo, useRef, useState } from 'react';
import type { RackScene } from '../rack3d/rackScene';
import type { Pointed } from '../views/scene';

/** What the views tell about themselves: what is under the pointer, what can be seen, and the 3D scene once it is there. */
export function useViewReports() {
  const [holderSeen, setHolderSeen] = useState(false);
  const [rackInView, setRackInView] = useState(true);
  const listeners = useRef(new Set<() => void>()),
    pointed = useRef<Pointed | null>(null),
    scene3D = useRef<RackScene | null>(null);
  const heard = useMemo(
    () => ({
      pointed: () => pointed.current,
      onPointed: (listener: () => void) => {
        listeners.current.add(listener);
        return () => void listeners.current.delete(listener);
      },
      scene3D: () => scene3D.current,
      onPoint: (next: Pointed | null) => {
        pointed.current = next;
        listeners.current.forEach(listener => listener());
      },
      onScene3D: (next: RackScene | null) => {
        scene3D.current = next;
      },
      onHolderSeen: setHolderSeen,
      onRackInView: setRackInView,
    }),
    [],
  );
  return { ...heard, holderSeen, rackInView };
}
