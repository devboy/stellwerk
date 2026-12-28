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
export function useSounds({ hand, rack, desk }: Workbench): Feature {
  const [on, setOn] = useSoundSwitch(),
    player = useRef<ReturnType<typeof createSounds> | null>(null);
  /** A rack is heard by its own plugs and panels; without one, those of the desk are. */
  const now: (Audible & { ofRack: boolean }) | null = rack
      ? {
          ofRack: true,
          hand,
          connections: rack.project.patch.connections,
          placements: rack.project.case.placements,
        }
      : desk && { ofRack: false, hand, connections: desk.cables, placements: desk.things },
    before = useRef(now),
    last = useRef(-Infinity);
  useEffect(() => {
    // A rack that comes or goes is not heard.
    const sound =
      on && before.current && now && before.current.ofRack === now.ofRack && soundBetween(before.current, now);
    before.current = now;
    if (!sound || performance.now() - last.current < ONE_STEP_MS) return;
    last.current = performance.now();
    (player.current ??= createSounds()).play(sound);
  }, [on, now?.hand, now?.connections, now?.placements]);
  useEffect(
    () => () => {
      player.current?.dispose();
      player.current = null;
    },
    [],
  );
  if (!now) return { actions: [] };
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
