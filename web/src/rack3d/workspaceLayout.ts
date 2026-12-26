/**
 * Pure placement of what lies beside a case, and of everything around what stands on the desk. Units are millimetres, Y up,
 * +Z toward the listener. A rack has its own frame; the desk and the room are laid out in the world, which is the frame of
 * the first thing on the desk.
 */
import {
  deskReaching,
  lampAndPlant,
  smallThings,
  speakerPlaces,
  speakerSpread,
  subwooferPlace,
  type DecorPlace,
  type StudioSet,
} from '../model/desk/decor.ts';
import { deskFor, deskUnder } from '../model/desk/deskSize.ts';
import { caseOutline, cornersOf, type Rect } from '../model/desk/outline.ts';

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
  desk: SurfaceRect & { topY: number; thickness: number };
  rug: SurfaceRect & { thickness: number };
  listener: Point3;
  speakers: { x: number; z: number; yaw: number; tweeterY: number }[];
  /** Where the poster hangs on the back wall, left to right: in a wide picture and in a narrow one. */
  poster: { wide: number; narrow: number };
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
const GEAR_GAP = 16;
const GEAR_CASE_GAP = 72;
const DROP_CASE_GAP = 8;
const GEAR_EDGE_MARGIN = 48;
const DESK_GROWTH_STEP = 100;
/** As wide as this it is under the smallest desk; under a wider one it keeps `rim` showing at the sides. */
export const RUG = { width: 3200, depth: 1690, thickness: 10, underDesk: 560, rim: 600 };
/**
 * The side walls stand `width` apart while the desk reaches no further than `reach` from the middle; beyond that each
 * steps back by whole acoustic panels, on the side the desk grew to.
 */
const ROOM = { width: 5400, depth: 6900, height: 2460, behindDesk: 2250, reach: 1250, step: 620 };
/** The brick piers of the back wall, at both sides of the middle. */
export const BACK_PIERS = { offset: 1920, width: 520, depth: 190 };
/** The poster with its frame, and what it keeps free beside it. */
export const POSTER = { width: 592, onPanels: 64, gap: 40, usual: 700 };
/** What can stand between the seat and the wall, as half its width. */
const IN_FRONT = { speaker: 110, lamp: 200 };
const TWEETER_HEIGHT = 1200;
const FRONT_ROOM = 320;
/** What stands higher than this above the desk hides the wall behind it; devices and skiffs don't. */
const TALL = 200;
const LISTENER_DISTANCE = 1500;
/** The part of the desk from its back edge that gear may lie in, two modules deep, however shallow the case is. */
const GEAR_ROOM_DEPTH = 340;

/** The free spot nearest the front of the desk, then nearest the case. */
function freeSlot(item: GearFootprint, taken: readonly GearSlot[], area: SurfaceRect): GearSlot | null {
  const fronts = [area.maxZ, ...taken.map(slot => slot.z - GEAR_GAP)].sort((a, b) => b - a);
  const lefts = [area.minX, ...taken.map(slot => slot.x + slot.width + GEAR_GAP)].sort((a, b) => a - b);
  for (const front of fronts)
    for (const x of lefts) {
      const z = front - item.depth;
      if (z < area.minZ || x + item.width > area.maxX) continue;
      if (
        taken.every(
          slot =>
            x >= slot.x + slot.width + GEAR_GAP ||
            slot.x >= x + item.width + GEAR_GAP ||
            z >= slot.z + slot.depth + GEAR_GAP ||
            slot.z >= z + item.depth + GEAR_GAP,
        )
      )
        return { ...item, x, z };
    }
  return null;
}

/** Gear that already has a place keeps it. The area widens only when a newcomer does not fit in it. */
function packGear(footprints: readonly GearFootprint[], area: SurfaceRect, kept: ReadonlyMap<string, GearSlot>) {
  const depth = area.maxZ - area.minZ;
  const placeable = footprints.map(item => ({ ...item, depth: Math.min(item.depth, depth) }));
  const placed = new Map<string, GearSlot>();
  let maxX = area.maxX;
  for (const item of placeable) {
    const slot = kept.get(item.id);
    if (
      !slot ||
      slot.width !== item.width ||
      slot.depth !== item.depth ||
      slot.x < area.minX ||
      slot.z + slot.depth > area.maxZ
    )
      continue;
    placed.set(item.id, slot);
    while (slot.x + slot.width > maxX) maxX += DESK_GROWTH_STEP;
  }
  for (const item of placeable) {
    if (placed.has(item.id)) continue;
    let slot = freeSlot(item, [...placed.values()], { ...area, maxX });
    while (!slot) {
      maxX += DESK_GROWTH_STEP;
      slot = freeSlot(item, [...placed.values()], { ...area, maxX });
    }
    placed.set(item.id, slot);
  }
  return { slots: new Map(placeable.map(item => [item.id, placed.get(item.id)!])), maxX };
}

