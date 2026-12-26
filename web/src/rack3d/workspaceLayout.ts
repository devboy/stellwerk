/** Pure placement of everything around the case. World units are millimetres, Y up, +Z toward the listener. */

export type Point3 = { x: number; y: number; z: number };
export type Bounds3 = { min: Point3; max: Point3 };
export type GearFootprint = { id: string; width: number; depth: number };
export type SurfaceRect = { minX: number; maxX: number; minZ: number; maxZ: number };
export type GearSlot = GearFootprint & { x: number; z: number };

export type WorkspaceLayout = {
  floorY: number;
  /** How high the case reaches. */
  caseTop: number;
  desk: SurfaceRect & { topY: number; thickness: number };
  /** The desktop beside the case: anything dropped here is parked. */
  dropArea: SurfaceRect;
  /** Footprints by id; x/z is the corner nearest the case and the back wall. */
  gear: Map<string, GearSlot>;
  /** The right side and the back of the case, which gear lies beside: it moves along when they move. */
  gearOrigin: { x: number; z: number };
  rug: SurfaceRect & { thickness: number };
  listener: Point3;
  speakers: { x: number; z: number; yaw: number; tweeterY: number }[];
  floorPlant: { x: number; z: number; height: number };
  deskPlant: { x: number; z: number };
  deskLamp: { x: number; z: number };
  floorLamp: { x: number; z: number };
  room: SurfaceRect & { ceilingY: number };
};

const DESK_WIDTH = 2000;
const DESK_DEPTH = 900;
const DESK_HEIGHT = 740;
const DESK_THICKNESS = 40;
const REAR_CLEARANCE = 130;
const GEAR_GAP = 16;
const GEAR_CASE_GAP = 72;
const DROP_CASE_GAP = 8;
const GEAR_EDGE_MARGIN = 48;
const DESK_GROWTH_STEP = 100;
const RUG = { width: 3200, depth: 1690, thickness: 10, underDesk: 560 };
const ROOM = { width: 5400, depth: 6900, height: 2460, behindDesk: 2250 };
const TWEETER_HEIGHT = 1200;
const LISTENER_DISTANCE = 1500;
/** The speakers stand this far from the middle, and further out for a case that needs the room. */
const SPEAKER_SPREAD = 700,
  SPEAKER_CASE_GAP = 365;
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
export function planWorkspace(
  caseBounds: Bounds3,
  footprints: readonly GearFootprint[],
  before?: Pick<WorkspaceLayout, 'gear' | 'gearOrigin'>,
): WorkspaceLayout {
  const { min, max } = caseBounds;
  // The room is laid out about the middle of the world, where a case stands; one that grows to one side doesn't drag it along.
  const centerX = 0,
    reach = Math.max(-min.x, max.x);
  const caseDepth = max.z - min.z;
  const topY = min.y;
  const floorY = topY - DESK_HEIGHT;

  const halfDesk = Math.max(DESK_WIDTH, reach * 2 + 1300) / 2;
  const deskBack = min.z - REAR_CLEARANCE;
  const deskFront = deskBack + Math.max(DESK_DEPTH, caseDepth + REAR_CLEARANCE + 160);
  const area: SurfaceRect = {
    minX: max.x + GEAR_CASE_GAP,
    maxX: centerX + halfDesk - GEAR_EDGE_MARGIN,
    minZ: deskBack + GEAR_EDGE_MARGIN,
    maxZ: deskFront - GEAR_EDGE_MARGIN,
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
    { ...area, maxZ: Math.min(area.maxZ, Math.max(max.z, deskBack + GEAR_ROOM_DEPTH)) },
    kept,
  );
  const desk = {
    minX: centerX - halfDesk,
    maxX: packed.maxX + GEAR_EDGE_MARGIN,
    minZ: deskBack,
    maxZ: deskFront,
    topY,
    thickness: DESK_THICKNESS,
  };

  const listener = { x: centerX, y: floorY + TWEETER_HEIGHT, z: deskFront + LISTENER_DISTANCE };
  const speakerZ = deskBack - 215;
  const speakers = [-1, 1].map(side => {
    const x = centerX + side * Math.max(SPEAKER_SPREAD, reach + SPEAKER_CASE_GAP);
    return {
      x,
      z: speakerZ,
      yaw: Math.atan2(listener.x - x, listener.z - speakerZ),
      tweeterY: floorY + TWEETER_HEIGHT,
    };
  });

  const rugBack = deskFront - RUG.underDesk;
  const roomBack = deskBack - ROOM.behindDesk;
  const roomHalf = Math.max(ROOM.width / 2, desk.maxX - centerX + 900);
  return {
    floorY,
    caseTop: max.y,
    desk,
    gear: packed.slots,
    gearOrigin,
    dropArea: { minX: max.x + DROP_CASE_GAP, maxX: desk.maxX, minZ: desk.minZ, maxZ: desk.maxZ },
    rug: {
      minX: centerX - RUG.width / 2,
      maxX: centerX + RUG.width / 2,
      minZ: rugBack,
      maxZ: rugBack + RUG.depth,
      thickness: RUG.thickness,
    },
    listener,
    speakers,
    floorPlant: { x: desk.minX - 460, z: deskBack - 160, height: 1450 },
    deskPlant: { x: desk.minX + 200, z: deskBack + 240 },
    deskLamp: { x: desk.minX + 430, z: deskBack + 105 },
    floorLamp: { x: desk.maxX + 420, z: deskBack - 1780 },
    room: {
      minX: centerX - roomHalf,
      maxX: centerX + roomHalf,
      minZ: roomBack,
      maxZ: roomBack + ROOM.depth,
      ceilingY: floorY + ROOM.height,
    },
  };
}

/** The height something standing at this point rests on. */
export function standingHeight(layout: WorkspaceLayout, x: number, z: number): number {
  const { rug, floorY } = layout;
  const onRug = x >= rug.minX && x <= rug.maxX && z >= rug.minZ && z <= rug.maxZ;
  return onRug ? floorY + rug.thickness : floorY;
}
