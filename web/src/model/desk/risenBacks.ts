/** Which devices have their backs folded up. This is the one place that says so. */
import type { DeskEnd, Endpoint, Gear } from '../../generated/contracts.ts';

export type RisingDesk = {
  things: readonly ({ id: string } & ({ kind: 'rack' } | { kind: 'gear'; gear: Pick<Gear, 'back'> }))[];
  cables: readonly { id: string; from: DeskEnd; to: DeskEnd; loose: Readonly<{ from: boolean; to: boolean }> }[];
  selectedCable: string | null;
  cableInHand?: object | null;
  /** The device the pointer has come to, see `backHold.ts`. */
  pointedBack: string | null;
  /** The jack or control that has the keyboard, or was clicked. */
  chosen: { thing: string; on: 'jack' | 'control'; id: string } | null;
};

/**
 * A back stands up for the cable in hand, on the device the pointer (or, by keys, the chosen jack) has taken it to; for
 * the chosen jack on it, so that it can be seen; for the chosen cable that is plugged into it; and for a step of the
 * patch guide, `step`, with an end on it. Else all lie flat.
 */
export function risenBacks(desk: RisingDesk, step: readonly Endpoint[]): readonly string[] {
  const onBack = (thing: string, port: string) =>
    desk.things.some(
      item => item.id === thing && item.kind === 'gear' && !!item.gear.back?.ports.some(({ id }) => id === port),
    );
  const up = new Set<string>();
  if (desk.cableInHand) {
    const taken = desk.pointedBack ?? (desk.chosen?.on === 'jack' ? desk.chosen.thing : null);
    if (taken) up.add(taken);
  }
  if (desk.chosen?.on === 'jack' && onBack(desk.chosen.thing, desk.chosen.id)) up.add(desk.chosen.thing);
  const chosen = desk.cables.find(({ id }) => id === desk.selectedCable);
  if (chosen)
    for (const side of ['from', 'to'] as const) {
      const { thing, port } = chosen[side];
      if (!chosen.loose[side] && onBack(thing, port)) up.add(thing);
    }
  for (const { instanceId, portId } of step) if (onBack(instanceId, portId)) up.add(instanceId);
  return [...up];
}
