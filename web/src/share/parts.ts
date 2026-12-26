import { useEffect } from 'react';
import { pageRenderer } from './page/renderer.ts';

/** The parts of sharing that are loaded apart from the app, because most visits never open them. */
export const photoMode = () => import('./ui/PhotoMode.tsx'),
  pageDesk = () => import('./ui/PageDesk.tsx');

/** Long enough after the start to be out of its way. */
const SETTLED_MS = 5000;

/**
 * Fetches them all a little after the start. A new version takes the old files off the server, and a page that is still
 * open then has everything it will ask for. One that fails here is asked for again when it is opened.
 */
export function usePartsAtHand() {
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const part of [photoMode, pageDesk, pageRenderer]) part().catch(() => undefined);
    }, SETTLED_MS);
    return () => clearTimeout(timer);
  }, []);
}
