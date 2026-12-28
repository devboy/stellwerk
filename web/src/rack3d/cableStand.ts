import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { springStep, SPRINGS, type Moving, type Spring } from '../design/motion.ts';
import { caseFrontAt, type Cabinet } from './cabinet.ts';
import { JACKET_RADIUS } from './cableBody.ts';
import type { HeldOffer, Lead } from '../model/leads.ts';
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
export type HolderSetup = { right?: boolean; apart?: boolean; /** Clip leads hang in it too. */ clips?: boolean };

/**
 * The holder of the cables: a folded steel comb with patch cables hanging in it by colour, and where there are pins to
 * clip leads to, a rail above and behind them with the clip leads.
 */
export type CableStand = {
  object: THREE.Group;
  /** Puts it up by the case or on its post. When that changes it glides there. */
  /** Without a case it stands by itself, which `setup` has to ask for. */
  arrange(cabinet: Cabinet | null, deskY: number, setup?: HolderSetup): void;
  /** Takes it out of the picture: it takes no room and cannot be pointed at until it is arranged again. */
  putAway(): void;
  /** The lead whose colour the ray meets before `limit`, with the distance to it. */
  pick(ray: THREE.Ray, limit: number): (HeldOffer & { distance: number }) | null;
  /** The plug or clip of the front lead of a colour. */
  plug(color: string, lead: Lead): CableAnchor | null;
  /** Lifts the front one of what is pointed at and leaves out the one in the hand. Returns whether the picture changed. */
  show(state: { pointed: HeldOffer | null; taken: HeldOffer | null }): boolean;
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
/** A clip bites onto the comb itself, so only its jaws stand above it. */
const CLIP_SEAT_MM = 4.5;
/** How thick the wire of a clip lead is beside a patch cable. */
const CLIP_WIRE = 0.62;
/**
 * The clip leads take no width of their own, so that the holder stays in the room a rack leaves it. Their rail runs
 * behind the comb, high enough for their colours to show above the plugs of the cables, and they hang between those.
 */
const RAIL = { rise: 68, depth: 6, z: -3, thickness: 2, post: 2 };
const around = new THREE.Box3();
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

/**
 * One lead that hangs by its first plug or clip, which points up. The origin is where that plug's contact begins, or
 * where the clip takes hold.
 */
function hangingCable(
  { straight, contact, others }: PlugShapes,
  lead: Lead,
  color: THREE.Color,
  seed: number,
): Hanging {
  const end = lead === 'clip' ? others.clip : straight,
    reach = PLUG_TAIL[lead === 'clip' ? 'clip' : 'straight'].up,
    length = HANG_MM.shortest + vary(seed) * (HANG_MM.longest - HANG_MM.shortest),
    tail = -reach;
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
    tube = new THREE.TubeGeometry(line, RINGS, JACKET_RADIUS * (lead === 'clip' ? CLIP_WIRE : 1), SIDES),
    far = line.getPoint(1),
    along = line.getTangent(1);
  const ringOf = (index: number) => Math.floor(index / (SIDES + 1));
  sheathed(
    tube,
    index => tube.tangents[ringOf(index)]!,
    index => 0.7 * Math.max(0, 1 - ((Math.min(ringOf(index), RINGS - ringOf(index)) / RINGS) * length) / 12),
  );
  const upper = new THREE.Matrix4().makeRotationX(Math.PI),
    lower = new THREE.Matrix4().compose(
      far.clone().addScaledVector(along, reach),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.negate()),
      new THREE.Vector3(1, 1, 1),
    );
  const both = (shape: THREE.BufferGeometry) => [upper, lower].map(at => shape.clone().applyMatrix4(at));
  const axis = new THREE.Vector3(0, 1, 0);
  const colored = joined([tube, ...both(end.body).map(part => sheathed(part, () => axis))]),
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
    // A clip's jaws are its contact.
    metal: joined([...both(end.metal), ...(lead === 'patch' ? both(contact) : [])]),
    line: [new THREE.Vector3(), ...line.getPoints(8), far.clone().addScaledVector(along, -reach)],
  };
}

