/** What the ends of cables on a desk are: which jack, what it is called, what plugs into it, and whose cable it is. */
import {
  SPEAKER_PORTS,
  SPEAKERS,
  type DeskCable,
  type DeskEnd,
  type Gear,
  type Port,
  type Project,
  type Thing,
} from '../../generated/contracts.ts';
import { gearPorts } from '../../hardware/gearFace.ts';
import { createNames } from '../names.ts';
import { indexProject } from '../projectIndex.ts';
import { unpluggable, usualPair } from '../cableWords.ts';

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

/**
 * Whether the cable in hand could well go into this jack: a free one; from the end that is in, one its plug goes into
 * and where the signal flows from an output to an input. `moving` is the cable that is in the hand.
 */
export function invitesEnd(
  parts: DeskParts,
  cables: readonly DeskCable[],
  { plugged, moving }: { plugged: DeskEnd | null; moving: string | null },
  end: DeskEnd,
): boolean {
  if (cables.some(cable => cable.id !== moving && (sameEnd(cable.from, end) || sameEnd(cable.to, end)))) return false;
  const port = portAt(parts, end);
  if (!port) return false;
  const other = plugged && portAt(parts, plugged);
  return other
    ? !sameEnd(plugged!, end) && !unpluggable(other, port) && usualPair(other, port)
    : port.direction !== 'in';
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
