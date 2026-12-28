/**
 * The two kinds of lead and what each goes into. A patch cable has a plug at each end and goes into sockets; a clip
 * lead has a crocodile clip at each end and holds on to pins, bare metal posts that several clips can share. Every
 * rule about which is which is here, so that whoever draws, plugs or words a cable only asks.
 */
import type { Connection, Port } from '../generated/contracts.ts';
import type { Patched } from './patched.ts';
import { indexProject } from './projectIndex.ts';

export type Lead = 'patch' | 'clip';

/** A lead as the holder offers it. */
export type HeldOffer = { color: string; lead: Lead };

/** More clips than this do not find room on one pin. A jack takes any number of plugs, stacked. */
export const MOST_CLIPS = 4;

export const isPin = (port: Pick<Port, 'socket'> | undefined): boolean => port?.socket === 'pin';

export const leadFor = (port: Pick<Port, 'socket'>): Lead => (isPin(port) ? 'clip' : 'patch');

/** What a port is called in words. */
export const portNoun = (port: Pick<Port, 'socket'> | undefined) => (isPin(port) ? 'pin' : 'jack');

/** What a lead is called in words. */
export const LEAD_NAMES: Readonly<Record<Lead, string>> = { patch: 'cable', clip: 'clip lead' };

export const FULL_PIN = `A pin holds ${MOST_CLIPS} clips at most`;

/**
 * Why a lead's end cannot go into this port, or null. `held` counts the ends in it already, without the one in hand.
 * Without `lead` the cable in hand can still become either.
 */
export function portRefusal(port: Pick<Port, 'socket'>, lead: Lead | undefined, held: number): string | null {
  if (lead && lead !== leadFor(port))
    return lead === 'clip' ? 'A clip lead only holds on to a pin' : 'Only a clip lead holds on to a pin';
  return isPin(port) && held >= MOST_CLIPS ? FULL_PIN : null;
}

/**
 * Shares the sides of a pin among the `count` clips on it: each in turn, as they were put on, takes the free one it
 * likes best, so that a new one moves none of those that are there. More than there are sides only come from a file.
 */
export function shareSides<Side>(
  sides: readonly Side[],
  count: number,
  liking: (side: Side, nth: number) => number,
): Side[] {
  const taken: Side[] = [];
  for (let nth = 0; nth < count; nth += 1) {
    const free = sides.filter(side => !taken.slice(nth - (nth % sides.length)).includes(side));
    taken.push(free.reduce((best, side) => (liking(side, nth) > liking(best, nth) ? side : best)));
  }
  return taken;
}

/**
 * What stands between the two names of a cable: an arrow from the first to the second, or a plain dash where it joins
 * two pins of which neither says which way the signal goes.
 */
export const jointOf = (from: Port | undefined, to: Port | undefined): '→' | '–' =>
  [from, to].every(port => isPin(port) && port!.direction !== 'in' && port!.direction !== 'out') ? '–' : '→';

function portsOf(project: Patched, { from, to }: Pick<Connection, 'from' | 'to'>) {
  const { definitionOf } = indexProject(project);
  return [from, to].map(({ instanceId, portId }) => definitionOf(instanceId)?.ports.find(({ id }) => id === portId));
}

export const cableJoint = (project: Patched, cable: Pick<Connection, 'from' | 'to'>) => {
  const [from, to] = portsOf(project, cable);
  return jointOf(from, to);
};

/** What kind of lead a cable of the project is: a clip lead has a pin at both ends. */
export const cableLead = (project: Patched, cable: Pick<Connection, 'from' | 'to'>): Lead =>
  portsOf(project, cable).every(isPin) ? 'clip' : 'patch';

/** Whether anything here has a pin, and so whether clip leads are of any use. */
export function hasPins(project: Patched): boolean {
  const { definitionOf } = indexProject(project);
  return project.instances.some(({ id }) => definitionOf(id)?.ports.some(isPin));
}
