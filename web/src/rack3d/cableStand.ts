import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { springStep, SPRINGS, type Moving, type Spring } from '../design/motion.ts';
import { caseFrontAt, type Cabinet } from './cabinet.ts';
import { JACKET_RADIUS } from './cableBody.ts';
import type { CableAnchor } from './cableRoute.ts';
import { createRubber } from './cableRubber.ts';
import { createGlide } from './glide.ts';
import { boxSolid, type Obstacle } from './obstacles.ts';
import { createPlugShapes, PLUG_TAIL, type PlugShapes } from './plugShapes.ts';
import { disposeMeshes, mesh } from './scenery/sceneryParts.ts';
import { standard } from './surfaceMaterial.ts';

/**
 * How the holder is put up: screwed to the right side of the case rather than the left, or standing by itself about the
 * middle of its own frame.
 */
export type HolderSetup = { right?: boolean; apart?: boolean };

/** The holder of the cables: a folded steel comb with patch cables hanging in it by colour. */
export type CableStand = {
  object: THREE.Group;
  /** Puts it up by the case or on its post. When that changes it glides there. */
  /** Without a case it stands by itself, which `setup` has to ask for. */
  arrange(cabinet: Cabinet | null, deskY: number, setup?: HolderSetup): void;
  /** Takes it out of the picture: it takes no room and cannot be pointed at until it is arranged again. */
  putAway(): void;
  /** The colour whose cables the ray meets before `limit`, with the distance to them. */
  pick(ray: THREE.Ray, limit: number): { color: string; distance: number } | null;
  /** The plug of the front cable of a colour. */
  plug(color: string): CableAnchor | null;
  /** Lifts the front cable of the colour pointed at and leaves out the one in the hand. Returns whether the picture changed. */
  show(state: { pointed: string | null; taken: string | null }): boolean;
  /** Lets the holder get to its place and the cables lift and swing out. Returns false once everything is still. */
  step(seconds: number, animated: boolean): boolean;
  bounds(): THREE.Box3;
  /** Its steel, which holds no cable: comb, flange and post. */
  frame(): THREE.Box3;
  /** It stands on its own post, so a picture of the case alone would cut it. */
  apart(): boolean;
  obstacle(): Obstacle;
  dispose(): void;
};

const SLOT_MM = 7.6,
  ROW_MM = 9;
/** From the last slot to the case, so that the side of the case hides no colour from someone who sits a little to the right. */
const ARM_MM = 14;
/** How close to a cable the pointer has to be. */
const REACH_MM = 7;
const PLATE = { thickness: 2, depth: 28, slot: 2.7, slotEnd: 6 };
const FLANGE = { height: 34, thickness: 2 };
/** From the desk to the comb, and from the front of the case back to it; below the top of a low case it keeps this much. */
const HEIGHT_MM = 232,
  BEHIND_FRONT_MM = 16,
  HEADROOM_MM = 8;
/** Beside a case too low to hang it on, the holder stands on a post of its own, its cables clear of the desk by this. */
const POST = { radius: 4.5, base: 30, baseHeight: 5, clear: 14 };
/** A plug rests on the comb with its shoulder; only the strain relief reaches through the slot. */
const SHOULDER_MM = 17;
const HANG_MM = { shortest: 84, longest: 112 };
const LIFT_MM = 9;
/** How far the end of a cable is off to the side at a swing of 1, in millimetres. */
const SWING_MM = 30;
/** A cable of this length swings to and fro about one and a half times a second. */
const PENDULUM: Spring = { response: 0.64, damping: 0.17 };
/** The push a cable gets when it is pulled out or hung up, and what the next ones feel of it. */
const PUSH = { own: 4, next: 0.45 };
const STILL = 100;

/** From the shoulder of the upper plug to the tip of the lower one, of the longest cable. */
const LONGEST_MM = HANG_MM.longest + PLUG_TAIL.straight.up * 2;

/** Whether the case is high enough to hang the holder on its side, its cables clear of a desk at `deskY`. */
export const canHang = (cabinet: Cabinet, deskY: number) =>
  Math.max(...cabinet.outlines.flatMap(({ points }) => points.map(point => point.y))) - HEADROOM_MM >=
  deskY + LONGEST_MM + POST.clear;

/** Differs from cable to cable but not from visit to visit. */
const vary = (seed: number) => {
  const value = Math.sin(seed * 127.1) * 43758.5453;
  return value - Math.floor(value);
};
const joined = (parts: THREE.BufferGeometry[]) => {
  const geometry = mergeGeometries(parts.map(part => (part.index ? part.toNonIndexed() : part)));
  parts.forEach(part => part.dispose());
  return geometry;
};

