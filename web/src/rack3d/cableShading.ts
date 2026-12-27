import * as THREE from 'three';
import { JACKET_RADIUS, RINGS, type CableBody } from './cableBody.ts';
import type { ContactShadows } from './contactShadows.ts';
import type { SurfaceRect } from './workspaceLayout.ts';

/** A level surface under the rack that cables come to rest on: the desk, or something lying on it. */
export type Floor = SurfaceRect & { y: number };

export type ShadedCable = Pick<CableBody, 'centers' | 'press' | 'revision' | 'opacity'>;

/** Darkens cables where they meet one another, and the surfaces under those that rest on them. */
export type CableShading = {
  object: THREE.Object3D;
  /** Shades these cables as they are drawn now. Does nothing while none of them has moved. */
  /** `passing` while all of them are on their way, when nobody can tell what presses on what. */
  update(cables: readonly ShadedCable[], floors: readonly Floor[], passing?: boolean): void;
  dispose(): void;
};

/** How far apart the middles of two cables are when they begin to shade each other, and when they touch. */
const REACH = 10,
  TOUCH = JACKET_RADIUS * 2;
/** Cables are compared stretch by stretch, and only stretches that come near one another ring by ring. */
const STRETCH = 14;
/** Over a floor, how dark it is right under a cable lying on it, and over how much height that fades. */
const REST = { shade: 0.62, fade: 8, most: 30 };
/** Across the shadow under a cable, from one side to the other. */
const ACROSS = [-1, -0.35, 0.35, 1] as const,
  DARK = [0, 1, 1, 0] as const;
const LIFT = 0.3;

type Box = { min: THREE.Vector3; max: THREE.Vector3 };
type Known = { revision: number; opacity: number; pressed: Float32Array; stretches: Box[]; box: Box };

const emptyBox = (): Box => ({
  min: new THREE.Vector3().setScalar(Infinity),
  max: new THREE.Vector3().setScalar(-Infinity),
});

const near = (a: Box, b: Box) =>
  a.min.x - b.max.x < REACH &&
  b.min.x - a.max.x < REACH &&
  a.min.y - b.max.y < REACH &&
  b.min.y - a.max.y < REACH &&
  a.min.z - b.max.z < REACH &&
  b.min.z - a.max.z < REACH;

const reaches = ({ x, y, z }: THREE.Vector3, { min, max }: Box) =>
  x > min.x - REACH &&
  x < max.x + REACH &&
  y > min.y - REACH &&
  y < max.y + REACH &&
  z > min.z - REACH &&
  z < max.z + REACH;

/** Fills in the box around each stretch of a cable, and the one around all of it. */
function boxesOf(centers: readonly THREE.Vector3[], stretches: Box[], whole: Box) {
  whole.min.setScalar(Infinity);
  whole.max.setScalar(-Infinity);
  for (let first = 0, index = 0; first <= RINGS; first += STRETCH, index += 1) {
    const box = (stretches[index] ??= { min: new THREE.Vector3(), max: new THREE.Vector3() });
    box.min.setScalar(Infinity);
    box.max.setScalar(-Infinity);
    for (let ring = first; ring < Math.min(first + STRETCH, RINGS + 1); ring += 1) {
      box.min.min(centers[ring]!);
      box.max.max(centers[ring]!);
    }
    whole.min.min(box.min);
    whole.max.max(box.max);
  }
}

/** What presses on one ring, and from where; the closest wins. */
function press(pressed: Float32Array, ring: number, from: THREE.Vector3, to: THREE.Vector3, distance: number) {
  const strength = 1 - THREE.MathUtils.smoothstep(distance, TOUCH, REACH),
    at = ring * 4;
  if (strength <= pressed[at + 3]!) return;
  const scale = 1 / Math.max(distance, 1e-3);
  pressed[at] = (to.x - from.x) * scale;
  pressed[at + 1] = (to.y - from.y) * scale;
  pressed[at + 2] = (to.z - from.z) * scale;
  pressed[at + 3] = strength;
}