/** The comb seen from above, with its slots open to the front, each at `x` and `slot` wide to either side. */
function comb(width: number, slots: readonly { x: number; slot: number }[]): THREE.BufferGeometry {
  const { depth, thickness, slotEnd } = PLATE,
    shape = new THREE.Shape(),
    front = depth,
    corner = 3;
  shape.moveTo(width / 2, 0);
  shape.lineTo(-width / 2 + corner, 0);
  shape.absarc(-width / 2 + corner, corner, corner, -Math.PI / 2, -Math.PI, true);
  shape.lineTo(-width / 2, front - corner);
  shape.absarc(-width / 2 + corner, front - corner, corner, Math.PI, Math.PI / 2, true);
  for (const { x, slot } of slots) {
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
  const steel = standard({ color: 0x202223, metalness: 0.25, roughness: 0.52 });
  const brass = standard({ color: 0xb08a4a, metalness: 1, roughness: 0.3 });
  const plugMetal = standard({ color: 0xd3d1ca, metalness: 1, roughness: 0.2 });
  const { material: jacket } = createRubber({ vertexColors: true });

  const plugs = createPlugShapes();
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

  /** A comb with its slots and leads: the cables by their colours, and with `clips` as many clip leads beside them. */
  const build = (clips: boolean) => {
    const cables = colors.length * SLOT_MM,
      width = cables + 9 + ARM_MM,
      from = -width / 2 + 3;
    const offers = [
      // Half a slot along from the cables, so that each is seen between two of them.
      ...(clips
        ? colors.map((color, index) => ({ color, lead: 'clip' as Lead, x: from + (index + 1) * SLOT_MM, z: RAIL.z }))
        : []),
      ...colors.map((color, index) => ({
        color,
        lead: 'patch' as Lead,
        x: from + (index + 0.5) * SLOT_MM,
        z: rowZ(1),
      })),
    ];
    const slots = colors.map((_, index) => ({ x: from + (index + 0.5) * SLOT_MM, slot: PLATE.slot }));
    const rail = () => {
      const left = from,
        right = from + cables + SLOT_MM / 2 + 3;
      return [
        new THREE.BoxGeometry(right - left, RAIL.thickness, RAIL.depth).translate(
          (left + right) / 2,
          RAIL.rise - RAIL.thickness / 2,
          RAIL.z,
        ),
        // Up from the back of the comb, at both ends.
        ...[left + RAIL.post / 2, right - RAIL.post / 2].map(x =>
          new THREE.BoxGeometry(RAIL.post, RAIL.rise, RAIL.post).translate(x, RAIL.rise / 2, 0),
        ),
      ];
    };
    const comb3d = mesh(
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
          ...(clips ? rail() : []),
        ].map(part => {
          part.deleteAttribute('uv');
          return part;
        }),
      ),
      steel,
      { name: 'stand-comb' },
    );
    const screw = () =>
      new THREE.CylinderGeometry(3.6, 3.6, 3.4, 24)
        .rotateZ(Math.PI / 2)
        .translate(width / 2 - FLANGE.thickness - 1.7, 0, 0);
    const screws = mesh(
      joined([screw().translate(0, -FLANGE.height + 9, 8), screw().translate(0, -FLANGE.height + 9, PLATE.depth - 8)]),
      brass,
      { name: 'stand-screws' },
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

    /** How high above what carries it a lead takes hold, and how high above the comb that is. */
    const holdY = ({ lead }: HeldOffer) => (lead === 'clip' ? CLIP_SEAT_MM : SHOULDER_MM + 0.4),
      seatY = (offer: HeldOffer) => (offer.lead === 'clip' ? RAIL.rise : 0) + holdY(offer);
    // A second cable of each colour hangs behind the one that is taken.
    const behindParts = colors.map((color, index) => {
      const offer = offers[offers.length - colors.length + index]!,
        { colored, metal, line } = hangingCable(plugs, 'patch', new THREE.Color(color), index * 11 + 2),
        seat = [offer.x, seatY(offer), rowZ(0)] as const;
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
    const columns = offers.map((offer, index) => {
      const front = new THREE.Group(),
        cable = hangingCable(plugs, offer.lead, new THREE.Color(offer.color), index * 11 + 17),
        parts = hangs(cable, -holdY(offer));
      front.add(...parts.meshes);
      front.position.set(offer.x, seatY(offer), offer.z);
      const behindLine = offer.lead === 'patch' ? [behindParts[index - (offers.length - colors.length)]!.line] : [];
      const lines = [cable.line.map(point => point.clone().add(front.position)), ...behindLine];
      const swing: Swing = { lift: still(), sideways: still(), forwards: still() };
      return { color: offer.color, lead: offer.lead, rest: seatY(offer), front, parts, lines, swing };
    });
    const group = new THREE.Group();
    group.add(comb3d, screws, ...behind.meshes, ...columns.map(({ front }) => front));
    /** The holder with its leads, around its own origin. */
    const extent = new THREE.Box3().setFromObject(group);
    return { clips, width, group, post, base, behind, columns, extent };
  };
  let built = build(false);
  object.add(built.group);

  const local = new THREE.Ray(),
    hit = new THREE.Vector3(),
    inverse = new THREE.Matrix4(),
    box = new THREE.Box3();
  /** Where the holder belongs and where it is on the way there. */
  const place = new THREE.Vector3(),
    way = createGlide<{ x: number; y: number; z: number }>();
  const moveTo = ({ x, y, z }: { x: number; y: number; z: number }) => {
    object.position.set(x, y, z);
    object.updateMatrixWorld(true);
  };
  let pointed: HeldOffer | null = null,
    taken: HeldOffer | null = null;
  const same = (a: HeldOffer | null, b: HeldOffer | null) => a?.color === b?.color && a?.lead === b?.lead;
  const columnOf = (offer: HeldOffer) => built.columns.findIndex(column => same(column, offer));
  /** A cable leaves or comes back, and the ones beside it feel it. */
  const push = (offer: HeldOffer, strength: number) => {
    const at = columnOf(offer);
    built.columns.forEach(({ swing }, index) => {
      if (at < 0) return;
      const away = Math.abs(index - at),
        felt = strength * PUSH.next ** away;
      swing.sideways.speed += felt * (away ? Math.sign(index - at) : 0.35);
      swing.forwards.speed += felt * (away ? 0.3 : 1);
    });
  };
  const hideTaken = () => {
    for (const column of built.columns) column.front.visible = !same(column, taken);
  };
  const pose = () => {
    const { columns, behind } = built;
    let sideways = 0,
      forwards = 0;
    for (const { front, rest, parts, swing } of columns) {
      front.position.y = rest + swing.lift.value * LIFT_MM;
      parts.swing(swing.sideways.value, swing.forwards.value);
      sideways += swing.sideways.value / columns.length;
      forwards += swing.forwards.value / columns.length;
    }
    behind.swing(sideways, forwards);
  };

  return {
    object,
    arrange(cabinet, deskY, { right = false, apart = false, clips = false } = {}) {
      object.visible = true;
      if (clips !== built.clips) {
        object.remove(built.group, built.post, built.base);
        // Its materials go on to the next one.
        built.group.traverse(child => child instanceof THREE.Mesh && child.geometry.dispose());
        built.post.geometry.dispose();
        built.base.geometry.dispose();
        built = build(clips);
        object.add(built.group);
        hideTaken();
      }
      const { width, post, base, extent } = built;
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
      const { width, columns } = built;
      local.copy(ray).applyMatrix4(inverse.copy(object.matrixWorld).invert());
      around.min.set(-width / 2, -LONGEST_MM, RAIL.z - REACH_MM);
      around.max.set(width / 2, RAIL.rise + CLIP_SEAT_MM + 16, PLATE.depth + 10);
      if (!local.intersectBox(around, hit)) return null;
      let nearest: (HeldOffer & { distance: number }) | null = null,
        least = REACH_MM ** 2;
      for (const { color, lead, lines } of columns)
        for (const line of lines)
          for (let index = 1; index < line.length; index += 1) {
            const beside = local.distanceSqToSegment(line[index - 1]!, line[index]!, hit),
              apart = beside < JACKET_RADIUS ** 2 ? 0 : beside,
              distance = hit.distanceTo(local.origin);
            if (distance < limit && (apart < least || (!apart && distance < nearest!.distance))) {
              least = apart;
              nearest = { color, lead, distance };
            }
          }
      return nearest;
    },
    plug(color, lead) {
      const column = built.columns[columnOf({ color, lead })] ?? built.columns[0];
      return column
        ? {
            position: column.front.getWorldPosition(new THREE.Vector3()),
            normal: new THREE.Vector3(0, -1, 0),
            ...(column.lead === 'clip' && { socket: 'pin' }),
          }
        : null;
    },
    show(next) {
      if (same(next.pointed, pointed) && same(next.taken, taken)) return false;
      if (!same(next.taken, taken)) {
        if (taken) {
          // It comes back into its slot from above.
          const column = built.columns[columnOf(taken)] ?? built.columns[0]!;
          column.swing.lift.value = 1;
          push(taken, PUSH.own);
        }
        if (next.taken) push(next.taken, PUSH.own * 0.7);
      }
      ({ pointed, taken } = next);
      hideTaken();
      return true;
    },
    step(seconds, animated) {
      let moving = false;
      for (const column of built.columns) {
        const { swing } = column,
          wanted = same(column, pointed) && !same(column, taken) ? 1 : 0;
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
      const { x, y, z } = place,
        { width, post } = built;
      const steel = new THREE.Box3(
        new THREE.Vector3(x - width / 2, y - FLANGE.height, z),
        new THREE.Vector3(x + width / 2, y + (built.clips ? RAIL.rise : FLANGE.thickness), z + PLATE.depth),
      );
      if (post.parent === object) steel.min.y -= post.scale.y - FLANGE.height;
      return steel;
    },
    apart: () => object.visible && built.post.parent === object,
    obstacle() {
      const { x, y, z } = place,
        { width, clips } = built;
      return boxSolid(
        {
          minX: x - width / 2,
          maxX: x + width / 2,
          minZ: clips ? z + RAIL.z - RAIL.depth / 2 : z,
          maxZ: z + PLATE.depth,
        },
        y - FLANGE.height,
        y + (clips ? RAIL.rise : 2),
      );
    },
    dispose() {
      // Whichever way it is up, what is not hung on it has to go too.
      object.add(built.post, built.base);
      disposeMeshes(object);
      plugs.dispose();
    },
  };
}
