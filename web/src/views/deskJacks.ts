import type { Endpoint } from '../generated/contracts.ts';
import { endpointOf } from '../model/desk/wiring.ts';
import type { DeskScene, DeskTarget } from './desk.ts';

/** The jack of the desk that is pointed at, also where a plug is in it, as the scene's cables know it. */
export function pointedDeskJack(desk: Pick<DeskScene, 'atHand' | 'cables'>, target: DeskTarget): Endpoint | null {
  if (target.on === 'jack') return endpointOf({ ...target, port: target.id }, desk.atHand);
  if (target.on !== 'plug') return null;
  const cable = desk.cables.find(({ id }) => id === target.cable);
  return cable ? endpointOf(cable[target.side], desk.atHand) : null;
}
