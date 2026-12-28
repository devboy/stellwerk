import type { Desk, Gear } from '../../generated/contracts.ts';

/**
 * What a desk without a rack is called, wherever the name of a rack would stand: by what stands on it, its devices in
 * the order they were put there.
 */
export function deskTitle(devices: readonly string[]): string {
  const [first, ...rest] = devices;
  if (first === undefined) return 'New desk';
  return rest.length ? `${first} and ${rest.length} more` : first;
}

/** The devices on a desk by the names they go by; one the page does not know keeps its id. */
export const devicesOn = ({ things }: Pick<Desk, 'things'>, gear: ReadonlyMap<string, Gear>): string[] =>
  things.flatMap(thing => (thing.gear ? [gear.get(thing.gear)?.model ?? thing.gear] : []));
