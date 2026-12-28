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
import { moduleHost, type Host } from '../cableHint.ts';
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
  signal: 'audio',
  socket: '6.35',
}));

export const sameEnd = (a: DeskEnd, b: DeskEnd) =>
  a.thing === b.thing && a.instance === b.instance && a.port === b.port;

/**
 * Whether this cable is saved just as it was: the same one by its id, in the same jacks. One in the hand is out of the
 * desk for as long as that holds, whichever copy of it the hand was given.
 */
export const savedAsIs = (saved: readonly DeskCable[], { id, from, to }: DeskCable) =>
  saved.some(cable => cable.id === id && sameEnd(cable.from, from) && sameEnd(cable.to, to));

/** What an end is on: a device (the speakers count as one) or a module of a rack. */
export function hostOf({ things, project }: DeskParts, { thing, instance }: DeskEnd): Host {
  const rack = things.find(({ id }) => id === thing)?.rack;
  if (!rack) return 'device';
  const patch = project(rack);
  return moduleHost(patch && indexProject(patch).definitionOf(instance!));
}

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

export type CableHome = { rack: string } | 'desk';

/**
 * Where a cable between these two jacks is kept: in the rack that has both, else on the desk. This is the one place that
 * says so.
 */
export function cableHome(things: readonly Thing[], from: DeskEnd, to: DeskEnd): CableHome {
  const thing = from.thing === to.thing ? things.find(({ id }) => id === from.thing) : undefined;
  return thing?.rack ? { rack: thing.rack } : 'desk';
}
