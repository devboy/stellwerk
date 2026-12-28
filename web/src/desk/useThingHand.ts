import { useState } from 'react';
import { aThing } from '../model/desk/thingWords.ts';
import { DESK_GRID, type DeskOp, type Place } from '../generated/contracts.ts';
import type { Point } from '../model/desk/outline.ts';
import { turnedBy } from '../model/desk/place.ts';
import { onDesk, studioOp, type StudioKind } from '../model/desk/studio.ts';
import { inSteps, placeAt, whyNot, type Standing } from '../model/desk/layout.ts';

/** `grip` is where it is held, from its middle; null until the pointer first says where it is. */
type Held = { thing: string; place: Place; grip: Point | null };

const same = (a: Place, b: Place) => a.x === b.x && a.z === b.z && (a.turn ?? 0) === (b.turn ?? 0);

/** A thing in the hand: it is moved and turned on the screen, and the desk changes once, when it is put down. */
export function useThingHand(
  standing: readonly Standing[],
  keptPlaces: readonly Standing[],
  /** What the studio does when racks and gear come to stand so. */
  makeWay: (after: readonly Standing[]) => DeskOp[],
  change: (ops: DeskOp[], title: string) => Promise<boolean>,
  notify: (text: string) => void,
) {
  const [held, setHeld] = useState<Held | null>(null);
  const before = held && standing.find(({ thing }) => thing.id === held.thing),
    now = before ? { ...before, place: held!.place } : null,
    // Racks and gear heed only each other; what is of the studio keeps off everything.
    things = standing.filter(item => !('studio' in item)),
    // Its loose modules find new places once it is down, so only its case has to fit.
    why =
      now &&
      ('studio' in now && !onDesk(now, things)
        ? 'The desk does not reach that far'
        : whyNot({ ...now, beside: [] }, 'studio' in now ? standing : [...things, ...keptPlaces]));
  const move = (at: (place: Place) => Place) => setHeld(current => current && { ...current, place: at(current.place) });

  return {
    /** The thing where it is aimed, or null with nothing held. */
    now,
    why,
    take(thing: string, grip: Point | null) {
      const taken = standing.find(item => item.thing.id === thing);
      // What is screwed to a rack is not carried about by itself.
      if (taken && !('hung' in taken && taken.hung)) setHeld({ thing, place: taken.place, grip });
    },
    /**
     * The thing goes along with the pointer from where it was taken hold of, and does not jump to it: a handle can be far
     * from the middle of what it moves, and above the desk.
     */
    aim(at: Point) {
      setHeld(current => {
        if (!current) return current;
        const { place } = current,
          grip = current.grip ?? { x: at.x - place.x, z: at.z - place.z };
        return { ...current, grip, place: placeAt(place, { x: at.x - grip.x, z: at.z - grip.z }) };
      });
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
      const turned = now.place.x === before.place.x && now.place.z === before.place.z,
        place = inSteps(now.place);
      await change(
        'studio' in now
          ? [...makeWay(things), studioOp(now.studio as StudioKind, place)]
          : [
              { place: { thing: now.thing.id, place } },
              ...makeWay(things.map(item => (item.thing.id === now.thing.id ? now : item))),
            ],
        `${turned ? 'Turned' : 'Moved'} ${aThing(now.name, now.thing)}`,
      );
      setHeld(current => (current?.thing === now.thing.id ? null : current));
    },
  };
}
export type ThingHand = ReturnType<typeof useThingHand>;
