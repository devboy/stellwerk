import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Port } from '../generated/contracts.ts';
import { CLIP_LENGTH_MM, clipPlug } from './clipShape.ts';

/** A plug other than the 3.5 mm one of the rack. */
export type PlugKind =
  | 'jack'
  | 'rca'
  | 'xlr'
  | 'din'
  | 'usb-a'
  | 'usb-b'
  | 'usb-c'
  | 'usb-mini'
  | 'usb-micro'
  | 'hdmi'
  | 'hdmi-mini'
  | 'optical'
  | 'clip';

type Socket = NonNullable<Port['socket']>;
const KINDS: Readonly<Record<Socket, PlugKind>> = {
  '6.35': 'jack',
  combo: 'jack',
  rca: 'rca',
  // Its plug is a slim metal shell as well.
  bnc: 'rca',
  xlr: 'xlr',
  din: 'din',
  'din-ring': 'din',
  'usb-a': 'usb-a',
  'usb-b': 'usb-b',
  'usb-c': 'usb-c',
  'usb-mini': 'usb-mini',
  'usb-micro': 'usb-micro',
  hdmi: 'hdmi',
  'hdmi-mini': 'hdmi-mini',
  toslink: 'optical',
  pin: 'clip',
};
/** The plug that goes into a socket as a port names it; null for the 3.5 mm one. */
export const plugKind = (socket: Socket | undefined): PlugKind | null => (socket ? KINDS[socket] : null);

/** A round plug: how far the moulding reaches from its seat, how thick it is, and the metal below the seat. */
type Round = { length: number; radius: number; sleeve: number; pin: number };
/** A data plug: a moulding with a flat metal shell, `width` across and `depth` through, its corners rounded. */
type Flat = { length: number; width: number; depth: number; corner: number; pin: number };
const flat = (width: number, depth: number, corner: number, length = 22): Flat => ({
  length,
  width,
  depth,
  corner,
  pin: 7,
});
/** The plugs that go into sockets; a clip is shaped by itself, see `clipShape`. */
const OTHERS: Readonly<Record<Exclude<PlugKind, 'clip'>, Round | Flat>> = {
  jack: { length: 34, radius: 6.2, sleeve: 3.15, pin: 14 },
  rca: { length: 22, radius: 5, sleeve: 4.2, pin: 6 },
  xlr: { length: 42, radius: 9.6, sleeve: 8.4, pin: 8 },
  din: { length: 30, radius: 7.6, sleeve: 6.6, pin: 7 },
  'usb-a': flat(12, 4.5, 0.3, 26),
  'usb-b': flat(8, 7.3, 1.4),
  'usb-c': flat(8.3, 2.5, 1.2),
  'usb-mini': flat(6.8, 3, 0.7),
  'usb-micro': flat(6.8, 1.8, 0.5),
  hdmi: flat(14, 4.5, 0.8, 28),
  'hdmi-mini': flat(10.4, 2.4, 0.6, 24),
  optical: flat(4.4, 4.4, 1, 20),
};
export const PLUG_KINDS = [...(Object.keys(OTHERS) as (keyof typeof OTHERS)[]), 'clip' as const];

/** Plugs stand along +Y with the contact below; a stackable one flares towards +X, where its cable comes out of the top. */
export type PlugShapes = {
  straight: { body: THREE.BufferGeometry; metal: THREE.BufferGeometry };
  stackable: { body: THREE.BufferGeometry; metal: THREE.BufferGeometry };
  /** The contact below a plug, seen while it is not in a jack. */
  contact: THREE.BufferGeometry;
  /** The others, each with its contact as part of its metal. */
  others: Record<PlugKind, { body: THREE.BufferGeometry; metal: THREE.BufferGeometry }>;
  dispose(): void;
};

const BODY_LENGTH = 17;
const RELIEF_LENGTH = 9;
/** From the seat of a stackable plug to the seat of the plug in the socket on its back. */
export const STACK_HEIGHT = 13;
/** Its top takes in the collar of the plug that sits on it, so no metal shows between the two. */
const STACK_TOP = STACK_HEIGHT + 0.9;
/**
 * A stackable one, after Tiptop's Stackcable: it stands straight above its pin, `radius` to every side at the foot, and
 * flares to one side as far as `flare`. On its top sit the socket for the next plug, above the pin, and beside it at
 * `offset` the cable. The foot is as wide as jacks 9.6 mm apart allow.
 */
