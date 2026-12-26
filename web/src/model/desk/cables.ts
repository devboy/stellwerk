/** What the ends of cables on a desk are: which jack, what it is called, what plugs into it, and whose cable it is. */
import {
  SPEAKER_PORTS,
  SPEAKERS,
  type DeskEnd,
  type Gear,
  type Port,
  type Project,
  type Thing,
} from '../../generated/contracts.ts';
import { gearPorts } from '../../hardware/gearFace.ts';
import { createNames } from '../names.ts';
import { indexProject } from '../projectIndex.ts';

/** What an end is looked up in. A rack that is not at hand may not have been read yet. */
export type DeskParts = {
  things: readonly Thing[];
  project(rack: string): Project | undefined;
  gear(id: string): Gear | undefined;
};

export const SPEAKER_JACKS: readonly Port[] = SPEAKER_PORTS.map((id, index) => ({
  id,
  label: id === 'left' ? 'Left' : 'Right',
  xMm: index,
  yMm: 0,
  direction: 'in',
  socket: '6.35',
}));

export const sameEnd = (a: DeskEnd, b: DeskEnd) =>
  a.thing === b.thing && a.instance === b.instance && a.port === b.port;

/** The jack at an end, null where it is gone, and undefined while what would have it is not read. */
export function portAt(
  { things, project, gear }: DeskParts,
  { thing, instance, port }: DeskEnd,
): Port | null | undefined {
  if (thing === SPEAKERS) return SPEAKER_JACKS.find(({ id }) => id === port) ?? null;
  const stands = things.find(({ id }) => id === thing);
  if (!stands) return null;
  if (stands.gear) {
    const device = gear(stands.gear);
    return device && (gearPorts(device).find(({ id }) => id === port) ?? null);
  }
  const rack = project(stands.rack!);
  return (
    rack &&
    (indexProject(rack)
      .definitionOf(instance!)
      ?.ports.find(({ id }) => id === port) ??
      null)
  );
}

/** As in "Octatrack MKII, In A" or "Quadrax · OUT 1". A jack that is gone goes by what it was called. */
export function endName(parts: DeskParts, end: DeskEnd): string {
  const port = portAt(parts, end);
  if (!port) return end.was ?? 'a jack that is gone';
  if (end.thing === SPEAKERS) return `Speakers, ${port.label}`;
  const stands = parts.things.find(({ id }) => id === end.thing)!;
  if (stands.gear) return `${parts.gear(stands.gear)!.model}, ${port.label}`;
  return createNames(parts.project(stands.rack!)!).place({ instanceId: end.instance!, portId: end.port });
}

/**
 * Where a cable between these two jacks is kept: in the rack that has both, else on the desk. This is the one place that
 * says so.
 */
export function cableHome(things: readonly Thing[], from: DeskEnd, to: DeskEnd): { rack: string } | 'desk' {
  const thing = from.thing === to.thing ? things.find(({ id }) => id === from.thing) : undefined;
  return thing?.rack ? { rack: thing.rack } : 'desk';
}

type Socket = NonNullable<Port['socket']>;
const PLUGS: Readonly<Record<Socket, string>> = {
  '6.35': '6.35',
  combo: '6.35',
  rca: 'RCA',
  bnc: 'BNC',
  xlr: 'XLR',
  din: 'MIDI DIN',
  'din-ring': 'MIDI DIN',
  'usb-a': 'USB',
  'usb-b': 'USB',
  'usb-c': 'USB',
  'usb-mini': 'USB',
  'usb-micro': 'USB',
  hdmi: 'HDMI',
  toslink: 'optical',
};
/** Plugs whose cable carries its own kind of data, so that nothing else goes into them. */
const ALONE: readonly string[] = ['USB', 'HDMI', 'optical'];
export const plugOf = ({ socket }: Port) => (socket ? PLUGS[socket] : '3.5');

/** "3.5 to 6.35 mm" where the two ends take different plugs, else null. */
export function plugsOf(from: Port, to: Port): string | null {
  const a = plugOf(from),
    b = plugOf(to);
  if (a === b) return null;
  return `${a} to ${b}${[a, b].every(plug => /^[\d.]+$/.test(plug)) ? ' mm' : ''}`;
}

/** Why no cable goes between these two jacks, or null. Unusual pairs work; only a plug of digital data doesn't. */
export function unpluggable(from: Port, to: Port): string | null {
  const a = plugOf(from),
    b = plugOf(to),
    alone = a === b ? undefined : [a, b].find(plug => ALONE.includes(plug));
  return alone ? `${alone} only goes into ${alone}` : null;
}

/** A cable from a jack to another does the usual thing: not both ins and not both outs. */
export const usualPair = (from: Port, to: Port) =>
  !(from.direction === to.direction && (from.direction === 'in' || from.direction === 'out'));
