import { useEffect } from 'react';
import { loadPart } from '../loading/parts.ts';
import { pageRenderer } from './page/renderer.ts';

/** The parts of sharing that are loaded apart from the app, because most visits never open them. */
export const photoMode = () => loadPart(() => import('./ui/PhotoMode.tsx')),
  pageDesk = () => loadPart(() => import('./ui/PageDesk.tsx'));

/** Long enough after the start to be out of its way. */
const SETTLED_MS = 5000;

/**
 * Fetches them all a little after the start. A new version takes the old files off the server, and a page that is still
 * open then has everything it will ask for.
 */
export function usePartsAtHand() {
  useEffect(() => {
    const timer = setTimeout(() => {
      void Promise.all([photoMode(), pageDesk(), pageRenderer()]).then(() =>
        document.documentElement.toggleAttribute('data-parts-at-hand', true),
      );
    }, SETTLED_MS);
    return () => clearTimeout(timer);
  }, []);
}
