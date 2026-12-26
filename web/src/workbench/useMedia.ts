import { useCallback, useSyncExternalStore } from 'react';

/** Whether this media query matches, kept up to date. */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}

/** A phone or a small tablet: the rack can be looked at there, but working in it takes a mouse and keys. */
export const SMALL_TOUCH = '(pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height: 500px)';
/** A window with no height to spare, such as a phone on its side. */
export const SHORT = '(max-height: 500px)';
export const LESS_MOTION = '(prefers-reduced-motion: reduce)';
