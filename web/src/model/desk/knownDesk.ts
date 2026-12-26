/** What of a desk from elsewhere can be shown here: gear this page does not have is left out, with its cables. */
import { SPEAKERS, type Desk } from '../../generated/contracts.ts';

export function knownDesk(desk: Desk, gear: ReadonlySet<string>): { desk: Desk; unknown: string[] } {
  const unknown = desk.things.flatMap(thing => (thing.gear && !gear.has(thing.gear) ? [thing.gear] : []));
  if (!unknown.length) return { desk, unknown };
  const things = desk.things.filter(thing => !thing.gear || gear.has(thing.gear)),
    here = new Set([SPEAKERS, ...things.map(({ id }) => id)]);
  const cables = desk.cables.filter(({ from, to }) => here.has(from.thing) && here.has(to.thing));
  return { desk: { ...desk, things, cables }, unknown: [...new Set(unknown)] };
}
