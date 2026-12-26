/** The changes of a desk the studio makes, each with what it is called. */
import type { DeskCable, DeskOp, Gear } from '../generated/contracts.ts';
import { freePlace } from '../model/desk/freePlace.ts';
import type { Size } from '../model/desk/outline.ts';
import { inSteps, outlineOf, type Standing } from './layout.ts';

type Options = {
  change(ops: DeskOp[], title: string): Promise<boolean>;
  standing: readonly Standing[];
  cables: readonly DeskCable[];
  gear: ReadonlyMap<string, Gear>;
  say(text: string): void;
};

export function deskChanges({ change, standing, cables, gear, say }: Options) {
  /** Puts a new thing on the next free place and gives its id; no question is asked. */
  async function put(thing: { gear: string } | { rack: string }, name: string, size: Size): Promise<string | null> {
    const place = freePlace(
      size,
      'rack' in thing,
      standing.map(item => ({ outline: outlineOf(item), tall: item.thing.rack !== undefined })),
    );
    if (!place) {
      say('There is no room left on the desk');
      return null;
    }
    const id = crypto.randomUUID();
    const done = await change(
      [{ put: { thing: { id, ...thing, place: inSteps(place) } } }],
      `Put the ${name} on the desk`,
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
        ? change([{ takeAway: { thing: id } }], `Took the ${item.name} off the desk`)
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
