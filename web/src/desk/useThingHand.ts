import { useState } from 'react';
import { DESK_GRID, type DeskOp, type Place } from '../generated/contracts.ts';
import type { Point } from '../model/desk/outline.ts';
import { turnedBy } from '../model/desk/place.ts';
import { inSteps, placeAt, whyNot, type Standing } from './layout.ts';

type Held = { thing: string; place: Place; /** Where it is held, from its middle. */ grip: Point };

const same = (a: Place, b: Place) => a.x === b.x && a.z === b.z && (a.turn ?? 0) === (b.turn ?? 0);

/** A thing in the hand: it is moved and turned on the screen, and the desk changes once, when it is put down. */
export function useThingHand(
  standing: readonly Standing[],
  change: (ops: DeskOp[], title: string) => Promise<boolean>,
  notify: (text: string) => void,
) {
  const [held, setHeld] = useState<Held | null>(null);
  const before = held && standing.find(({ thing }) => thing.id === held.thing),
    now = before ? { ...before, place: held!.place } : null,
    why = now && whyNot(now, standing);
  const move = (at: (place: Place) => Place) => setHeld(current => current && { ...current, place: at(current.place) });

  return {
    /** The thing where it is aimed, or null with nothing held. */
    now,
    why,
    take(thing: string, grip: Point | null) {
      const taken = standing.find(item => item.thing.id === thing);
      if (taken?.thing.gear) setHeld({ thing, place: taken.place, grip: grip ?? { x: 0, z: 0 } });
    },
    aim(at: Point) {
      move(place => placeAt(place, { x: at.x - held!.grip.x, z: at.z - held!.grip.z }));
    },
    nudge(x: number, z: number) {
      move(place => placeAt(place, { x: place.x + x * DESK_GRID.stepMm, z: place.z + z * DESK_GRID.stepMm }));
    },
    turn(steps: number) {
      move(place => ({ ...place, turn: turnedBy(place.turn ?? 0, steps) }));
    },
    putBack: () => setHeld(null),
    async put() {
      if (!now || !before) return;
      if (why) {
        notify(why);
        return;
      }
      if (same(now.place, before.place)) return setHeld(null);
      const turned = now.place.x === before.place.x && now.place.z === before.place.z;
      await change(
        [{ place: { thing: now.thing.id, place: inSteps(now.place) } }],
        `${turned ? 'Turned' : 'Moved'} the ${now.name}`,
      );
      setHeld(current => (current?.thing === now.thing.id ? null : current));
    },
  };
}
export type ThingHand = ReturnType<typeof useThingHand>;
