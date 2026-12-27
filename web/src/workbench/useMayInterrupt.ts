import { useEffect, useState } from 'react';
import { useWelcomePending } from '../welcome/useWelcome';
import type { Workbench } from './api';
import { mayInterrupt } from './mayInterrupt';

/** Whether the pointer is held down on the rack. */
function usePressingRack() {
  const [pressing, setPressing] = useState(false);
  useEffect(() => {
    const down = (event: PointerEvent) =>
      setPressing(event.target instanceof Element && !!event.target.closest('.rack-surface'));
    const up = () => setPressing(false);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);
  return pressing;
}

export function useMayInterrupt({ hand }: Pick<Workbench, 'hand'>): boolean {
  const pressing = usePressingRack(),
    helping = useWelcomePending();
  return mayInterrupt({ hand: hand.kind, pressing, helping });
}
