/** How the jacks are ringed while a cable is in the hand. This is the one rule for it, for every view. */
import type { DeskEnd, Endpoint, Port } from '../generated/contracts.ts';
import type { Patched } from './patched.ts';
import { heldCable, leadInHand, type CableInHand } from './cableInHand.ts';
import { portRefusal, type Lead } from './leads.ts';
import { unpluggable, usualPair } from './cableWords.ts';
import { endpointInfo } from './commands.ts';
import { unscoped } from './desk/ends.ts';
import { deskPatch, endpointOf, type WiredDesk } from './desk/wiring.ts';
import { equalEndpoints } from './projectIndex.ts';

export type JackRing = {
  /**
   * Outputs are ringed with a broken line, jacks that go both ways with two whole ones, and all other jacks, inputs and
   * those of no known direction, with one whole line.
   */
  form: 'in' | 'out' | 'both';
  /** `strong` completes the cable sensibly, `faint` would merely work. */
  strength: 'faint' | 'strong';
  /** A plug is in it, which the held one would go on top of. */
  stacked: boolean;
  /** It is in a rack that is not worked on. */
  elsewhere: boolean;
};

/** The radius of the second line of a jack that goes both ways, as a share of the first. */
export const INNER_RING = 0.65;

export type RingedJack = {
  port: Port;
  /** How many ends are in it already. */ held: number;
  /** The cable's other end is in this very jack. */ own: boolean;
  elsewhere: boolean;
};

/**
 * `fixed` is the jack the cable's other end is in, or null while it has none; `lead` the kind of cable in hand, where
 * that is settled.
 */
export function jackRing({ port, held, own, elsewhere }: RingedJack, fixed: Port | null, lead?: Lead): JackRing | null {
  if (own || (fixed && unpluggable(fixed, port)) || portRefusal(port, lead, held)) return null;
  return {
    form: port.direction === 'unknown' ? 'in' : port.direction,
    strength: !fixed || usualPair(fixed, port) ? 'strong' : 'faint',
    stacked: held > 0,
    elsewhere,
  };
}

/** A desk as far as the rings are concerned. */
export type RingedDesk = Omit<WiredDesk, 'cableInHand'> & {
  cableInHand?: { plugged: DeskEnd | null; cable: string | null } | null;
};

const key = ({ instanceId, portId }: Endpoint) => `${instanceId}\u0000${portId}`;

/**
 * The ring of every jack for the cable in hand, by the ids the scene knows them by. `project` is the rack at hand, `hand`
 * its own hand; a desk may hold a cable that the rack knows nothing of.
 */
export function cableRings(
  project: Patched,
  desk: RingedDesk | null | undefined,
  hand: CableInHand | null,
): (end: Endpoint) => JackRing | null {
  const patch = desk ? deskPatch(project, desk) : project,
    away = desk?.cableInHand?.plugged,
    fixed = away ? endpointOf(away, desk.atHand) : hand ? (heldCable(project, hand)?.plugged ?? null) : null,
    fixedPort = fixed ? (endpointInfo(patch, fixed).port ?? null) : null,
    pulled = hand?.kind === 'replug' ? hand.cableId : null,
    lead = hand ? leadInHand(patch, hand) : undefined,
    taken = new Map<string, number>();
  for (const { id, from, to } of patch.patch.connections)
    if (id !== pulled) for (const end of [key(from), key(to)]) taken.set(end, (taken.get(end) ?? 0) + 1);
  return end => {
    const { port } = endpointInfo(patch, end);
    if (!port) return null;
    const jack = {
      port,
      held: taken.get(key(end)) ?? 0,
      own: !!fixed && equalEndpoints(end, fixed),
      elsewhere: unscoped(end.instanceId).thing !== null,
    };
    return jackRing(jack, fixedPort, lead);
  };
}
