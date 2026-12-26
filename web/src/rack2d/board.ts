import { SPEAKERS, type DeskEnd, type Project } from '../generated/contracts.ts';
import { scoped } from '../model/desk/ends.ts';
import { yawOf } from '../model/desk/place.ts';
import { indexProject } from '../model/projectIndex.ts';
import type { DeskScene, ThingView } from '../views/desk';
import { boardOffsets, moved, movedLayout, unionOf, type BoardPiece } from './boardLayout.ts';
import type { Bounds, Point } from './camera';
import { gearLayout, type GearLayout } from './gearLayout.ts';
import { speakerLayout } from './speakers.ts';
import { layoutRack, union, type RackLayout } from './rackLayout.ts';

/** A thing beside the rack at hand, drawn where it lies on the board. */
export type BoardThing = { bounds: Bounds } & (
  | { kind: 'rack'; thing: Extract<ThingView, { kind: 'rack' }>; layout: RackLayout }
  /** A device, or the speakers, which every desk has without holding them. */
  | { kind: 'gear'; thing: Pick<Extract<ThingView, { kind: 'gear' }>, 'id' | 'name' | 'values'>; layout: GearLayout }
);

export type Board = {
  /** The rack at hand, whose picture now ends where the whole desk does. */
  layout: RackLayout;
  others: readonly BoardThing[];
  /** The desk's own origin on the picture, from which the camera knows how far the picture moved. */
  desk: Point;
};

/** The room the names of the rows take on the left of the rack at hand, at the size the whole desk is seen in. */
const ROW_NAMES_MM = 170;

/** A thing's front edge on the desk, and how wide it is from left to right, however it is turned. */
function onTheDesk({
  place,
  footprint: {
    size: { width, depth },
  },
}: ThingView) {
  const yaw = yawOf(place.turn),
    cos = Math.abs(Math.cos(yaw)),
    sin = Math.abs(Math.sin(yaw));
  return { x: place.x, front: place.z + (sin * width + cos * depth) / 2, across: cos * width + sin * depth };
}

/** A rack's own strip beside it takes room on the board only while something lies there. */
const rackExtent = (layout: RackLayout) =>
  layout.deskItems.length ? union(layout.caseBounds, layout.deskBounds) : layout.caseBounds;

/**
 * It takes only what moves something on the board, so that the picture is laid out anew for nothing else: a pointer on
 * the desk changes much of the scene, but none of this.
 */
export function layBoard(
  standing: DeskScene['things'],
  atHandId: string,
  speakers: boolean,
  atHand: RackLayout,
): Board {
  const drawn = standing.map(thing => {
    if (thing.kind === 'gear') {
      const layout = gearLayout(thing.gear);
      return { kind: 'gear' as const, thing, layout, extent: layout.extent };
    }
    const layout = thing.id === atHandId ? atHand : layoutRack(thing.project);
    return { kind: 'rack' as const, thing, layout, extent: rackExtent(layout) };
  });
  const pieces = drawn.map(({ thing, extent }): BoardPiece => ({
    id: thing.id,
    extent,
    ...onTheDesk(thing),
    words: thing.id === atHandId && drawn.length > 1 ? ROW_NAMES_MM : 0,
  }));
  const { offsets, desk: origin } = boardOffsets(pieces, atHandId);
  const things = new Map<string, Bounds>(),
    others: BoardThing[] = [];
  for (const item of drawn) {
    const by = offsets.get(item.thing.id)!,
      bounds = moved(item.extent, by);
    things.set(item.thing.id, bounds);
    if (item.thing.id === atHandId) continue;
    if (item.kind === 'gear')
      others.push({ kind: 'gear', thing: item.thing, bounds, layout: movedGear(item.layout, by) });
    // Each knows that it stands among others, so that an empty strip of its own is not drawn.
    else others.push({ kind: 'rack', thing: item.thing, bounds, layout: { ...movedLayout(item.layout, by), things } });
  }
  const home = things.get(atHandId)!;
  if (speakers) {
    const layout = speakerLayout(unionOf([...things.values()])),
      thing = { id: SPEAKERS, name: 'Speakers', values: {} };
    things.set(SPEAKERS, layout.extent);
    others.push({ kind: 'gear', thing, bounds: layout.extent, layout });
  }
  return { others, desk: origin, layout: { ...atHand, home, content: unionOf([...things.values()]), things } };
}

const movedGear = ({ parts, extent, ...look }: GearLayout, by: Point): GearLayout => ({
  ...look,
  extent: moved(extent, by),
  parts: parts.map(part => ({ ...part, panel: moved(part.panel, by), plate: moved(part.plate, by) })),
});

/**
 * The modules of every thing in one project, so that what runs between things is drawn by the rules of the rack: cables,
 * plugs, rings and the cable in hand. A device's sides are modules of it.
 */
export function joinedDesk(
  atHand: string,
  project: Project,
  places: ReadonlyMap<string, Bounds>,
  others: readonly BoardThing[],
) {
  const definitions: Project['definitions'] = [],
    instances: Project['instances'] = [],
    modules = new Map<string, Bounds>();
  // Definitions are shared as they are, so that what is worked out for one is worked out once.
  const known = new Set<string>();
  const define = (definition: Project['definitions'][number]) => {
    if (!known.has(definition.id)) (known.add(definition.id), definitions.push(definition));
    return definition.id;
  };
  const addRack = (idOf: (instance: string) => string, rack: Project, at: ReadonlyMap<string, Bounds>) => {
    const { drawn } = indexProject(rack);
    for (const instance of rack.instances) {
      const definition = drawn(instance),
        bounds = at.get(instance.id);
      if (!definition || !bounds) continue;
      const id = idOf(instance.id);
      instances.push({ ...instance, id, definitionId: define(definition) });
      modules.set(id, bounds);
    }
  };
  addRack(id => id, project, places);
  for (const other of others) {
    if (other.kind === 'rack') addRack(id => scoped(other.thing.id, id), other.thing.project, other.layout.modules);
    else
      for (const { definition, panel, side } of other.layout.parts) {
        const id = scoped(other.thing.id, side);
        instances.push({ id, definitionId: define(definition), status: 'owned', values: { ...other.thing.values } });
        modules.set(id, panel);
      }
  }
  /** A device's end names no module: the side that has the jack is meant. */
  const endpoint = ({ thing, instance, port }: DeskEnd) => {
    const gear = others.find(other => other.thing.id === thing);
    const side =
      gear?.kind === 'gear'
        ? gear.layout.parts.find(({ definition }) => definition.ports.some(({ id }) => id === port))?.side
        : undefined;
    const own = instance ?? side ?? '';
    return { instanceId: thing === atHand ? own : scoped(thing, own), portId: port };
  };
  return {
    project: { ...project, definitions, instances, patch: { connections: [], paths: [] } } as Project,
    modules: modules as ReadonlyMap<string, Bounds>,
    endpoint,
  };
}
export type JoinedDesk = ReturnType<typeof joinedDesk>;