export const STACKABLE = { radius: 4.5, flare: 8, offset: 6, top: STACK_TOP } as const;
/** How far the cable of a covered plug goes straight up beside the plugs above before it bends. */
export const STACK_LEAD_MM = 16;
/** Where the jacket starts, just inside the strain relief so that no gap shows when it bends. */
export const PLUG_TAIL = {
  straight: { up: BODY_LENGTH + RELIEF_LENGTH - 1.5, out: 0 },
  stackable: { up: STACK_TOP, out: STACKABLE.offset },
  ...(Object.fromEntries(
    PLUG_KINDS.map(kind => [kind, { up: kind === 'clip' ? CLIP_LENGTH_MM : OTHERS[kind].length, out: 0 }]),
  ) as Record<PlugKind, { up: number; out: number }>),
} as const;

type Profile = [radius: number, height: number][];

function lathe(profile: Readonly<Profile>, segments: number) {
  const smooth = new THREE.LatheGeometry(
    profile.map(([radius, height]) => new THREE.Vector2(radius, height)),
    segments,
  );
  const creased = toCreasedNormals(smooth, THREE.MathUtils.degToRad(38));
  smooth.dispose();
  return creased;
}
function merged(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return geometry;
}

function relief(from: number, radius: number, rings: number): Profile {
  const profile: Profile = [];
  for (let ring = 0; ring < rings; ring += 1) {
    const height = from + 0.4 + ring * 2.1,
      wide = radius - ring * 0.12;
    profile.push([wide, height], [wide, height + 1.2], [1.95, height + 1.35], [1.95, height + 1.95]);
  }
  return profile;
}

function straightBody() {
  const profile: Profile = [
    [0.01, 0.9],
    [2.9, 0.9],
    [3.25, 1.3],
    [3.25, 3.2],
  ];
  for (let rib = 0; rib < 5; rib += 1) {
    const height = 4 + rib * 1.7;
    profile.push([3.3, height], [2.95, height + 0.35], [2.95, height + 0.85], [3.3, height + 1.2]);
  }
  profile.push([3.25, 14], [2.75, 16.2], [2.3, BODY_LENGTH], ...relief(BODY_LENGTH, 2.5, 4));
  profile.push([1.95, BODY_LENGTH + RELIEF_LENGTH - 0.2], [1.6, BODY_LENGTH + RELIEF_LENGTH]);
  return lathe(profile, 22);
}

/** A level through the stackable body: from `left` to `right` of the pin and `half` to the front and the back. */
type Section = [height: number, left: number, right: number, half: number];
const CORNER_STEPS = 4;

/** The outline of a section, its corners rounded, always with as many points. */
function outline([height, left, right, half]: Section) {
  const corner = Math.min(2.6, half);
  return [
    [right - corner, half - corner],
    [corner - left, half - corner],
    [corner - left, corner - half],
    [right - corner, corner - half],
  ].flatMap(([x, z], quarter) =>
    Array.from({ length: CORNER_STEPS + 1 }, (_, step) => {
      const angle = (quarter + step / CORNER_STEPS) * (Math.PI / 2);
      return new THREE.Vector3(x! + corner * Math.cos(angle), height, z! + corner * Math.sin(angle));
    }),
  );
}

/** A closed body through these sections, from the lowest to the highest. */
function loft(sections: readonly Section[]) {
  const rings = sections.map(outline),
    count = rings[0]!.length;
  const points: THREE.Vector3[] = [];
  const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => points.push(a, b, c);
  rings.slice(1).forEach((upper, level) => {
    const lower = rings[level]!;
    for (let at = 0; at < count; at += 1) {
      const next = (at + 1) % count;
      triangle(lower[at]!, upper[next]!, lower[next]!);
      triangle(lower[at]!, upper[at]!, upper[next]!);
    }
  });
  for (const [ring, up] of [
    [rings[0]!, false],
    [rings.at(-1)!, true],
  ] as const) {
    const middle = new THREE.Vector3(0, ring[0]!.y, 0);
    for (let at = 0; at < count; at += 1) {
      const next = (at + 1) % count;
      triangle(middle, ring[up ? next : at]!, ring[up ? at : next]!);
    }
  }
  const flat = new THREE.BufferGeometry().setFromPoints(points);
  // The other shapes carry these as well, and they are drawn together with them.
  flat.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(points.length * 2), 2));
  const creased = toCreasedNormals(flat, THREE.MathUtils.degToRad(38));
  flat.dispose();
  return creased;
}

function stackableBody() {
  const { radius, flare, top } = STACKABLE,
    half = 4;
  // A narrow foot, a small step low on the side of the cable, the flare, and a ribbed band around the top.
  const sections: Section[] = [
    [0.9, radius - 0.7, radius - 0.7, half - 0.6],
    [1.5, radius, radius, half],
    [3.4, radius, radius, half],
    [4.2, radius, radius + 0.7, half],
    [4.8, radius, radius + 0.4, half],
    [8.2, radius, flare, half],
  ];
  for (let rib = 0; rib < 4; rib += 1) {
    const height = 9 + rib * 1.15;
    sections.push(
      [height, radius, flare, half],
      [height + 0.3, radius - 0.3, flare - 0.3, half - 0.3],
      [height + 0.6, radius - 0.3, flare - 0.3, half - 0.3],
      [height + 0.9, radius, flare, half],
    );
  }
  sections.push([top, radius - 0.3, flare - 0.3, half - 0.3]);
  return loft(sections);
}