export function createCableShading(contacts: ContactShadows): CableShading {
  const known = new Map<ShadedCable, Known>();
  let floorsSeen: readonly Floor[] = [],
    room = 0;
  const geometry = new THREE.BufferGeometry();
  const object = contacts.patch(geometry);
  object.frustumCulled = false;
  object.visible = false;

  /** Room for the shadows of so many cables, each a strip along the floor. */
  const reserve = (cables: number) => {
    if (cables <= room) return;
    room = Math.ceil(cables * 1.5);
    const vertices = room * (RINGS + 1) * ACROSS.length,
      indices: number[] = [];
    for (let cable = 0; cable < room; cable += 1)
      for (let ring = 0; ring < RINGS; ring += 1)
        for (let side = 0; side + 1 < ACROSS.length; side += 1) {
          const a = (cable * (RINGS + 1) + ring) * ACROSS.length + side,
            b = a + ACROSS.length;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
    geometry.dispose();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(vertices * 3), 3).setUsage(THREE.DynamicDrawUsage),
    );
    geometry.setAttribute(
      'shade',
      new THREE.BufferAttribute(new Float32Array(vertices), 1).setUsage(THREE.DynamicDrawUsage),
    );
    geometry.setIndex(indices);
  };

  /** Presses anew on the cables that moved and those they are or were close to. `left` is where cables have been before. */
  const shadeEachOther = (cables: readonly ShadedCable[], moved: ReadonlySet<ShadedCable>, left: Box[]) => {
    for (const cable of moved) {
      const own = known.get(cable)!;
      boxesOf(cable.centers, own.stretches, own.box);
      left.push(own.box);
    }
    const again = new Set(cables.filter(cable => left.some(box => near(known.get(cable)!.box, box))));
    for (const cable of again) known.get(cable)!.pressed.fill(0);
    for (let first = 0; first < cables.length; first += 1)
      for (let second = first + 1; second < cables.length; second += 1) {
        const a = cables[first]!,
          b = cables[second]!,
          onA = known.get(a)!,
          onB = known.get(b)!;
        const pressA = again.has(a),
          pressB = again.has(b);
        if (!(pressA || pressB) || !near(onA.box, onB.box)) continue;
        for (let i = 0; i < onA.stretches.length; i += 1)
          for (let j = 0; j < onB.stretches.length; j += 1) {
            const box = onB.stretches[j]!;
            if (!near(onA.stretches[i]!, box)) continue;
            for (let ring = i * STRETCH; ring < Math.min((i + 1) * STRETCH, RINGS + 1); ring += 1) {
              const from = a.centers[ring]!;
              // Most rings of a stretch that comes near another are not near it themselves.
              if (!reaches(from, box)) continue;
              for (let at = j * STRETCH; at < Math.min((j + 1) * STRETCH, RINGS + 1); at += 1) {
                const to = b.centers[at]!,
                  squared = from.distanceToSquared(to);
                if (squared >= REACH * REACH) continue;
                const distance = Math.sqrt(squared);
                if (pressA) press(onA.pressed, ring, from, to, distance);
                if (pressB) press(onB.pressed, at, to, from, distance);
              }
            }
          }
      }
    for (const cable of again) cable.press(known.get(cable)!.pressed);
  };

  /** Writes the strips under all cables that are low enough over a floor to shade it. */
  const shadeFloors = (cables: readonly ShadedCable[], floors: readonly Floor[]) => {
    reserve(cables.length);
    const points = geometry.getAttribute('position') as THREE.BufferAttribute | undefined,
      shades = geometry.getAttribute('shade') as THREE.BufferAttribute | undefined;
    if (!points || !shades) return;
    let vertex = 0,
      darkest = 0;
    for (const cable of cables) {
      const { centers } = cable;
      for (let ring = 0; ring <= RINGS; ring += 1) {
        const { x, y, z } = centers[ring]!;
        let floor = -Infinity;
        for (const { minX, maxX, minZ, maxZ, y: top } of floors)
          if (top > floor && top < y && x > minX && x < maxX && z > minZ && z < maxZ) floor = top;
        const height = y - JACKET_RADIUS - floor,
          shade = height < REST.most ? REST.shade * cable.opacity * Math.exp(-Math.max(0, height) / REST.fade) : 0;
        darkest = Math.max(darkest, shade);
        const behind = centers[Math.max(0, ring - 1)]!,
          ahead = centers[Math.min(RINGS, ring + 1)]!;
        const alongX = ahead.x - behind.x,
          alongZ = ahead.z - behind.z,
          way = Math.hypot(alongX, alongZ) || 1;
        const width = JACKET_RADIUS * 1.4 + Math.max(0, Math.min(height, REST.most)) * 0.4;
        for (let side = 0; side < ACROSS.length; side += 1, vertex += 1) {
          const across = (ACROSS[side]! * width) / way;
          points.setXYZ(vertex, x - alongZ * across, (shade ? floor : y) + LIFT, z + alongX * across);
          shades.setX(vertex, shade * DARK[side]!);
        }
      }
    }
    geometry.setDrawRange(0, cables.length * RINGS * (ACROSS.length - 1) * 6);
    points.needsUpdate = true;
    shades.needsUpdate = true;
    object.visible = darkest > 0.01;
  };

  return {
    object,
    update(cables, floors, passing) {
      // Cables that are all on their way only shade what lies under them. What they press on each other is found anew
      // once they have come to rest: what is remembered of them stays as it was.
      if (passing) return shadeFloors(cables, floors);
      const moved = new Set<ShadedCable>(),
        left: Box[] = [];
      let changed = floors !== floorsSeen || cables.length !== known.size;
      for (const cable of cables) {
        let own = known.get(cable);
        if (own && own.revision === cable.revision && own.opacity === cable.opacity) continue;
        changed = true;
        moved.add(cable);
        if (own) left.push({ min: own.box.min.clone(), max: own.box.max.clone() });
        else
          known.set(
            cable,
            (own = {
              revision: 0,
              opacity: 0,
              pressed: new Float32Array((RINGS + 1) * 4),
              stretches: [],
              box: emptyBox(),
            }),
          );
        own.revision = cable.revision;
        own.opacity = cable.opacity;
      }
      if (!changed) return;
      const present = new Set(cables);
      for (const [cable, own] of known)
        if (!present.has(cable)) {
          left.push(own.box);
          known.delete(cable);
        }
      floorsSeen = floors;
      shadeEachOther(cables, moved, left);
      shadeFloors(cables, floors);
    },
    dispose() {
      geometry.dispose();
    },
  };
}