/**
 * Lets a hanging geometry swing sideways and forwards: not at all at the comb, most at its lower end. Its points are
 * moved here, as morph targets would take two more shaders.
 */
function swinging(
  geometry: THREE.BufferGeometry,
  combY: number,
  length: number,
): (sideways: number, forwards: number) => void {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const rest = (position.array as Float32Array).slice(),
    reach = Float32Array.from(
      { length: position.count },
      (_, index) => SWING_MM * (Math.max(0, combY - rest[index * 3 + 1]!) / length) ** 1.6,
    );
  position.setUsage(THREE.DynamicDrawUsage);
  // Wide enough for any swing, so that it needn't be measured again with every one.
  geometry.computeBoundingSphere();
  geometry.boundingSphere!.radius += SWING_MM;
  let at = [0, 0];
  return (sideways, forwards) => {
    if (sideways === at[0] && forwards === at[1]) return;
    at = [sideways, forwards];
    for (let index = 0; index < position.count; index += 1) {
      position.setX(index, rest[index * 3]! + reach[index]! * sideways);
      position.setZ(index, rest[index * 3 + 2]! + reach[index]! * forwards);
    }
    position.needsUpdate = true;
  };
}

type Hanging = {
  colored: THREE.BufferGeometry;
  metal: THREE.BufferGeometry;
  /** From plug to plug. */ line: readonly THREE.Vector3[];
};

/** What the rubber needs to know of each point: which way the cable runs there, and how much a plug shades it. */
function sheathed(
  geometry: THREE.BufferGeometry,
  way: (index: number) => THREE.Vector3,
  shade: (index: number) => number = () => 0,
): THREE.BufferGeometry {
  const { count } = geometry.getAttribute('position'),
    tangents = new Float32Array(count * 3),
    shades = new Float32Array(count);
  for (let index = 0; index < count; index += 1) {
    way(index).toArray(tangents, index * 3);
    shades[index] = shade(index);
  }
  geometry.setAttribute('cableTangent', new THREE.BufferAttribute(tangents, 3));
  geometry.setAttribute('cableShade', new THREE.BufferAttribute(shades, 1));
  return geometry;
}

/** One cable that hangs by its first plug, which points up. The origin is where that plug's contact begins. */
function hangingCable({ straight, contact }: PlugShapes, color: THREE.Color, seed: number): Hanging {
  const length = HANG_MM.shortest + vary(seed) * (HANG_MM.longest - HANG_MM.shortest),
    tail = -PLUG_TAIL.straight.up;
  const curl = (vary(seed + 3) - 0.5) * 7,
    out = (vary(seed + 7) - 0.35) * 7,
    turn = vary(seed + 13) * 1.6 - 0.8;
  // A cable remembers how it was coiled, so it never hangs quite straight.
  const line = new THREE.CatmullRomCurve3(
    [0, 0.12, 0.34, 0.6, 0.84, 1].map(
      part =>
        new THREE.Vector3(
          curl * Math.sin(part * 4.2 + turn) * part - curl * 0.5 * part,
          tail - part * length,
          out * Math.sin(part * 3.4) * part + part * 1.5,
        ),
    ),
  );
  const RINGS = 40,
    SIDES = 9,
    tube = new THREE.TubeGeometry(line, RINGS, JACKET_RADIUS, SIDES),
    end = line.getPoint(1),
    along = line.getTangent(1);
  const ringOf = (index: number) => Math.floor(index / (SIDES + 1));
  sheathed(
    tube,
    index => tube.tangents[ringOf(index)]!,
    index => 0.7 * Math.max(0, 1 - ((Math.min(ringOf(index), RINGS - ringOf(index)) / RINGS) * length) / 12),
  );
  const upper = new THREE.Matrix4().makeRotationX(Math.PI),
    lower = new THREE.Matrix4().compose(
      end.clone().addScaledVector(along, PLUG_TAIL.straight.up),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.negate()),
      new THREE.Vector3(1, 1, 1),
    );
  const both = (shape: THREE.BufferGeometry) => [upper, lower].map(at => shape.clone().applyMatrix4(at));
  const axis = new THREE.Vector3(0, 1, 0);
  const colored = joined([tube, ...both(straight.body).map(part => sheathed(part, () => axis))]),
    count = colored.getAttribute('position').count;
  colored.setAttribute(
    'color',
    new THREE.BufferAttribute(
      new Float32Array(count * 3).map((_, index) => [color.r, color.g, color.b][index % 3]!),
      3,
    ),
  );
  return {
    colored,
    metal: joined([...both(straight.metal), ...both(contact)]),
    line: [new THREE.Vector3(), ...line.getPoints(8), end.clone().addScaledVector(along, -PLUG_TAIL.straight.up)],
  };
}

