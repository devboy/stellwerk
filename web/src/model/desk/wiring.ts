/**
 * Who feeds whom over the whole desk, in one list. It reads like one patch: every module of every rack, every device and
 * the speakers stand in it as instances, so that whatever reads a rack's patch reads the desk's as well.
 */
import {
  HP_MM,
  SPEAKERS,
  type Connection,
  type Definition,
  type DeskCable,
  type DeskEnd,
  type DeskTag,
  type Endpoint,
  type Gear,
  type Instance,
  type Project,
} from '../../generated/contracts.ts';
import type { Patched } from '../patched.ts';
import { gearPorts } from '../../hardware/gearFace.ts';
import { amongTags } from '../tags.ts';
import { hasPins } from '../leads.ts';
import { SPEAKER_JACKS } from './cables.ts';
import { tagsOfDesk } from './cableTags.ts';
import { scoped, unscoped } from './ends.ts';

/** What of a desk the wiring is read from. */
export type WiredDesk = {
  /** The thing that is the rack at hand, or null on a desk without one, whose hand then has nothing patched. */
  atHand: string | null;
  things: readonly ({ id: string; name: string } & (
    { kind: 'rack'; project: Project } | { kind: 'gear'; gear: Gear }
  ))[];
  /** The cables between things. `loose` marks an end whose jack is gone. */
  cables: readonly (DeskCable & { loose: Readonly<{ from: boolean; to: boolean }> })[];
  /** The tags its cables name. */
  tags?: readonly DeskTag[];
  /** Its end is in the hand, so it is not to be read as plugged. */
  cableInHand?: { cable: string | null } | null;
};

/** Stands for no thing: a plug that lies loose beside one. */
export const LOOSE = 'loose';

/** A jack of the desk as the cables of the scene know it. */
export function endpointOf({ thing, instance, port }: DeskEnd, atHand: string | null): Endpoint {
  if (instance === undefined) return { instanceId: thing, portId: port };
  return { instanceId: thing === atHand ? instance : scoped(thing, instance), portId: port };
}

const within = (thing: string, { id, from, to, color }: Connection): Connection => ({
  id: scoped(thing, id),
  color,
  from: { instanceId: scoped(thing, from.instanceId), portId: from.portId },
  to: { instanceId: scoped(thing, to.instanceId), portId: to.portId },
});

/**
 * Which cable this id of the scene means, whatever rack is at hand. Those of the rack at hand go by their own ids and
 * those of the others carry their rack's, so an id alone changes with the rack at hand; this does not.
 */
export function cableIdentity(hand: Patched, { atHand }: WiredDesk) {
  const own = new Set(hand.patch.connections.map(({ id }) => id));
  return (id: string) => (atHand !== null && own.has(id) ? scoped(atHand, id) : id);
}

/** All cables of the desk: those of the rack at hand, of the other racks, and between things. */
export function deskConnections(hand: Patched, desk: WiredDesk): Connection[] {
  const racks = desk.things.flatMap(thing =>
    thing.kind === 'rack' && thing.id !== desk.atHand
      ? thing.project.patch.connections.map(cable => within(thing.id, cable))
      : [],
  );
  const between = desk.cables
    .filter(({ id }) => id !== desk.cableInHand?.cable)
    .map(({ id, from, to, color, loose }) => ({
      id,
      color,
      from: loose.from ? { instanceId: LOOSE, portId: scoped(id, 'from') } : endpointOf(from, desk.atHand),
      to: loose.to ? { instanceId: LOOSE, portId: scoped(id, 'to') } : endpointOf(to, desk.atHand),
    }));
  return [...hand.patch.connections, ...racks, ...between];
}

/** Marks the definition made for a thing that is one instance. */
const OF_A_THING = 'desk:';
/** Whether this stands for a whole thing of the desk, a device or the speakers, and not for a module. */
export const isWholeThing = ({ id }: Pick<Definition, 'id'>) => id.startsWith(OF_A_THING);

/** A thing that is one instance, with its jacks: a device or the speakers. */
const whole = (id: string, manufacturer: string, model: string, ports: Definition['ports'], widthMm: number) => ({
  instance: { id, definitionId: `${OF_A_THING}${id}`, status: 'owned', values: {} } satisfies Instance,
  definition: {
    id: `${OF_A_THING}${id}`,
    manufacturer,
    model,
    variant: '',
    hp: widthMm / HP_MM,
    panelHeightMm: 1,
    ports,
    controls: [],
    screens: [],
    screwHeads: [],
    screws: [],
    sources: [],
  } satisfies Definition,
});

/** The desk as one patch. The rack at hand keeps its ids; what belongs to another rack carries that rack's id. */
export function deskPatch<H extends Patched>(hand: H, desk: WiredDesk): H {
  const definitions = [...hand.definitions],
    instances = [...hand.instances];
  // A tag of the same name is the same tag on a desk.
  let paths = amongTags(hand.patch.paths, tagsOfDesk(desk));
  for (const thing of desk.things) {
    if (thing.kind === 'gear') {
      const { gear } = thing,
        one = whole(thing.id, gear.manufacturer, gear.model, [...gearPorts(gear)], gear.body.widthMm);
      instances.push(one.instance);
      definitions.push(one.definition);
    } else if (thing.id !== desk.atHand) {
      const { project } = thing;
      // Another rack may know a module of the same name by another definition.
      for (const definition of project.definitions)
        definitions.push({ ...definition, id: scoped(thing.id, definition.id) });
      for (const instance of project.instances)
        instances.push({
          ...instance,
          id: scoped(thing.id, instance.id),
          definitionId: scoped(thing.id, instance.definitionId),
        });
      paths = amongTags(
        paths,
        project.patch.paths.map(path => ({
          ...path,
          id: scoped(thing.id, path.id),
          connectionIds: path.connectionIds.map(id => scoped(thing.id, id)),
        })),
      );
    }
  }
  const speakers = whole(SPEAKERS, '', 'Speakers', [...SPEAKER_JACKS], 0);
  instances.push(speakers.instance);
  definitions.push(speakers.definition);
  return {
    ...hand,
    definitions,
    instances,
    patch: { connections: deskConnections(hand, desk), paths },
  };
}

/** Whether anything that is in view has a pin, so that the holder offers clip leads too. */
export const pinsInView = (hand: Patched, desk: WiredDesk | null | undefined): boolean =>
  hasPins(desk ? deskPatch(hand, desk) : hand);

/** The name of the rack a module of the wiring stands in, where that isn't the rack at hand. */
export function otherRackOf(desk: WiredDesk, instanceId: string): string | undefined {
  const { thing } = unscoped(instanceId);
  return thing === null ? undefined : desk.things.find(({ id }) => id === thing)?.name;
}
