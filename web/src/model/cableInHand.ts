import type { Connection, Endpoint, Project } from '../generated/contracts.ts';
import { addCable, endpointInfo, recolorCables, repatchCable } from './commands.ts';
import { unpluggable } from './cableWords.ts';
import { leadFor, portRefusal, type Lead } from './leads.ts';
import { jackStack } from './stacks.ts';
import { equalEndpoints } from './projectIndex.ts';
import { bringTags, onCable, type Tag } from './tags.ts';
import type { Patched } from './patched.ts';

export type CableSide = 'from' | 'to';

/** What a cable that is not in the project yet will be like. */
export type CableToBe = {
  color: string;
  /** What kind it is, once that is settled: one from the holder says it, and so does the first end that goes in. */
  lead?: Lead;
  /** The tags it is going to carry, which the place it goes to need not know. */ tags?: readonly Tag[];
};

/**
 * A cable in the user's hand. A loose one has just been taken from the holder and hangs from its first plug; a new one
 * has that plug in a jack already; a pulled one belongs to the project and has one end out. Nothing in the project
 * changes until it is plugged in.
 */
export type CableInHand =
  | ({ kind: 'loose' } & CableToBe)
  | ({ kind: 'new'; from: Endpoint } & CableToBe)
  | { kind: 'replug'; cableId: string; side: CableSide; /** Chosen while it was in the hand. */ color?: string };

export const otherSide = (side: CableSide): CableSide => (side === 'from' ? 'to' : 'from');

/** The end that stays in its jack. */
export const pluggedSide = (hand: Extract<CableInHand, { kind: 'replug' }>) => otherSide(hand.side);

export const takeLooseCable = ({ color, tags, lead }: CableToBe): CableInHand => ({
  kind: 'loose',
  color,
  tags,
  lead,
});
export const takeNewCable = (from: Endpoint, { color, tags, lead }: CableToBe): CableInHand => ({
  kind: 'new',
  from,
  color,
  tags,
  lead,
});
export const recolorHand = (hand: CableInHand, color: string): CableInHand => ({ ...hand, color });

/** Whether this is still the same cable: its first plug may have gone into a jack, or its colour may have changed. */
export function continues(before: CableInHand, now: CableInHand): boolean {
  if (before.kind === 'loose') return now.kind === 'loose';
  if (before.kind === 'new') return now.kind === 'new' && equalEndpoints(before.from, now.from);
  return now.kind === 'replug' && now.cableId === before.cableId && now.side === before.side;
}

/** The jack the other end is plugged into, if any, and the cable's colour. Null if the cable or that jack is gone. */
export function heldCable(
  project: Patched,
  hand: CableInHand,
): { plugged: Endpoint | null; color: string | undefined; cable?: Connection } | null {
  if (hand.kind === 'loose') return { plugged: null, color: hand.color };
  if (hand.kind === 'new')
    return endpointInfo(project, hand.from).port ? { plugged: hand.from, color: hand.color } : null;
  const cable = project.patch.connections.find(({ id }) => id === hand.cableId);
  return cable ? { plugged: cable[otherSide(hand.side)], color: hand.color ?? cable.color, cable } : null;
}

/**
 * The saved cable that the one in hand has become, whether it is one of a rack or of the desk. `before` are the cables as
 * they were when it was taken, `now` as they are, and `plugged` is the jack its other end is in, wherever that is. A
 * pulled cable that is still there under its own id may not have moved at all.
 */
export function savedCable(
  before: readonly Connection[],
  now: readonly Connection[],
  hand: CableInHand,
  plugged: Endpoint | null,
): Connection | null {
  const same = hand.kind === 'replug' ? now.find(({ id }) => id === hand.cableId) : undefined;
  if (same) return same;
  if (!plugged) return null;
  const known = new Set(before.map(({ id }) => id));
  return now.find(({ id, from, to }) => !known.has(id) && [from, to].some(end => equalEndpoints(end, plugged))) ?? null;
}

/** Whether plugging the held end in here changes nothing: it is its own other end, or the jack it was pulled out of. */
export function putsBack(project: Project, hand: CableInHand, endpoint: Endpoint): boolean {
  const held = heldCable(project, hand);
  if (!held) return true;
  if (held.plugged && equalEndpoints(held.plugged, endpoint)) return true;
  return hand.kind === 'replug' && held.color === held.cable!.color && equalEndpoints(held.cable![hand.side], endpoint);
}

export function plugIn(project: Project, hand: Exclude<CableInHand, { kind: 'loose' }>, endpoint: Endpoint): Project {
  if (hand.kind === 'new') {
    const next = addCable(project, hand.from, endpoint, hand.color);
    return bringTags(next, onCable(hand.tags ?? [], next.patch.connections.at(-1)!.id));
  }
  const moved = repatchCable(project, hand.cableId, hand.side, endpoint);
  return hand.color ? recolorCables(moved, [hand.cableId], hand.color) : moved;
}

/** The kind of lead in hand: what the jack or pin its other end is in says, else what it was taken as. */
export function leadInHand(project: Patched, hand: CableInHand): Lead | undefined {
  const plugged = heldCable(project, hand)?.plugged,
    port = plugged && endpointInfo(project, plugged).port;
  return port ? leadFor(port) : hand.kind === 'replug' ? undefined : hand.lead;
}

/** Why the held end cannot go into this jack or onto this pin, or null. */
export function whyUnpluggable(project: Patched, hand: CableInHand, endpoint: Endpoint): string | null {
  const to = endpointInfo(project, endpoint).port;
  if (!to) return null;
  const plugged = heldCable(project, hand)?.plugged,
    from = plugged && endpointInfo(project, plugged).port,
    own = hand.kind === 'replug' ? hand.cableId : null,
    held = jackStack(project, endpoint).filter(({ id }) => id !== own).length;
  return (from && unpluggable(from, to)) ?? portRefusal(to, leadInHand(project, hand), held) ?? null;
}

/** Whether a cable from the held one's other end to this jack is the usual thing to do. Unusual pairs still work. */
export function makesSense(project: Patched, hand: CableInHand, endpoint: Endpoint): boolean {
  const plugged = heldCable(project, hand)?.plugged;
  if (!plugged) return true;
  if (equalEndpoints(plugged, endpoint) || whyUnpluggable(project, hand, endpoint)) return false;
  const here = endpointInfo(project, endpoint).port?.direction,
    there = endpointInfo(project, plugged).port?.direction;
  return !(here === there && (here === 'in' || here === 'out'));
}
