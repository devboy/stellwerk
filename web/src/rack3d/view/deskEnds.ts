import type { Connection, DeskEnd, Endpoint } from '../../generated/contracts.ts';
import { scoped } from '../../model/desk/ends.ts';
import type { DeskScene } from '../../views/desk.ts';

/** Stands for no thing: a plug that lies loose beside one. */
export const LOOSE = 'loose';

/** A jack of the desk as the cables of the scene know it. */
export function endpointOf({ thing, instance, port }: DeskEnd, atHand: string): Endpoint {
  if (instance === undefined) return { instanceId: thing, portId: port };
  return { instanceId: thing === atHand ? instance : scoped(thing, instance), portId: port };
}

/** The cables between things. An end whose jack is gone is plugged into nothing beside its thing. */
export function deskConnections({ cables, atHand, cableInHand }: DeskScene): Connection[] {
  return cables
    .filter(({ id }) => id !== cableInHand?.cable)
    .map(({ id, from, to, color, loose }) => ({
      id,
      color,
      from: loose.from ? { instanceId: LOOSE, portId: scoped(id, 'from') } : endpointOf(from, atHand),
      to: loose.to ? { instanceId: LOOSE, portId: scoped(id, 'to') } : endpointOf(to, atHand),
    }));
}
