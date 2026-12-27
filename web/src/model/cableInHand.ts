import type { Connection, Endpoint, Project } from '../generated/contracts.ts';
import { addCable, endpointInfo, recolorCables, repatchCable } from './commands.ts';
import { unpluggable } from './cableWords.ts';
import { equalEndpoints } from './projectIndex.ts';
import { assignTag } from './tags.ts';

export type CableSide = 'from' | 'to';

/** What a cable that is not in the project yet will be like. */
export type CableToBe = { color: string; /** The tags it is going to carry. */ tagIds?: readonly string[] };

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

export const takeLooseCable = ({ color, tagIds }: CableToBe): CableInHand => ({ kind: 'loose', color, tagIds });
export const takeNewCable = (from: Endpoint, { color, tagIds }: CableToBe): CableInHand => ({
  kind: 'new',
  from,
  color,
  tagIds,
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
  project: Project,
  hand: CableInHand,
): { plugged: Endpoint | null; color: string | undefined; cable?: Connection } | null {
  if (hand.kind === 'loose') return { plugged: null, color: hand.color };
  if (hand.kind === 'new')
    return endpointInfo(project, hand.from).port ? { plugged: hand.from, color: hand.color } : null;
  const cable = project.patch.connections.find(({ id }) => id === hand.cableId);
  return cable ? { plugged: cable[otherSide(hand.side)], color: hand.color ?? cable.color, cable } : null;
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
    const added = next.patch.connections.at(-1)!.id;
    return (hand.tagIds ?? []).reduce((tagged, tagId) => assignTag(tagged, tagId, [added], true), next);
  }
  const moved = repatchCable(project, hand.cableId, hand.side, endpoint);
  return hand.color ? recolorCables(moved, [hand.cableId], hand.color) : moved;
}

/** Whether the cable in hand could well go into this jack: a free one, and one where the signal then flows from an output to an input. */
export function invites(project: Project, hand: CableInHand, endpoint: Endpoint): boolean {
  if (project.patch.connections.some(({ from, to }) => equalEndpoints(from, endpoint) || equalEndpoints(to, endpoint)))
    return false;
  return hand.kind === 'loose'
    ? endpointInfo(project, endpoint).port?.direction !== 'in'
    : makesSense(project, hand, endpoint);
}

/** Why the held end cannot go into this jack, as its plug does not fit, or null. */
export function whyUnpluggable(project: Project, hand: CableInHand, endpoint: Endpoint): string | null {
  const plugged = heldCable(project, hand)?.plugged,
    from = plugged && endpointInfo(project, plugged).port,
    to = endpointInfo(project, endpoint).port;
  return from && to ? unpluggable(from, to) : null;
}

/** Whether a cable from the held one's other end to this jack is the usual thing to do. Unusual pairs still work. */
export function makesSense(project: Project, hand: CableInHand, endpoint: Endpoint): boolean {
  const plugged = heldCable(project, hand)?.plugged;
  if (!plugged) return true;
  if (equalEndpoints(plugged, endpoint) || whyUnpluggable(project, hand, endpoint)) return false;
  const here = endpointInfo(project, endpoint).port?.direction,
    there = endpointInfo(project, plugged).port?.direction;
  return !(here === there && (here === 'in' || here === 'out'));
}
