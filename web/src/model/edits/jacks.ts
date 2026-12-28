/** Which jack a reference means, and whether a cable may go between two of them. */
import { SPEAKERS, type DeskCable, type DeskEnd } from '../../generated/contracts.ts';
import { unpluggable } from '../cableWords.ts';
import { portRefusal } from '../leads.ts';
import { portAt, sameEnd, type DeskParts } from '../desk/cables.ts';
import { isReal } from '../placement.ts';
import { indexProject } from '../projectIndex.ts';
import { deskParts, deskThings } from './desk.ts';
import type { ParamsOf, Refusal } from './list.ts';
import type { Snapshot } from './plan.ts';
import { noRack, noThing, refuse } from './words.ts';

export type JackRef = ParamsOf<'plug_cable'>['from'];

/** The jack meant, which has to be there unless it is one of `kept`, where a cable is in already. */
export function endOf(snapshot: Snapshot, ref: JackRef, kept: readonly DeskEnd[] = []): DeskEnd | Refusal {
  const things = deskThings(snapshot),
    // A reference without a thing means a module of the rack at hand.
    thing = ref.thing ?? (snapshot.rack === null ? undefined : things.find(item => item.rack === snapshot.rack)?.id);
  if (thing === undefined) return noRack();
  const end: DeskEnd =
      ref.instance === undefined ? { thing, port: ref.jack } : { thing, instance: ref.instance, port: ref.jack },
    held = kept.find(item => sameEnd(item, end));
  if (held) return held;
  const stands = things.find(item => item.id === thing);
  if (!stands && thing !== SPEAKERS) return noThing(thing);
  const project = stands?.rack ? snapshot.racks.get(stands.rack) : undefined,
    instance = project && indexProject(project).instances.get(end.instance ?? '');
  // Only a jack of a rack names a module, and the record of a source has no jacks to plug into.
  const there =
    !!stands?.rack === (end.instance !== undefined) &&
    !(stands?.rack && (snapshot.deleted.has(stands.rack) || !instance || !isReal(instance))) &&
    !!portAt(deskParts(snapshot), end);
  return there ? end : refuse(`There is no jack "${ref.jack}" there`);
}

/** How many ends are in the jack or on the pin already, of the desk's cables and, in a rack, of its own. */
export function endsAt(
  { things, project }: DeskParts,
  end: DeskEnd,
  cables: readonly DeskCable[],
  /** The cable that is being moved, which is not counted. */ moving?: string,
): number {
  const rack = things.find(({ id }) => id === end.thing)?.rack,
    own = rack ? (project(rack)?.patch.connections ?? []) : [];
  return (
    cables.filter(({ id, from, to }) => id !== moving && (sameEnd(from, end) || sameEnd(to, end))).length +
    own.filter(
      ({ id, from, to }) =>
        id !== moving &&
        [from, to].some(({ instanceId, portId }) => instanceId === end.instance && portId === end.port),
    ).length
  );
}

/** Why no cable goes between these two jacks, or null. `misses` where the plug does not go into the jack. */
export function jackRefusal(
  parts: DeskParts,
  from: DeskEnd,
  to: DeskEnd,
  cables: readonly DeskCable[],
  /** The cable that is being moved, which is in nobody's way. */ moving?: string,
): { text: string; misses: boolean } | null {
  if (sameEnd(from, to)) return { text: 'A cable needs two jacks', misses: false };
  const joins = (cable: DeskCable) =>
    (sameEnd(cable.from, from) && sameEnd(cable.to, to)) || (sameEnd(cable.from, to) && sameEnd(cable.to, from));
  if (cables.some(cable => cable.id !== moving && joins(cable)))
    return { text: 'These two are joined already', misses: false };
  const a = portAt(parts, from),
    b = portAt(parts, to),
    why =
      a && b
        ? (unpluggable(a, b) ??
          portRefusal(a, undefined, endsAt(parts, from, cables, moving)) ??
          portRefusal(b, undefined, endsAt(parts, to, cables, moving)))
        : null;
  return why ? { text: why, misses: true } : null;
}
