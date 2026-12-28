/** How the jacks are ringed while a cable is in the hand. This is the one rule for it, for every view. */
import type { DeskEnd, Endpoint, Port } from '../generated/contracts.ts';
import type { Patched } from './patched.ts';
import { heldCable, type CableInHand } from './cableInHand.ts';
import { unpluggable, usualPair } from './cableWords.ts';
import { endpointInfo } from './commands.ts';
import { unscoped } from './desk/ends.ts';
import { deskPatch, endpointOf, type WiredDesk } from './desk/wiring.ts';
import { equalEndpoints } from './projectIndex.ts';

export type JackRing = {
  /** Outputs are ringed with a broken line, all other jacks with a whole one. */
  form: 'in' | 'out';
  /** `strong` completes the cable sensibly, `faint` would merely work. */
  strength: 'faint' | 'strong';
  /** A plug is in it, which the held one would go on top of. */
  stacked: boolean;
  /** It is in a rack that is not worked on. */
  elsewhere: boolean;
};

export type RingedJack = {
  port: Port;
  occupied: boolean;
  /** The cable's other end is in this very jack. */ own: boolean;
  elsewhere: boolean;
};

/** `fixed` is the jack the cable's other end is in, or null while it has none. */
export function jackRing({ port, occupied, own, elsewhere }: RingedJack, fixed: Port | null): JackRing | null {
  if (own || (fixed && unpluggable(fixed, port))) return null;
  return {
    form: port.direction === 'out' ? 'out' : 'in',
    strength: !fixed || usualPair(fixed, port) ? 'strong' : 'faint',
    stacked: occupied,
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
    taken = new Set(
      patch.patch.connections.filter(({ id }) => id !== pulled).flatMap(({ from, to }) => [key(from), key(to)]),
    );
  return end => {
    const { port } = endpointInfo(patch, end);
    if (!port) return null;
    const jack = {
      port,
      occupied: taken.has(key(end)),
      own: !!fixed && equalEndpoints(end, fixed),
      elsewhere: unscoped(end.instanceId).thing !== null,
    };
    return jackRing(jack, fixedPort);
  };
}
