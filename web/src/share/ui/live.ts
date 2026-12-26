import { useLayoutEffect } from 'react';

/** What an open screen can do right now, for keys that are registered before it opens. Null while it is closed. */
export type Live<Screen> = { current: Screen | null };

export function useLive<Screen>(live: Live<Screen>, screen: Screen) {
  useLayoutEffect(() => {
    live.current = screen;
  });
  useLayoutEffect(
    () => () => {
      live.current = null;
    },
    [],
  );
}
