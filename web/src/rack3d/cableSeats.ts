import * as THREE from 'three';
import type { Connection, Endpoint } from '../generated/contracts.ts';
import type { CableInHand, CableSide } from '../model/cableInHand.ts';
import type { CableAnchor } from './cableRoute.ts';
import { STACK_HEIGHT } from './plugShapes.ts';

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
/** Ways the cables of a stack leave it, from straight down. */
const EXITS = [0, 52, -52, 104];

const downward = new THREE.Vector3();
/** A direction along the panel, turned away from where a cable would fall. */
function exitDirection(normal: THREE.Vector3, level: number): THREE.Vector3 {
  downward.set(0, -1, 0).addScaledVector(normal, normal.y);
  if (downward.lengthSq() < 0.05) downward.set(0, 0, 1).addScaledVector(normal, -normal.z);
  return downward
    .clone()
    .normalize()
    .applyAxisAngle(normal, THREE.MathUtils.degToRad(EXITS[level % EXITS.length]!));
}

/**
 * Stacks the plugs on every jack in the order of the connections, the first at the bottom. A plug with another one on
 * it lets its cable out sideways. The place of a plug that was pulled out stays free as long as it is in the hand,
 * because it goes back there; the plugged end of a new cable in hand is already on top.
 */
export function seatCables(
  connections: readonly Connection[],
  jacks: ReadonlyMap<string, CableAnchor>,
  hand?: CableInHand | null,
): CableSeats {
  const stacks = new Map<string, string[]>();
  for (const cable of connections)
    for (const side of ['from', 'to'] as const) {
      const pulled = hand?.kind === 'replug' && hand.cableId === cable.id && hand.side === side;
      const key = endpointKey(cable[side]),
        stack = stacks.get(key),
        plug = pulled ? FREE_PLACE : seatKey(cable.id, side);
      if (stack) stack.push(plug);
      else stacks.set(key, [plug]);
    }
  if (hand?.kind === 'new')
    stacks.set(endpointKey(hand.from), [...(stacks.get(endpointKey(hand.from)) ?? []), NEW_CABLE]);
  const tops = new Map<string, string>();
  const plugs = new Map<string, CableAnchor>(),
    next = new Map<string, CableAnchor>(jacks),
    counts = new Map<string, number>();
  for (const [key, stack] of stacks) {
    const jack = jacks.get(key);
    if (!jack) continue;
    const at = (level: number): CableAnchor => ({
      position: jack.position.clone().addScaledVector(jack.normal, Math.min(level, MOST_LEVELS - 1) * STACK_HEIGHT),
      normal: jack.normal,
      ...(jack.socket && { socket: jack.socket }),
      ...(level > 0 && { onPlug: true }),
    });
    const free = stack.indexOf(FREE_PLACE),
      plugged = stack.filter(plug => plug !== FREE_PLACE);
    stack.forEach((plug, level) => {
      if (level !== free)
        plugs.set(
          plug,
          level < stack.length - 1 ? { ...at(level), exit: exitDirection(jack.normal, level) } : at(level),
        );
    });
    next.set(key, at(free < 0 ? stack.length : free));
    if (!plugged.length) continue;
    counts.set(key, plugged.length);
    tops.set(key, plugged.at(-1)!);
  }
  return { plugs, next, counts, tops };
}
