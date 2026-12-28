/** What of a desk from elsewhere can be shown here: gear this page does not have is left out, with its cables. */
import type { Desk } from '../../generated/contracts.ts';
import { deskOfThings } from './inSight.ts';

export function knownDesk(desk: Desk, gear: ReadonlySet<string>): { desk: Desk; unknown: string[] } {
  const unknown = desk.things.flatMap(thing => (thing.gear && !gear.has(thing.gear) ? [thing.gear] : []));
  if (!unknown.length) return { desk, unknown };
  const things = desk.things.filter(thing => !thing.gear || gear.has(thing.gear));
  return { desk: deskOfThings(desk, things), unknown: [...new Set(unknown)] };
}
