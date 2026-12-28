/**
 * Pure placement of what lies beside a case, and of everything around what stands on the desk. Units are millimetres, Y up,
 * +Z toward the listener. A rack has its own frame; the desk and the room are laid out in the world, which is the frame of
 * the first thing on the desk.
 */
import {
  lampAndPlant,
  smallThings,
  speakerPlaces,
  subwooferPlace,
  type DecorPlace,
  type StudioSet,
} from '../model/desk/decor.ts';
import { deskFor, deskUnder } from '../model/desk/deskSize.ts';
import { lay } from '../model/desk/lying.ts';
import { caseOutline, cornersOf, middleOf, sizeOf, type Outline, type Rect } from '../model/desk/outline.ts';

export type Point3 = { x: number; y: number; z: number };
export type Bounds3 = { min: Point3; max: Point3 };
export type GearFootprint = { id: string; width: number; depth: number };
export type SurfaceRect = Rect;
export type GearSlot = GearFootprint & { x: number; z: number };

/** What lies beside one case, in the frame of its rack. */
export type RackLayout = {
  /** The top of the desk, which the case stands on. */
  topY: number;
  /** Footprints by id; x/z is the corner nearest the case and the back wall. */
  gear: Map<string, GearSlot>;
  /** The right side and the back of the case, which gear lies beside: it moves along when they move. */
  gearOrigin: { x: number; z: number };
  /** The desktop beside the case: anything dropped here is parked. */
  dropArea: SurfaceRect;
};

export type WorkspaceLayout = {
  floorY: number;
  /** How high the cases reach. */
  caseTop: number;
  /** What each rack and device takes of the air over the desk. */
  content: Bounds3[];
  desk: SurfaceRect & { topY: number; thickness: number };
  rug: SurfaceRect & { thickness: number };
  listener: Point3;
  speakers: { x: number; z: number; yaw: number; tweeterY: number }[];
  floorPlant: { x: number; z: number; height: number };
  /** Null for what was taken off the desk, as for the cactus and the headphones. */
  deskPlant: Point3 | null;
  deskLamp: Point3 | null;
  floorLamp: { x: number; z: number };
  deskCactus: Point3 | null;
  headphones: Point3 | null;
  subwoofer: { x: number; z: number };
  room: SurfaceRect & { ceilingY: number };
};

const DESK_HEIGHT = 740;
export const DESK_THICKNESS = 40;
const DROP_CASE_GAP = 8;
const GEAR_EDGE_MARGIN = 48;
/** As wide as this it is under the smallest desk; under a wider one it keeps `rim` showing at the sides. */
export const RUG = { width: 3200, depth: 1690, thickness: 10, underDesk: 560, rim: 600 };
/**
 * The side walls stand `width` apart while the desk reaches no further than `reach` from the middle; beyond that each
 * steps back by whole acoustic panels, on the side the desk grew to.
 */
const ROOM = { width: 5400, depth: 6900, height: 2460, behindDesk: 2250, reach: 1250, step: 620 };
/** The brick piers of the back wall, at both sides of the middle. */
export const BACK_PIERS = { offset: 1950, width: 520, depth: 190 };
/** How far proud of the back wall the pictures on it hang. */
export const ON_THE_PANELS = 64;
const TWEETER_HEIGHT = 1200;
/** How high a device on the desk is taken to stand. */
const DEVICE_HEIGHT = 100;
const LISTENER_DISTANCE = 1500;

/**
 * `before` is how things lay until now: gear keeps its place beside the case, whatever size that has become. `around` is
 * what else stands on the desk, counted from the middle of the case.
 */
export function planRack(
  caseBounds: Bounds3,
  footprints: readonly GearFootprint[],
  before?: Pick<RackLayout, 'gear' | 'gearOrigin'>,
  around: readonly Outline[] = [],
): RackLayout {
  const { min, max } = caseBounds,
    outline = caseOutline(caseBounds),
    middle = middleOf(outline),
    { width, depth } = sizeOf(outline);
  // The desk this rack would have to itself, which modules can be dropped on.
  const own = deskFor(outline, []);
  const gearOrigin = { x: max.x, z: min.z };
  const kept = new Map(
    before &&
      [...before.gear].map(([id, slot]) => {
        const minX = slot.x + (gearOrigin.x - before.gearOrigin.x) - middle.x,
          minZ = slot.z + (gearOrigin.z - before.gearOrigin.z) - middle.z;
        return [id, { minX, maxX: minX + slot.width, minZ, maxZ: minZ + slot.depth }];
      }),
  );
  const laid = lay(
    cornersOf({ minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 }),
    footprints,
    around,
    kept,
  );
  const gear = new Map(
    laid.map(({ id, minX, maxX, minZ, maxZ }) => [
      id,
      { id, x: middle.x + minX, z: middle.z + minZ, width: maxX - minX, depth: maxZ - minZ },
    ]),
  );
  return {
    topY: min.y,
    gear,
    gearOrigin,
    dropArea: {
      minX: max.x + DROP_CASE_GAP,
      maxX: Math.max(own.maxX, ...[...gear.values()].map(slot => slot.x + slot.width + GEAR_EDGE_MARGIN)),
      minZ: own.minZ,
      maxZ: own.maxZ,
    },
  };
}

