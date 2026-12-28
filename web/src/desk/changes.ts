/** The changes of a desk that are no edits: racks, and the notes of its cables. */
import type { DeskCable, DeskOp } from '../generated/contracts.ts';
import { aThing, withItsCables } from '../model/desk/thingWords.ts';
import { nextPlace } from '../model/desk/nextPlace.ts';
import type { Size } from '../model/desk/outline.ts';
import { inSteps, obstaclesOf, type Standing } from '../model/desk/layout.ts';

type Options = {
  change(ops: DeskOp[], title: string): Promise<boolean>;
  standing: readonly Standing[];
  keptPlaces: readonly Standing[];
  makeWay(after: readonly Standing[]): DeskOp[];
  cables: readonly DeskCable[];
  say(text: string): void;
};

export function deskChanges({ change, standing, keptPlaces, makeWay, cables, say }: Options) {
  /** Puts a rack on the next free place and gives its thing's id; no question is asked. */
  async function put(thing: { rack: string }, name: string, size: Size): Promise<string | null> {
    const place = nextPlace(size, true, obstaclesOf([...standing, ...keptPlaces]));
    if (!place) {
      say('There is no room left on the desk');
      return null;
    }
    const id = crypto.randomUUID();
    const added = { id, ...thing, place: inSteps(place) },
      there = { thing: added, name, size, beside: [], place };
    const done = await change(
      [{ put: { thing: added } }, ...makeWay([...standing, there])],
      `Added ${aThing(name, thing)}`,
    );
    return done ? id : null;
  }
  return {
    put,
    takeAway(id: string) {
      const item = standing.find(other => other.thing.id === id);
      return item
        ? change(
            [{ takeAway: { thing: id } }, ...makeWay(standing.filter(other => other !== item))],
            `Took ${withItsCables(
              aThing(item.name, item.thing),
              cables.filter(({ from, to }) => from.thing === id || to.thing === id).length,
            )} off the desk`,
          )
        : Promise.resolve(false);
    },
    noteCable(id: string, annotation: string) {
      const held = cables.find(cable => cable.id === id);
      return held
        ? change([{ style: { cable: id, color: held.color, annotation } }], 'Changed the note of the cable')
        : Promise.resolve(false);
    },
  };
}
