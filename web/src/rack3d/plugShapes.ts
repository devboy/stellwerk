import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Port } from '../generated/contracts.ts';

/** A plug other than the 3.5 mm one of the rack. */
export type PlugKind = 'jack' | 'rca' | 'xlr' | 'din' | 'usb';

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
  'usb-a': 'usb',
  'usb-b': 'usb',
  'usb-c': 'usb',
  'usb-mini': 'usb',
  'usb-micro': 'usb',
  // Their plugs are small moulded ones too.
  hdmi: 'usb',
  toslink: 'usb',
};
/** The plug that goes into a socket as a port names it; null for the 3.5 mm one. */
export const plugKind = (socket: Socket | undefined): PlugKind | null => (socket ? KINDS[socket] : null);

/** How far the moulding reaches from its seat, how thick it is, and how much metal shows below the seat. */
const OTHERS: Readonly<Record<PlugKind, { length: number; radius: number; sleeve: number; pin: number }>> = {
  jack: { length: 34, radius: 6.2, sleeve: 3.15, pin: 14 },
  rca: { length: 22, radius: 5, sleeve: 4.2, pin: 6 },
  xlr: { length: 42, radius: 9.6, sleeve: 8.4, pin: 8 },
  din: { length: 30, radius: 7.6, sleeve: 6.6, pin: 7 },
  usb: { length: 24, radius: 5.4, sleeve: 3.6, pin: 7 },
};
export const PLUG_KINDS = Object.keys(OTHERS) as PlugKind[];

/** Plugs stand along +Y with the contact below; a stackable one lets its cable out along +X. */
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
/**
 * A stackable one, sized after Tiptop's Stackcable: a slim round body hardly wider than a plain plug, and low at its
 * side a short relief out of which the cable leaves flat.
 */
export const STACKABLE = { radius: 3.5, height: 5, reach: 8 } as const;
/** Its top takes in the collar of the plug that sits on it, so no metal shows between the two. */
const STACK_TOP = STACK_HEIGHT + 0.9;
/** Where the jacket starts, just inside the strain relief so that no gap shows when it bends. */
export const PLUG_TAIL = {
  straight: { up: BODY_LENGTH + RELIEF_LENGTH - 1.5, out: 0 },
  stackable: { up: STACKABLE.height, out: STACKABLE.reach - 1 },
  ...(Object.fromEntries(PLUG_KINDS.map(kind => [kind, { up: OTHERS[kind].length, out: 0 }])) as Record<
    PlugKind,
    { up: number; out: number }
  >),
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

function stackableBody() {
  const { radius, height, reach } = STACKABLE;
  const barrel = lathe(
    [
      [0.01, 0.9],
      [3, 0.9],
      [radius, 1.5],
      [radius, STACK_TOP - 0.4],
      [radius - 0.3, STACK_TOP],
      [2.3, STACK_TOP],
    ],
    24,
  );
  const side = lathe(
    [
      [2.4, radius - 1],
      [2.2, radius + 1.5],
      [1.85, reach - 1.5],
      [1.75, reach],
    ],
    16,
  );
  return merged([barrel, side.rotateZ(-Math.PI / 2).translate(0, height, 0)]);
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

/** A round moulding that narrows to its strain relief, and the metal that goes into the socket. */
function otherPlug(kind: PlugKind) {
  const { length, radius, sleeve, pin } = OTHERS[kind],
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
    stackable: { body: stackableBody(), metal: merged([collar(), socket()]) },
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
