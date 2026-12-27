import { useEffect, useState } from 'react';

/** How far the opening is: the page or the 3D view is still opening, the flight is under way, or it has landed. */
export type Opening = 'opening' | 'arriving' | 'landed';

const now = (root: HTMLElement): Opening =>
  document.getElementById('start') || root.hasAttribute('data-opening')
    ? 'opening'
    : root.hasAttribute('data-arriving')
      ? 'arriving'
      : 'landed';

/** Once landed it stays so. */
export function useOpening(): Opening {
  const [opening, setOpening] = useState<Opening>('opening');
  useEffect(() => {
    const root = document.documentElement,
      look = () => {
        const next = now(root);
        setOpening(next);
        if (next === 'landed') watching.disconnect();
      },
      watching = new MutationObserver(look);
    watching.observe(root, { attributes: true, subtree: true, childList: true });
    look();
    return () => watching.disconnect();
  }, []);
  return opening;
}
