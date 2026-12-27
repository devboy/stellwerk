/** The changes of a desk the studio makes, each with what it is called. */
import type { DeskCable, DeskOp, Gear } from '../generated/contracts.ts';
import { aThing, withItsCables } from '../model/desk/thingWords.ts';
import { freePlace } from '../model/desk/freePlace.ts';
import type { Size } from '../model/desk/outline.ts';
import { inSteps, obstaclesOf, type Standing } from './layout.ts';

type Options = {
  change(ops: DeskOp[], title: string): Promise<boolean>;
  standing: readonly Standing[];
  makeWay(after: readonly Standing[]): DeskOp[];
  cables: readonly DeskCable[];
  gear: ReadonlyMap<string, Gear>;
  say(text: string): void;
};

export function deskChanges({ change, standing, makeWay, cables, gear, say }: Options) {
  /** Puts a new thing on the next free place and gives its id; no question is asked. */
  async function put(thing: { gear: string } | { rack: string }, name: string, size: Size): Promise<string | null> {
    const place = freePlace(size, 'rack' in thing, obstaclesOf(standing));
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
    putGear(id: string) {
      const device = gear.get(id);
      return device
        ? put({ gear: id }, device.model, { width: device.size.widthMm, depth: device.size.depthMm })
        : Promise.resolve(null);
    },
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
    removeCable: (id: string) => change([{ disconnect: { cable: id } }], 'Removed the cable'),
    styleCable(id: string, style: { color?: string; annotation?: string }) {
      const held = cables.find(cable => cable.id === id);
      return held
        ? change(
            [{ style: { cable: id, color: held.color, annotation: held.annotation, ...style } }],
            style.color ? 'Coloured the cable' : 'Changed the note of the cable',
          )
        : Promise.resolve(false);
    },
  };
}
