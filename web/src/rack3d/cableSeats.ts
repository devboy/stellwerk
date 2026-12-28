import * as THREE from 'three';
import type { Connection, Endpoint } from '../generated/contracts.ts';
import type { CableInHand, CableSide } from '../model/cableInHand.ts';
import { chooseExits, type CoveredPlug, type Solid } from './cableExits.ts';
import { fanClips } from './clipFan.ts';
import type { CableAnchor } from './cableRoute.ts';
import { STACK_HEIGHT, STACKABLE } from './plugShapes.ts';

export function endpointKey(endpoint: Endpoint) {
  return `${endpoint.instanceId}\u0000${endpoint.portId}`;
}
export const seatKey = (cableId: string, side: CableSide) => `${cableId}\u0000${side}`;

/** What each plug sits on, and where the next plug would go on each jack. */
export type CableSeats = {
  plugs: ReadonlyMap<string, CableAnchor>;
  next: ReadonlyMap<string, CableAnchor>;
  counts: ReadonlyMap<string, number>;
  /** The topmost plug on each jack, by its seat key. */
  tops: ReadonlyMap<string, string>;
};
/** Holds the place of the plug in the user's hand. */
const FREE_PLACE = 'free';
/** The seat key of the plugged end of a new cable that is still in the user's hand. */
export const NEW_CABLE = 'new';

/** Higher stacks are drawn no higher than this. */
export const MOST_LEVELS = 4;
/**
 * Seats the plugs: clips fan out around their pin, see `fanClips`, and plugs stack on their jack in the order of the
 * connections, the first at the bottom. A plug with another one on
 * it lets its cable out sideways. The place of a plug that was pulled out stays free as long as it is in the hand,
 * because it goes back there; the plugged end of a new cable in hand is already on top.
 */
export function seatCables(
  connections: readonly Connection[],
  jacks: ReadonlyMap<string, CableAnchor>,
  hand?: CableInHand | null,
  knobs: readonly Solid[] = [],
  /** Where the thing with these jacks stands. */
  standsAt: (instanceId: string) => THREE.Matrix4 | null = () => null,
): CableSeats {
  const stacks = new Map<string, string[]>(),
    /** The jack or pin at the other end of each plug's cable. */ farEnds = new Map<string, string>();
  for (const cable of connections)
    for (const side of ['from', 'to'] as const) {
      const pulled = hand?.kind === 'replug' && hand.cableId === cable.id && hand.side === side;
      const key = endpointKey(cable[side]),
        stack = stacks.get(key),
        plug = pulled ? FREE_PLACE : seatKey(cable.id, side);
      if (stack) stack.push(plug);
      else stacks.set(key, [plug]);
      farEnds.set(plug, endpointKey(cable[side === 'from' ? 'to' : 'from']));
    }
  if (hand?.kind === 'new')
    stacks.set(endpointKey(hand.from), [...(stacks.get(endpointKey(hand.from)) ?? []), NEW_CABLE]);
  const tops = new Map<string, string>();
  const plugs = new Map<string, CableAnchor>(),
    next = new Map<string, CableAnchor>(jacks),
    counts = new Map<string, number>();
  const columns = new Map<string, Solid>(),
    covered = new Map<string, CoveredPlug>();
  for (const [key, stack] of stacks) {
    const jack = jacks.get(key);
    if (!jack) continue;
    const free = stack.indexOf(FREE_PLACE),
      plugged = stack.filter(plug => plug !== FREE_PLACE);
    if (plugged.length) {
      counts.set(key, plugged.length);
      tops.set(key, plugged.at(-1)!);
    }
    if (jack.socket === 'pin') {
      // One more than are on it, so that there is a seat for the next.
      const fan = fanClips(
        jack,
        [...stack, undefined].map(plug => jacks.get((plug && farEnds.get(plug)) ?? '')?.position ?? null),
      );
      stack.forEach((plug, level) => {
        if (level !== free) plugs.set(plug, fan[level]!);
      });
      next.set(key, fan[free < 0 ? stack.length : free]!);
      continue;
    }
    const at = (level: number): CableAnchor => ({
      position: jack.position.clone().addScaledVector(jack.normal, Math.min(level, MOST_LEVELS - 1) * STACK_HEIGHT),
      normal: jack.normal,
      ...(jack.socket && { socket: jack.socket }),
      ...(level > 0 && { onPlug: true }),
    });
    // Every plug on the jack, one above the other, with the top one's relief above them.
    const top = Math.min(stack.length, MOST_LEVELS) * STACK_HEIGHT + STACK_HEIGHT;
    columns.set(key, {
      from: jack.position.clone(),
      to: jack.position.clone().addScaledVector(jack.normal, top),
      radius: STACKABLE.radius,
    });
    stack.forEach((plug, level) => {
      if (level === free) return;
      const seat = at(level);
      plugs.set(plug, seat);
      if (level < stack.length - 1)
        covered.set(plug, { key: plug, jack: key, seat: seat.position, normal: jack.normal, toward: null });
    });
    next.set(key, at(free < 0 ? stack.length : free));
  }
  // In the order of the cables, so that a new one, which comes last, turns nothing that need not turn.
  const inOrder = connections.flatMap(cable =>
    (['from', 'to'] as const).flatMap(side => {
      const plug = covered.get(seatKey(cable.id, side));
      const toward = jacks.get(endpointKey(cable[side === 'from' ? 'to' : 'from']))?.position ?? null;
      return plug ? [{ ...plug, toward, stand: standsAt(cable[side].instanceId) }] : [];
    }),
  );
  for (const [key, exit] of chooseExits(inOrder, columns, knobs)) plugs.set(key, { ...plugs.get(key)!, exit });
  return { plugs, next, counts, tops };
}