/**
 * The desk and the room around all that stands on it. The first thing stands at `first` in the world, with `beside` it
 * what lies there; `others` is what else takes a part of the desk. With `first` null the desk is bare and its top is at
 * the height of the world.
 */
export function planWorkspace(
  first: Bounds3 | null,
  beside?: Pick<RackLayout, 'gear'>,
  others: readonly Bounds3[] = [],
  set: StudioSet = {},
): WorkspaceLayout {
  const topY = first?.min.y ?? 0;
  const floorY = topY - DESK_HEIGHT;

  const taken = first ? [first, ...others] : others,
    standing = taken.map(caseOutline);
  const lying = [...(beside?.gear.values() ?? [])].map(({ x, z, width, depth }) => ({
    minX: x,
    maxX: x + width,
    minZ: z,
    maxZ: z + depth,
  }));
  const desk = { ...deskUnder([...standing, ...lying].map(cornersOf)), topY, thickness: DESK_THICKNESS };
  // The room is laid out about the middle of the desk, which lies under what stands on it.
  const centerX = middleOf(desk).x;
  const deskBack = desk.minZ,
    deskFront = desk.maxZ;

  const listener = { x: centerX, y: floorY + TWEETER_HEIGHT, z: deskFront + LISTENER_DISTANCE };
  const speakers = speakerPlaces(desk).map(({ x, z }) => ({
    x,
    z,
    yaw: Math.atan2(listener.x - x, listener.z - z),
    tweeterY: floorY + TWEETER_HEIGHT,
  }));

  const rugBack = deskFront - RUG.underDesk;
  const rug = {
    minX: Math.min(centerX - RUG.width / 2, desk.minX - RUG.rim),
    maxX: Math.max(centerX + RUG.width / 2, desk.maxX + RUG.rim),
    minZ: rugBack,
    maxZ: rugBack + RUG.depth,
    thickness: RUG.thickness,
  };
  const { lamp, plant } = lampAndPlant(desk, [...standing, ...lying], set);
  const { cactus, headphones } = smallThings(desk, [...standing, ...lying], { lamp, plant }, centerX, set);
  const setDown = (place: DecorPlace | null) =>
    place && {
      x: place.x,
      y: place.onDesk ? topY : standingHeight({ rug, floorY }, place.x, place.z),
      z: place.z,
    };

  const roomBack = deskBack - ROOM.behindDesk;
  const wallAt = (reach: number) => ROOM.width / 2 + Math.ceil(Math.max(0, reach - ROOM.reach) / ROOM.step) * ROOM.step;
  const walls = { minX: centerX - wallAt(centerX - desk.minX), maxX: centerX + wallAt(desk.maxX - centerX) };
  const floorLamp = { x: desk.maxX + 420, z: deskBack - 1780 };

  return {
    floorY,
    caseTop: Math.max(topY, ...taken.map(({ max }) => max.y)),
    content: [
      ...taken,
      ...lying.map(({ minX, maxX, minZ, maxZ }) => ({
        min: { x: minX, y: topY, z: minZ },
        max: { x: maxX, y: topY, z: maxZ },
      })),
    ].map(({ min, max }) => ({ min, max: { ...max, y: Math.max(max.y, topY + DEVICE_HEIGHT) } })),
    desk,
    rug,
    listener,
    speakers,
    floorPlant: { x: desk.minX - 920, z: deskBack - 160, height: 1450 },
    deskPlant: setDown(plant),
    deskLamp: setDown(lamp),
    floorLamp,
    deskCactus: setDown(cactus),
    headphones: setDown(headphones),
    subwoofer: subwooferPlace(desk),
    room: {
      ...walls,
      minZ: roomBack,
      maxZ: roomBack + ROOM.depth,
      ceilingY: floorY + ROOM.height,
    },
  };
}

/** The height something standing at this point rests on. */
export function standingHeight(layout: Pick<WorkspaceLayout, 'rug' | 'floorY'>, x: number, z: number): number {
  const { rug, floorY } = layout;
  const onRug = x >= rug.minX && x <= rug.maxX && z >= rug.minZ && z <= rug.maxZ;
  return onRug ? floorY + rug.thickness : floorY;
}
