import type { Connection, Endpoint, Placement } from '../../generated/contracts.ts';
import type { Placed } from '../../model/patched.ts';
import { createNames, type Names } from '../../model/names.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { isReal } from '../../model/placement.ts';
import { spotName } from '../../model/place.ts';
import { isPin } from '../../model/leads.ts';

/** Says in words what and where things are in one state of the rack. */
export type Places = Names & {
  /** As in "Top 1, HP 42". */
  of(instanceId: string): string;
  at(placement: Placement): string;
  hp(instanceId: string): number;
  jackExists(jack: Endpoint): boolean;
  role(jack: Endpoint): 'output' | 'input' | null;
  /** Whether it is a bare pin and no jack. */
  pin(jack: Endpoint): boolean;
};

/** The two ends of a cable as they are read: from the output to the input, whichever end was plugged in first. */
export function inReadingOrder(
  { role }: Pick<Places, 'role'>,
  { from, to }: Connection,
): readonly [Endpoint, Endpoint] {
  return (role(from) === 'input' && role(to) !== 'input') || (role(to) === 'output' && role(from) !== 'output')
    ? [to, from]
    : [from, to];
}

const ELSEWHERE = {
  owned: 'on the desk',
  'off-rack': 'on the desk',
  planned: 'not there yet',
  'source-only': 'not a real module',
} as const;

export function createPlaces(project: Placed): Places {
  const { instances, definitionOf, placements, rows } = indexProject(project),
    names = createNames(project);
  const at = (placement: Placement) => spotName(rows.get(placement.rowId), placement);
  const ROLES = { out: 'output', in: 'input', both: null, unknown: null } as const;
  return {
    ...names,
    at,
    pin: ({ instanceId, portId }) => isPin(definitionOf(instanceId)?.ports.find(({ id }) => id === portId)),
    role: ({ instanceId, portId }) =>
      ROLES[definitionOf(instanceId)?.ports.find(({ id }) => id === portId)?.direction ?? 'unknown'],
    of(id) {
      const placement = placements.get(id),
        instance = instances.get(id);
      return placement ? at(placement) : instance ? ELSEWHERE[instance.status] : 'not in this rack';
    },
    hp: id => definitionOf(id)?.hp ?? 0,
    jackExists: ({ instanceId, portId }) =>
      isReal(instances.get(instanceId) ?? { status: 'owned' }) &&
      !!definitionOf(instanceId)?.ports.some(({ id }) => id === portId),
  };
}