/** How far the contact reaches out of a plug. */
export const CONTACT_LENGTH = 14;
const contact = () =>
  lathe(
    [
      [0.01, -CONTACT_LENGTH],
      [1.1, -CONTACT_LENGTH + 1],
      [1.7, -CONTACT_LENGTH + 2.6],
      [1.2, -CONTACT_LENGTH + 3.8],
      [1.75, -CONTACT_LENGTH + 4.4],
      [1.75, 0.2],
    ],
    18,
  );
const collar = () =>
  lathe(
    [
      [1.5, 0],
      [2.7, 0],
      [2.7, 0.9],
      [1.5, 0.9],
    ],
    22,
  );
/** A socket like the one in a panel: a flat ring around a deep bore, whose walls lie in the dark. */
const socket = () =>
  lathe(
    [
      [2.3, STACK_TOP - 0.2],
      [2.3, STACK_TOP],
      [1.85, STACK_TOP],
      [1.85, 6],
    ],
    24,
  );

/** The metal ring the cable comes out of, beside the socket. */
const ferrule = () =>
  lathe(
    [
      [2.5, STACK_TOP - 0.1],
      [2.5, STACK_TOP + 0.5],
      [1.75, STACK_TOP + 0.5],
    ],
    18,
  ).translate(STACKABLE.offset, 0, 0);

/** A rounded rectangle standing along the plug's axis, from `from` to `to` above the seat. */
function block(width: number, depth: number, corner: number, from: number, to: number) {
  const x = width / 2,
    z = depth / 2,
    r = Math.min(corner, x, z),
    shape = new THREE.Shape()
      .moveTo(-x + r, -z)
      .lineTo(x - r, -z)
      .quadraticCurveTo(x, -z, x, -z + r)
      .lineTo(x, z - r)
      .quadraticCurveTo(x, z, x - r, z)
      .lineTo(-x + r, z)
      .quadraticCurveTo(-x, z, -x, z - r)
      .lineTo(-x, -z + r)
      .quadraticCurveTo(-x, -z, -x + r, -z);
  const extruded = new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false, curveSegments: 4 });
  return extruded.rotateX(-Math.PI / 2).translate(0, from, 0);
}

/** A moulding around the flat shell, narrowing to the cable. */
function flatPlug({ length, width, depth, corner, pin }: Flat) {
  const moulded = length * 0.62,
    neck = lathe(
      [
        [3.2, moulded],
        [2.6, length - 4],
        [1.95, length],
      ],
      16,
    );
  return {
    body: merged([block(width + 3, depth + 3, corner + 1.4, 0.9, moulded), neck]),
    metal: block(width, depth, corner, -pin, 0.9),
  };
}

/** A round moulding that narrows to its strain relief, and the metal that goes into the socket. */
function otherPlug(kind: PlugKind) {
  if (kind === 'clip') return clipPlug();
  const shape = OTHERS[kind];
  if ('width' in shape) return flatPlug(shape);
  const { length, radius, sleeve, pin } = shape,
    neck = Math.min(radius, 3.4);
  const body = lathe(
    [
      [0.01, 0.9],
      [radius * 0.9, 0.9],
      [radius, 1.8],
      [radius, length * 0.62],
      [neck, length * 0.75],
      [neck * 0.85, length - 4],
      [1.95, length],
    ],
    24,
  );
  const metal = lathe(
    [
      [0.01, -pin],
      [sleeve * 0.55, -pin + 1],
      [sleeve * 0.55, -3],
      [sleeve, -2.6],
      [sleeve, 0.9],
      [radius * 0.9, 0.9],
    ],
    24,
  );
  return { body, metal };
}

export function createPlugShapes(): PlugShapes {
  const others = Object.fromEntries(PLUG_KINDS.map(kind => [kind, otherPlug(kind)])) as PlugShapes['others'];
  const shapes = {
    straight: { body: straightBody(), metal: collar() },
    stackable: { body: stackableBody(), metal: merged([collar(), socket(), ferrule()]) },
  };
  const tip = contact();
  return {
    ...shapes,
    contact: tip,
    others,
    dispose() {
      tip.dispose();
      for (const { body, metal } of [...Object.values(shapes), ...Object.values(others)]) {
        body.dispose();
        metal.dispose();
      }
    },
  };
}
