import { useEffect, useRef } from 'react';
import type { Feature, Workbench } from '../workbench/api';
import { usePreference } from '../client/preferences';
import { soundBetween, type Audible } from './handSounds';
import { createSounds } from './sounds';

/** Saving a change and emptying the hand are one step for the user, but may come one after the other. */
const ONE_STEP_MS = 150;

/** Whether plugs and modules are to be heard. Off unless the user turns it on. */
export const useSoundSwitch = () => usePreference('sounds', false);

/** Lets plugs and panels be heard, if the user wants that. */
export function useSounds({ hand, project }: Workbench): Feature {
  const [on, setOn] = useSoundSwitch(),
    player = useRef<ReturnType<typeof createSounds> | null>(null);
  const now: Audible = { hand, connections: project.patch.connections, placements: project.case.placements },
    before = useRef(now),
    last = useRef(-Infinity);
  useEffect(() => {
    const sound = on && soundBetween(before.current, now);
    before.current = now;
    if (!sound || performance.now() - last.current < ONE_STEP_MS) return;
    last.current = performance.now();
    (player.current ??= createSounds()).play(sound);
  }, [on, now.hand, now.connections, now.placements]);
  useEffect(
    () => () => {
      player.current?.dispose();
      player.current = null;
    },
    [],
  );
  return {
    actions: [
      {
        id: 'studio.sounds',
        title: on ? 'Turn sounds off' : 'Turn sounds on',
        group: 'Studio',
        words: 'audio quiet click plug mute',
        run: () => setOn(!on),
      },
    ],
  };
}