/** The comb seen from above, with its slots open to the front. */
function comb(width: number, slots: readonly number[]): THREE.BufferGeometry {
  const { depth, thickness, slot, slotEnd } = PLATE,
    shape = new THREE.Shape(),
    front = depth,
    corner = 3;
  shape.moveTo(width / 2, 0);
  shape.lineTo(-width / 2 + corner, 0);
  shape.absarc(-width / 2 + corner, corner, corner, -Math.PI / 2, -Math.PI, true);
  shape.lineTo(-width / 2, front - corner);
  shape.absarc(-width / 2 + corner, front - corner, corner, Math.PI, Math.PI / 2, true);
  for (const x of slots) {
    // The mouth of a slot is rounded, so a cable finds its way in.
    shape.lineTo(x - slot - 1.2, front);
    shape.quadraticCurveTo(x - slot, front, x - slot, front - 1.6);
    shape.lineTo(x - slot, slotEnd);
    shape.absarc(x, slotEnd, slot, Math.PI, 0, false);
    shape.lineTo(x + slot, front - 1.6);
    shape.quadraticCurveTo(x + slot, front, x + slot + 1.2, front);
  }
  shape.lineTo(width / 2, front);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelSize: 0.35,
    bevelThickness: 0.35,
    bevelSegments: 2,
    curveSegments: 10,
  }).rotateX(Math.PI / 2);
}

type Swing = { lift: Moving; sideways: Moving; forwards: Moving };
const still = (): Moving => ({ value: 0, speed: 0 });

