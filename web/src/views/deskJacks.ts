import type { DeskCable, DeskEnd, Endpoint } from '../generated/contracts.ts';
import { endpointOf } from '../model/desk/wiring.ts';
import type { DeskScene, DeskTarget } from './desk.ts';

/** The jack or pin that is pointed at on the desk, also where a plug is in it. */
export function pointedDeskEnd(cables: readonly DeskCable[], target: DeskTarget): DeskEnd | null {
  if (target.on === 'jack') return { thing: target.thing, instance: target.instance, port: target.id };
  if (target.on !== 'plug') return null;
  return cables.find(({ id }) => id === target.cable)?.[target.side] ?? null;
}

/** The same, as the scene's cables know it. */
export function pointedDeskJack(desk: Pick<DeskScene, 'atHand' | 'cables'>, target: DeskTarget): Endpoint | null {
  const end = pointedDeskEnd(desk.cables, target);
  return end && endpointOf(end, desk.atHand);
}
