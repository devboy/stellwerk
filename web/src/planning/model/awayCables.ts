/** The cables of a saved patch that leave its rack: kept by what is at their far end, and plugged in again there. */
import {
  SPEAKERS,
  type AwayCable,
  type DeskCable,
  type DeskEnd,
  type DeskOp,
  type DeskTag,
  type Endpoint,
  type FarEnd,
  type Project,
} from '../../generated/contracts.ts';
import { cablesAt, type Around } from '../../model/desk/around.ts';
import { endName, portAt, sameEnd } from '../../model/desk/cables.ts';
import { bringTagsToDesk, withoutCables } from '../../model/desk/cableTags.ts';
import { onCable, sameName, type Tag } from '../../model/tags.ts';
import { createPlaces } from './places.ts';

const wornBy = ({ tags = [] }: DeskCable, all: readonly DeskTag[]) => all.filter(({ id }) => tags.includes(id));

export function captureAway(around: Around): AwayCable[] {
  return cablesAt(around).map(cable => {
    const { id, from, to, color, annotation } = cable,
      tags = wornBy(cable, around.tags),
      into = from.thing !== around.thing,
      [near, far] = into ? [to, from] : [from, to],
      { gear, rack } = around.things.find(({ id }) => id === far.thing) ?? {};
    return {
      id,
      ...(color && { color }),
      ...(annotation && { annotation }),
      jack: { instanceId: near.instance!, portId: near.port },
      ...(into && { into }),
      far: {
        thing: far.thing,
        ...(gear && { gear }),
        ...(rack && { rack }),
        ...(far.instance && { instance: far.instance }),
        port: far.port,
        name: around.nameOf(far.thing) ?? far.was ?? 'A thing that is gone',
        was: endName(around.parts, far),
      },
      ...(tags.length && { tags }),
    };
  });
}

/**
 * The thing a far end is at now: a rack by the rack, gear by its place on the desk or else as the only one of its kind.
 * Undefined if it does not stand here.
 */
function standingFor({ things, thing: own, nameOf }: Around, far: FarEnd): string | undefined {
  if (far.thing === SPEAKERS) return SPEAKERS;
  const others = things.filter(({ id }) => id !== own && nameOf(id) !== undefined);
  if (far.rack) return others.find(({ rack }) => rack === far.rack)?.id;
  const alike = others.filter(({ gear }) => gear === far.gear);
  return (alike.find(({ id }) => id === far.thing) ?? (alike.length === 1 ? alike[0] : undefined))?.id;
}

const sameWay = (a: DeskCable, b: DeskCable) =>
  sameEnd(a.from, b.from) && sameEnd(a.to, b.to) && a.color === b.color && a.annotation === b.annotation;
const at = (cable: DeskCable, end: DeskEnd) => sameEnd(cable.from, end) || sameEnd(cable.to, end);

/** Whether these are the same words, whatever they are kept as. */
const sameTags = (a: readonly DeskTag[], b: readonly DeskTag[]) =>
  a.length === b.length && a.every(({ label }) => b.some(other => sameName(label, other.label)));

/** A saved cable that could not be plugged in, and why. */
export type Unplugged = { cable: { id: string; color?: string }; name: string; reason: string };

/**
 * What the desk has to change so that the rack's cables that leave it are the saved ones, as far as they can be plugged
 * in. `project` is the rack they are plugged into. Cables that are as saved are left alone.
 */
export function placeAway(
  project: Project,
  around: Around | null,
  saved: readonly AwayCable[],
  nameOfJack: (jack: Endpoint) => string,
  problem: (jack: Endpoint) => string | null,
): { ops: DeskOp[]; missing: Unplugged[] } {
  const places = createPlaces(project),
    unwanted = new Set(cablesAt(around)),
    others = around?.cables.filter(cable => !unwanted.has(cable)) ?? [],
    missing: Unplugged[] = [],
    wanted: { cable: DeskCable; tags: readonly DeskTag[] }[] = [];
  for (const { id, color, annotation, jack, into, far, tags = [] } of saved) {
    const leftOut = (reason: string) =>
      missing.push({
        cable: { id, ...(color && { color }) },
        name: `${nameOfJack(jack)} to ${far.was ?? far.name}`,
        reason,
      });
    const gone = problem(jack);
    if (gone || !places.jackExists(jack)) {
      leftOut(gone ?? 'not plugged: the jack is not in this rack');
      continue;
    }
    const thing = around && standingFor(around, far);
    if (!around || !thing) {
      leftOut(`not plugged: ${far.name} is not on the desk`);
      continue;
    }
    const near: DeskEnd = {
        thing: around.thing,
        instance: jack.instanceId,
        port: jack.portId,
        was: endName(around.parts, { thing: around.thing, instance: jack.instanceId, port: jack.portId }),
      },
      there: DeskEnd = {
        thing,
        ...(far.instance && { instance: far.instance }),
        port: far.port,
        ...(far.was && { was: far.was }),
      },
      [from, to] = into ? [there, near] : [near, there],
      cable: DeskCable = { id, from, to, ...(color && { color }), ...(annotation && { annotation }) };
    const kept = [...unwanted].find(other => sameWay(other, cable) && sameTags(wornBy(other, around.tags), tags));
    if (kept) {
      unwanted.delete(kept);
      others.push(kept);
      continue;
    }
    // A rack that has not been read yet is taken to have the jack.
    if (portAt(around.parts, there) === null) {
      leftOut(`not plugged: ${far.name} has no such jack any more`);
      continue;
    }
    const rack = around.things.find(({ id }) => id === thing)?.rack,
      inRack =
        !!rack &&
        around.parts
          .project(rack)
          ?.patch.connections.some(({ from, to }) =>
            [from, to].some(end => end.instanceId === far.instance && end.portId === far.port),
          );
    if (inRack || [...others, ...wanted.map(({ cable }) => cable)].some(other => at(other, there))) {
      leftOut(`not plugged: ${far.was ?? far.name} has another cable`);
      continue;
    }
    wanted.push({ cable, tags });
  }
  const taken = new Set(others.map(({ id }) => id)),
    cleared = withoutCables(around ?? { cables: [] }, new Set([...unwanted].map(({ id }) => id))),
    plugged: DeskCable[] = [],
    brought: Tag[] = [];
  for (const { cable, tags } of wanted) {
    const id = taken.has(cable.id) ? crypto.randomUUID() : cable.id;
    taken.add(id);
    plugged.push({ ...cable, id });
    brought.push(...onCable(tags, id));
  }
  const desk = { ...cleared.desk, cables: [...cleared.desk.cables, ...plugged] };
  return {
    ops: [
      ...cleared.ops,
      ...plugged.map((cable): DeskOp => ({ connect: { cable } })),
      ...bringTagsToDesk(project, desk, brought),
    ],
    missing,
  };
}
