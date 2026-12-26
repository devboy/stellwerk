import { useEffect, useState } from 'react';

const BUSY = ['data-opening', 'data-arriving'];

/** Whether the opening is over: the 3D view has opened and the flight has landed. */
export function useSettled(): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const root = document.documentElement,
      look = () => {
        if (document.getElementById('start') || BUSY.some(name => root.hasAttribute(name))) return;
        setSettled(true);
        watching.disconnect();
      },
      watching = new MutationObserver(look);
    watching.observe(root, { attributes: true, subtree: true, childList: true });
    look();
    return () => watching.disconnect();
  }, []);
  return settled;
}
