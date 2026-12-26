import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Plugs stand along +Y with the contact below; a stackable one lets its cable out along +X. */
export type PlugShapes = {
  straight: { body: THREE.BufferGeometry; metal: THREE.BufferGeometry };
  stackable: { body: THREE.BufferGeometry; metal: THREE.BufferGeometry };
  /** The contact below a plug, seen while it is not in a jack. */
  contact: THREE.BufferGeometry;
  dispose(): void;
};

const BODY_LENGTH = 17;
const RELIEF_LENGTH = 9;
/** From the seat of a stackable plug to the seat of the plug in the socket on its back. */
export const STACK_HEIGHT = 13;
const SIDE_HEIGHT = 6.4;
const SIDE_REACH = 14;
/** Where the jacket starts, just inside the strain relief so that no gap shows when it bends. */
export const PLUG_TAIL = {
  straight: { up: BODY_LENGTH + RELIEF_LENGTH - 1.5, out: 0 },
  stackable: { up: SIDE_HEIGHT, out: SIDE_REACH - 1 },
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
  const barrel = lathe(
    [
      [0.01, 0.9],
      [3.6, 0.9],
      [4.1, 1.5],
      [4.1, 10.9],
      [3.7, 11.7],
      [2.7, 11.7],
    ],
    24,
  );
  const side = lathe([[3, 2.6], [2.8, 6], ...relief(6, 2.6, 3), [1.6, SIDE_REACH]], 18);
  return merged([barrel, side.rotateZ(-Math.PI / 2).translate(0, SIDE_HEIGHT, 0)]);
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
      [2.75, 11.6],
      [2.75, 12.1],
      [1.85, 12.1],
      [1.85, 5],
    ],
    24,
  );

export function createPlugShapes(): PlugShapes {
  const shapes = {
    straight: { body: straightBody(), metal: collar() },
    stackable: { body: stackableBody(), metal: merged([collar(), socket()]) },
  };
  const tip = contact();
  return {
    ...shapes,
    contact: tip,
    dispose() {
      tip.dispose();
      for (const { body, metal } of Object.values(shapes)) {
        body.dispose();
        metal.dispose();
      }
    },
  };
}
