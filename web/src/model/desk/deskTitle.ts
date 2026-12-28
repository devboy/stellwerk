import type { Desk, Gear } from '../../generated/contracts.ts';

/**
 * What a desk is called: by the name the user gave it, or else by what stands on it, its racks, or without one its
 * devices, each in the order they were put there.
 */
export function deskTitle({
  name,
  racks = [],
  devices = [],
}: {
  name?: string;
  racks?: readonly string[];
  devices?: readonly string[];
}): string {
  if (name) return name;
  if (racks.length) return racks.join(' and ');
  const [first, ...rest] = devices;
  if (first === undefined) return 'New desk';
  return rest.length ? `${first} and ${rest.length} more` : first;
}

/** The devices on a desk by the names they go by; one the page does not know keeps its id. */
export const devicesOn = ({ things }: Pick<Desk, 'things'>, gear: ReadonlyMap<string, Gear>): string[] =>
  things.flatMap(thing => (thing.gear ? [gear.get(thing.gear)?.model ?? thing.gear] : []));