export function createCableStand(colors: readonly string[]): CableStand {
  const object = new THREE.Group();
  object.name = 'cable-stand';
  const width = colors.length * SLOT_MM + 9 + ARM_MM,
    slots = colors.map((_, index) => (index - (colors.length - 1) / 2) * SLOT_MM - 1.5 - ARM_MM / 2);
  const steel = standard({ color: 0x202223, metalness: 0.25, roughness: 0.52 });
  const brass = standard({ color: 0xb08a4a, metalness: 1, roughness: 0.3 });
  const plugMetal = standard({ color: 0xd3d1ca, metalness: 1, roughness: 0.2 });
  const { material: jacket } = createRubber({ vertexColors: true });

  object.add(
    mesh(
      joined(
        [
          comb(width, slots),
          new THREE.BoxGeometry(FLANGE.thickness, FLANGE.height, PLATE.depth).translate(
            width / 2 - FLANGE.thickness / 2,
            -FLANGE.height / 2,
            PLATE.depth / 2,
          ),
          // The folded edge at the back keeps the comb from bending.
          new THREE.BoxGeometry(width, 9, PLATE.thickness).translate(0, -4.5, PLATE.thickness / 2),
        ].map(part => {
          part.deleteAttribute('uv');
          return part;
        }),
      ),
      steel,
      { name: 'stand-comb' },
    ),
  );
  const screw = () =>
    new THREE.CylinderGeometry(3.6, 3.6, 3.4, 24)
      .rotateZ(Math.PI / 2)
      .translate(width / 2 - FLANGE.thickness - 1.7, 0, 0);
  object.add(
    mesh(
      joined([screw().translate(0, -FLANGE.height + 9, 8), screw().translate(0, -FLANGE.height + 9, PLATE.depth - 8)]),
      brass,
      { name: 'stand-screws' },
    ),
  );

  // From the comb down to a round foot on the desk; drawn one millimetre long and stretched to the height.
  const post = mesh(new THREE.CylinderGeometry(POST.radius, POST.radius, 1, 20).translate(0, -0.5, 0), steel, {
      name: 'stand-post',
    }),
    base = mesh(
      new THREE.CylinderGeometry(POST.base, POST.base, POST.baseHeight, 40).translate(0, POST.baseHeight / 2, 0),
      steel,
      { name: 'stand-base' },
    );
  post.position.set(width / 2 - POST.radius - FLANGE.thickness, 0, POST.radius);
  base.position.copy(post.position);

  const plugs = createPlugShapes(),
    seatY = SHOULDER_MM + 0.4;
  const rowZ = (row: number) => PLATE.slotEnd + 2.5 + row * ROW_MM;
  /** The two meshes of what hangs, and what swings them both. */
  const hangs = ({ colored, metal }: { colored: THREE.BufferGeometry; metal: THREE.BufferGeometry }, combY: number) => {
    const meshes = [mesh(colored, jacket), mesh(metal, plugMetal)],
      swings = [swinging(colored, combY, LONGEST_MM), swinging(metal, combY, LONGEST_MM)];
    return {
      meshes,
      swing: (sideways: number, forwards: number) => {
        for (const swing of swings) swing(sideways, forwards);
      },
    };
  };
  const behindParts = colors.map((color, index) => {
    const { colored, metal, line } = hangingCable(plugs, new THREE.Color(color), index * 11 + 2),
      seat = [slots[index]!, seatY, rowZ(0)] as const;
    return {
      colored: colored.translate(...seat),
      metal: metal.translate(...seat),
      line: line.map(point => point.clone().add(new THREE.Vector3(...seat))),
    };
  });
  const behind = hangs(
    {
      colored: joined(behindParts.map(({ colored }) => colored)),
      metal: joined(behindParts.map(({ metal }) => metal)),
    },
    0,
  );
  object.add(...behind.meshes);
  const columns = colors.map((color, index) => {
    const front = new THREE.Group(),
      cable = hangingCable(plugs, new THREE.Color(color), index * 11 + 17),
      parts = hangs(cable, -seatY);
    front.add(...parts.meshes);
    front.position.set(slots[index]!, seatY, rowZ(1));
    object.add(front);
    const lines = [cable.line.map(point => point.clone().add(front.position)), behindParts[index]!.line];
    return { color, front, parts, lines, swing: { lift: still(), sideways: still(), forwards: still() } as Swing };
  });
  plugs.dispose();

  const local = new THREE.Ray(),
    hit = new THREE.Vector3(),
    inverse = new THREE.Matrix4(),
    box = new THREE.Box3();
  /** The holder with its cables, around its own origin; where it belongs and where it is on the way there. */
  const extent = new THREE.Box3().setFromObject(object),
    place = new THREE.Vector3(),
    way = createGlide<{ x: number; y: number; z: number }>();
  const moveTo = ({ x, y, z }: { x: number; y: number; z: number }) => {
    object.position.set(x, y, z);
    object.updateMatrixWorld(true);
  };
  const around = new THREE.Box3(
    new THREE.Vector3(-width / 2, -LONGEST_MM, 0),
    new THREE.Vector3(width / 2, seatY + 16, PLATE.depth + 10),
  );
  let pointed: string | null = null,
    taken: string | null = null;
  /** A cable leaves or comes back, and the ones beside it feel it. */
  const push = (color: string, strength: number) => {
    const at = columns.findIndex(column => column.color === color);
    columns.forEach(({ swing }, index) => {
      if (at < 0) return;
      const away = Math.abs(index - at),
        felt = strength * PUSH.next ** away;
      swing.sideways.speed += felt * (away ? Math.sign(index - at) : 0.35);
      swing.forwards.speed += felt * (away ? 0.3 : 1);
    });
  };
  const pose = () => {
    let sideways = 0,
      forwards = 0;
    for (const { front, parts, swing } of columns) {
      front.position.y = seatY + swing.lift.value * LIFT_MM;
      parts.swing(swing.sideways.value, swing.forwards.value);
      sideways += swing.sideways.value / columns.length;
      forwards += swing.forwards.value / columns.length;
    }
    behind.swing(sideways, forwards);
  };

  return {
    object,
    arrange(cabinet, deskY, { right = false, apart = false } = {}) {
      object.visible = true;
      const outlines = cabinet?.outlines ?? [],
        parts = outlines.map(({ points, minX, maxX }) => ({
          minX,
          maxX,
          low: Math.min(...points.map(point => point.y)),
          high: Math.max(...points.map(point => point.y)),
        }));
      const top = Math.max(...parts.map(({ high }) => high)) - HEADROOM_MM,
        lowest = deskY + LONGEST_MM + POST.clear,
        standing = !cabinet || apart || !canHang(cabinet, deskY);
      // At its height, but never above the case, and above any wider part its flange would reach into.
      let y = standing ? lowest : Math.min(deskY + HEIGHT_MM, top);
      if (!standing)
        for (const { high } of parts) if (high <= y && high > y - FLANGE.height) y = high + FLANGE.height + 2;
      // Hung, it goes beside what is at its height; standing, beside the whole case and in front of its back.
      const beside = standing ? parts : parts.filter(({ low, high }) => low < y && high > y - FLANGE.height);
      const front = standing
        ? Math.max(...outlines.flatMap(({ points }) => points.map(point => point.z)))
        : caseFrontAt(cabinet!, y);
      const out = width / 2 + (standing ? POST.base : 0);
      // Put somewhere by itself, its own frame says where.
      if (apart) place.set(0, y, -PLATE.depth / 2);
      else
        place.set(
          right ? Math.max(...beside.map(({ maxX }) => maxX)) + out : Math.min(...beside.map(({ minX }) => minX)) - out,
          y,
          front - BEHIND_FRONT_MM - PLATE.depth,
        );
      // Its flange and post are made for the left side; on the right it is the other way round.
      object.scale.x = right && !apart ? -1 : 1;
      if (standing) object.add(post, base);
      else object.remove(post, base);
      post.scale.y = y - deskY;
      base.position.y = deskY - y;
      way.to({ x: place.x, y: place.y, z: place.z });
      moveTo(way.shown());
      box.copy(extent);
      if (object.scale.x < 0) [box.min.x, box.max.x] = [-box.max.x, -box.min.x];
      box.translate(place);
      if (standing) box.min.y = deskY;
    },
    putAway() {
      object.visible = false;
      box.makeEmpty();
    },
    pick(ray, limit) {
      if (!object.visible) return null;
      local.copy(ray).applyMatrix4(inverse.copy(object.matrixWorld).invert());
      if (!local.intersectBox(around, hit)) return null;
      let nearest: { color: string; distance: number } | null = null,
        least = REACH_MM ** 2;
      for (const { color, lines } of columns)
        for (const line of lines)
          for (let index = 1; index < line.length; index += 1) {
            const beside = local.distanceSqToSegment(line[index - 1]!, line[index]!, hit),
              apart = beside < JACKET_RADIUS ** 2 ? 0 : beside,
              distance = hit.distanceTo(local.origin);
            if (distance < limit && (apart < least || (!apart && distance < nearest!.distance))) {
              least = apart;
              nearest = { color, distance };
            }
          }
      return nearest;
    },
    plug(color) {
      const column = columns.find(item => item.color === color) ?? columns[0];
      return column
        ? { position: column.front.getWorldPosition(new THREE.Vector3()), normal: new THREE.Vector3(0, -1, 0) }
        : null;
    },
    show(next) {
      if (next.pointed === pointed && next.taken === taken) return false;
      if (next.taken !== taken) {
        if (taken) {
          // It comes back into its slot from above.
          const { swing } = columns.find(({ color }) => color === taken) ?? columns[0]!;
          swing.lift.value = 1;
          push(taken, PUSH.own);
        }
        if (next.taken) push(next.taken, PUSH.own * 0.7);
      }
      ({ pointed, taken } = next);
      for (const { color, front } of columns) front.visible = color !== taken;
      return true;
    },
    step(seconds, animated) {
      let moving = false;
      for (const { color, swing } of columns) {
        const wanted = color === pointed && color !== taken ? 1 : 0;
        if (!animated) {
          if (swing.lift.value !== wanted || swing.sideways.value || swing.forwards.value) moving = true;
          Object.assign(swing, { lift: { value: wanted, speed: 0 }, sideways: still(), forwards: still() });
          continue;
        }
        if (springStep(swing.lift, wanted, wanted ? SPRINGS.lift : SPRINGS.land, seconds, 10)) moving = true;
        if (springStep(swing.sideways, 0, PENDULUM, seconds, STILL)) moving = true;
        if (springStep(swing.forwards, 0, PENDULUM, seconds, STILL)) moving = true;
      }
      pose();
      const travels = way.step(seconds, animated);
      if (travels) moveTo(way.shown());
      return moving || travels;
    },
    bounds: () => box.clone(),
    frame() {
      if (!object.visible) return new THREE.Box3();
      const { x, y, z } = place;
      const steel = new THREE.Box3(
        new THREE.Vector3(x - width / 2, y - FLANGE.height, z),
        new THREE.Vector3(x + width / 2, y + FLANGE.thickness, z + PLATE.depth),
      );
      if (post.parent === object) steel.min.y -= post.scale.y - FLANGE.height;
      return steel;
    },
    apart: () => object.visible && post.parent === object,
    obstacle() {
      const { x, y, z } = place;
      return boxSolid(
        { minX: x - width / 2, maxX: x + width / 2, minZ: z, maxZ: z + PLATE.depth },
        y - FLANGE.height,
        y + 2,
      );
    },
    dispose: () => disposeMeshes(object),
  };
}