/** `before` is how things lay until now: gear keeps its place beside the case, whatever size that has become. */
export function planRack(
  caseBounds: Bounds3,
  footprints: readonly GearFootprint[],
  before?: Pick<RackLayout, 'gear' | 'gearOrigin'>,
): RackLayout {
  const { min, max } = caseBounds;
  // The desk this rack would have to itself: gear lies on that, wherever else things stand.
  const own = deskFor(caseOutline(caseBounds), []);
  const area: SurfaceRect = {
    minX: max.x + GEAR_CASE_GAP,
    maxX: own.maxX - GEAR_EDGE_MARGIN,
    minZ: own.minZ + GEAR_EDGE_MARGIN,
    maxZ: own.maxZ - GEAR_EDGE_MARGIN,
  };
  const gearOrigin = { x: max.x, z: min.z };
  const kept = new Map(
    before &&
      [...before.gear].map(([id, slot]) => [
        id,
        { ...slot, x: slot.x + (gearOrigin.x - before.gearOrigin.x), z: slot.z + (gearOrigin.z - before.gearOrigin.z) },
      ]),
  );
  const packed = packGear(
    footprints,
    { ...area, maxZ: Math.min(area.maxZ, Math.max(max.z, own.minZ + GEAR_ROOM_DEPTH)) },
    kept,
  );
  return {
    topY: min.y,
    gear: packed.slots,
    gearOrigin,
    dropArea: { minX: max.x + DROP_CASE_GAP, maxX: packed.maxX + GEAR_EDGE_MARGIN, minZ: own.minZ, maxZ: own.maxZ },
  };
}

/**
 * The desk and the room around all that stands on it. The first thing stands at `first` in the world, with `beside` it
 * what lies there; `others` is what else takes a part of the desk.
 */
export function planWorkspace(
  first: Bounds3,
  beside?: Pick<RackLayout, 'gear' | 'dropArea'>,
  others: readonly Bounds3[] = [],
  set: StudioSet = {},
): WorkspaceLayout {
  // The room is laid out about the middle of the world, where a case stands; one that grows to one side doesn't drag it along.
  const centerX = 0;
  const topY = first.min.y;
  const floorY = topY - DESK_HEIGHT;

  const standing = [first, ...others].map(caseOutline);
  const under = deskReaching(deskUnder(standing.map(cornersOf)), set);
  // Gear that is parked widens the desk as far as it needs to.
  const area = { ...under, maxX: Math.max(under.maxX, beside?.dropArea.maxX ?? under.maxX) };
  const desk = { ...area, topY, thickness: DESK_THICKNESS };
  const deskBack = desk.minZ,
    deskFront = desk.maxZ;

  const listener = { x: centerX, y: floorY + TWEETER_HEIGHT, z: deskFront + LISTENER_DISTANCE };
  const speakers = speakerPlaces(desk, standing, centerX).map((place, side) => {
    // The right one stands further out, which frees the wall for the pictures beside the rack.
    const x = place.x + side * FRONT_ROOM,
      { z } = place;
    return { x, z, yaw: Math.atan2(listener.x - x, listener.z - z), tweeterY: floorY + TWEETER_HEIGHT };
  });

  const tall = [first, ...others.filter(({ max }) => max.y - topY > TALL)].map(caseOutline);
  const rugBack = deskFront - RUG.underDesk;
  const rug = {
    minX: Math.min(centerX - RUG.width / 2, desk.minX - RUG.rim),
    maxX: Math.max(centerX + RUG.width / 2, desk.maxX + RUG.rim),
    minZ: rugBack,
    maxZ: rugBack + RUG.depth,
    thickness: RUG.thickness,
  };
  const lying = [...(beside?.gear.values() ?? [])].map(({ x, z, width, depth }) => ({
    minX: x,
    maxX: x + width,
    minZ: z,
    maxZ: z + depth,
  }));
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

  // Beside a wider case the poster moves out twice as far as the case takes the speaker, or that would cover its edge.
  const clear = centerX + speakerSpread(tall, centerX),
    hiding = [...speakers.map(({ x, z }) => ({ x, z, half: IN_FRONT.speaker })), { ...floorLamp, half: IN_FRONT.lamp }],
    wall = { z: roomBack + POSTER.onPanels, ...walls };
  return {
    floorY,
    caseTop: Math.max(first.max.y, ...others.map(({ max }) => max.y)),
    desk,
    rug,
    listener,
    speakers,
    poster: {
      wide: posterPlace(clear * 2 - POSTER.usual, wall, listener, hiding),
      narrow: posterPlace(-clear, wall, listener, hiding),
    },
    floorPlant: { x: desk.minX - 460, z: deskBack - 160, height: 1450 },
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

/**
 * The place nearest to the wanted one where the poster hangs whole on a stretch of wall between the piers, with no
 * speaker or lamp before it as seen from the seat.
 */
function posterPlace(
  wanted: number,
  wall: { minX: number; maxX: number; z: number },
  seat: Point3,
  before: readonly { x: number; z: number; half: number }[],
): number {
  const half = POSTER.width / 2,
    inner = BACK_PIERS.offset - BACK_PIERS.width / 2 - half - POSTER.gap,
    outer = BACK_PIERS.offset + BACK_PIERS.width / 2 + half + POSTER.gap;
  const whole = (x: number) =>
    (Math.abs(x) <= inner || Math.abs(x) >= outer) && x - half >= wall.minX && x + half <= wall.maxX;
  const seen = (x: number) =>
    before.every(thing => {
      const spread = (seat.z - wall.z) / (seat.z - thing.z);
      return Math.abs(x - (seat.x + (thing.x - seat.x) * spread)) >= thing.half * spread + half;
    });
  const side = Math.sign(wanted) || 1;
  const places = [wanted, side * inner, side * outer, -side * inner, -side * outer];
  return places.find(x => whole(x) && seen(x)) ?? places.find(whole) ?? side * inner;
}

/** The height something standing at this point rests on. */
export function standingHeight(layout: Pick<WorkspaceLayout, 'rug' | 'floorY'>, x: number, z: number): number {
  const { rug, floorY } = layout;
  const onRug = x >= rug.minX && x <= rug.maxX && z >= rug.minZ && z <= rug.maxZ;
  return onRug ? floorY + rug.thickness : floorY;
}
