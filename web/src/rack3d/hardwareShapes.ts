import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLAT_SOCKETS, flatOutline } from '../hardware/socketShapes.ts';

/** The shapes that are cut or faceted around; `name/8` is one of them with that many. */
export type CutShape =
  'knobKeyed' | 'knobFluted' | 'knobScalloped' | 'knobNotched' | 'knobLobed' | 'knobFaceted' | 'capFaceted';

/** The body or the hole of a flat socket, cut to the outline its kind has in the table. */
export type SocketShape = `socket${'Shell' | 'Hole'}/${string}`;

/** Unit hardware shapes: diameter (or side) 1 in X/Y, standing on z = 0 and reaching z = 1. */
export type Shape =
  | CutShape
  | `${CutShape}/${number}`
  | SocketShape
  | 'nut'
  | 'smoothNut'
  | 'jackCollar'
  | 'disc'
  | 'hexDisc'
  | 'hoop'
  | 'ring'
  | 'sleeve'
  | 'knob'
  | 'knobSmooth'
  | 'capInsert'
  | 'indicator'
  | 'triangle'
  | 'collar'
  | 'button'
  | 'toggleNut'
  | 'bat'
  | 'box'
  | 'faderCap'
  | 'slideCap'
  | 'screw'
  | 'ball'
  | 'hexNut'
  | 'keycap'
  | 'pad'
  | 'crossfaderCap'
  | 'pianoKey'
  | 'ballCap';

type ProfilePoint = readonly [radius: number, height: number, fluted?: boolean];
/** `sharpness` is how narrow the cuts are; below 1 they are broad notches with narrow lands. */
type Fluting = { count: number; depth: number; sharpness?: number };

/** Turns a radius/height profile around Z. Fluted points are cut inward at regular angles, like a knurl. */
function turned(profile: readonly ProfilePoint[], segments: number, fluting?: Fluting): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const [radius, height, fluted] of profile) {
    for (let index = 0; index < segments; index += 1) {
      const angle = (index / segments) * Math.PI * 2;
      const cut =
        fluted && fluting
          ? 1 - fluting.depth * Math.pow(0.5 - 0.5 * Math.cos(angle * fluting.count), fluting.sharpness ?? 2)
          : 1;
      positions.push(Math.cos(angle) * radius * cut, Math.sin(angle) * radius * cut, height);
    }
  }
  for (let ring = 0; ring < profile.length - 1; ring += 1) {
    for (let index = 0; index < segments; index += 1) {
      const next = (index + 1) % segments;
      const a = ring * segments + index,
        b = ring * segments + next,
        c = a + segments,
        d = b + segments;
      if (profile[ring]![0] > 0) indices.push(a, b, d);
      if (profile[ring + 1]![0] > 0) indices.push(a, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const creased = toCreasedNormals(geometry, THREE.MathUtils.degToRad(32));
  geometry.dispose();
  return creased;
}

function standingBox() {
  return new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5);
}

/** A dished finger grip: high front and back edges with a hollow between them. */
function faderCap() {
  const outline = new THREE.Shape();
  outline.moveTo(-0.5, 0);
  outline.lineTo(-0.44, 0.92);
  outline.quadraticCurveTo(-0.42, 1, -0.34, 1);
  outline.quadraticCurveTo(0, 0.5, 0.34, 1);
  outline.quadraticCurveTo(0.42, 1, 0.44, 0.92);
  outline.lineTo(0.5, 0);
  return acrossWidth(outline);
}

/** Extrudes a side view (length, height) across the unit width. */
function acrossWidth(outline: THREE.Shape) {
  const extruded = new THREE.ExtrudeGeometry(outline, { depth: 1, bevelEnabled: false, curveSegments: 8 });
  extruded.applyMatrix4(
    new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)),
  );
  extruded.translate(-0.5, 0, 0);
  return extruded;
}

/** A low slide knob with three grip ribs. */
function slideCap() {
  const side: [number, number][] = [
    [-0.5, 0],
    [-0.5, 1],
    [-0.3, 1],
    [-0.3, 0.7],
    [-0.1, 0.7],
    [-0.1, 1],
    [0.1, 1],
    [0.1, 0.7],
    [0.3, 0.7],
    [0.3, 1],
    [0.5, 1],
    [0.5, 0],
  ];
  return acrossWidth(new THREE.Shape(side.map(([u, v]) => new THREE.Vector2(u, v))));
}

const KNOB_PROFILE: readonly ProfilePoint[] = [
  [0.5, 0],
  [0.5, 0.1],
  [0.475, 0.15],
  [0.462, 0.17, true],
  [0.436, 0.86, true],
  [0.41, 0.955],
  [0.372, 1],
  [0, 1],
];

/** A knob cut all the way up under a low dome, which shows its lobes on top and catches the light. */
const LOBE_PROFILE: readonly ProfilePoint[] = [
  [0.5, 0, true],
  [0.49, 0.78, true],
  [0.465, 0.9, true],
  [0.42, 0.955, true],
  [0.3, 0.985, true],
  [0, 1],
];

/** A tall cap: level on top, its flanks hollow. */
function crossfaderCap() {
  const outline = new THREE.Shape();
  outline.moveTo(-0.5, 0);
  outline.quadraticCurveTo(-0.24, 0.42, -0.3, 0.9);
  outline.quadraticCurveTo(-0.3, 1, -0.22, 1);
  outline.lineTo(0.22, 1);
  outline.quadraticCurveTo(0.3, 1, 0.3, 0.9);
  outline.quadraticCurveTo(0.24, 0.42, 0.5, 0);
  return acrossWidth(outline);
}

/** A bar whose top edges are broken: from its back, at y = 0, to its front at -1. */
function pianoKey() {
  const [side, end, drop] = [0.035, 0.008, 0.94];
  const ring = (inset: number, along: number, z: number) => [
    [-0.5 + inset, along - 1, z],
    [0.5 - inset, along - 1, z],
    [0.5 - inset, 0, z],
    [-0.5 + inset, 0, z],
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([...ring(0, 0, 0), ...ring(0, 0, drop), ...ring(side, end, 1)].flat(), 3),
  );
  const indices = [8, 9, 10, 8, 10, 11];
  for (const from of [0, 4])
    for (let index = 0; index < 4; index += 1) {
      const [a, b] = [from + index, from + ((index + 1) % 4)];
      indices.push(a, b, b + 4, a, b + 4, a + 4);
    }
  geometry.setIndex(indices);
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  geometry.dispose();
  return flat;
}

/** A square cap with rounded corners and a softened top edge, `bevel` of it wide and `drop` of its height. */
function keycap(round = 0.1, bevel = 0.03, drop = 0.1) {
  const half = 0.5 - bevel,
    outline = new THREE.Shape();
  outline.moveTo(-half + round, -half);
  for (const [x, y, from] of [
    [half, -half, -90],
    [half, half, 0],
    [-half, half, 90],
    [-half, -half, 180],
  ] as const) {
    outline.absarc(
      x - Math.sign(x) * round,
      y - Math.sign(y) * round,
      round,
      (from * Math.PI) / 180,
      ((from + 90) * Math.PI) / 180,
      false,
    );
  }
  return new THREE.ExtrudeGeometry(outline, {
    depth: 1 - drop,
    bevelEnabled: true,
    bevelThickness: drop,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
}

const BUILDERS: Record<
  Exclude<Shape, `${CutShape}/${number}` | SocketShape>,
  (count?: number) => THREE.BufferGeometry
> = {
  smoothNut: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.74],
        [0.455, 1],
        [0.345, 1],
        [0.31, 0.86],
        [0.31, 0.05],
      ],
      48,
    ),
  nut: () =>
    turned(
      [
        [0.5, 0, true],
        [0.5, 0.74, true],
        [0.455, 1],
        [0.345, 1],
        [0.31, 0.86],
        [0.31, 0.05],
      ],
      48,
      { count: 16, depth: 0.055 },
    ),
  jackCollar: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.75],
        [0.46, 1],
        [0.32, 1],
        [0.32, 0],
      ],
      32,
    ),
  sleeve: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 1],
        [0.36, 1],
        [0.36, 0],
      ],
      20,
    ),
  // A wide thin ring, round even where it is large.
  hoop: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.8],
        [0.47, 1],
        [0.42, 1],
        [0.385, 0.85],
        [0.385, 0],
      ],
      48,
    ),
  disc: () => new THREE.CircleGeometry(0.5, 24),
  // A corner on the x axis.
  hexDisc: () => new THREE.CircleGeometry(0.5, 6),
  ring: () => new THREE.RingGeometry(0.4825, 0.5, 48),
  knob: () => turned(KNOB_PROFILE, 72, { count: 18, depth: 0.075 }),
  knobSmooth: () => turned(KNOB_PROFILE, 40),
  knobFluted: (count = 9) => cutKnob(count, 0.16 * shallower(9, count, 0.5)),
  knobScalloped: (count = 6) => cutKnob(count, 0.2 * shallower(6, count)),
  knobKeyed: (count = 4) => cutKnob(count, 0.14, 12),
  knobNotched: (count = 10) => cutKnob(count, 0.1 * shallower(10, count), 0.25),
  // Below 0.5 the sharpness gives hollow flanks that meet in points.
  knobLobed: (count = 6) =>
    turned(LOBE_PROFILE, count * 24, { count, depth: 0.2 * shallower(6, count), sharpness: 0.35 }),
  knobFaceted: (count = 8) => turned(KNOB_PROFILE, count),
  capFaceted: (count = 8) =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.55],
        [0.47, 1],
        [0, 1],
      ],
      count,
    ),
  keycap: () => keycap(),
  pad: () => keycap(0.12, 0.06, 0.3),
  crossfaderCap,
  pianoKey,
  // Half a ball's height stands below the plate, as on the oval caps of long faders.
  ballCap: () => new THREE.SphereGeometry(0.5, 24, 16).rotateX(Math.PI / 2).translate(0, 0, 0.5),
  hexNut: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.74],
        [0.46, 1],
        [0.345, 1],
        [0.31, 0.86],
        [0.31, 0.05],
      ],
      6,
    ),
  capInsert: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.55],
        [0.47, 1],
        [0, 1],
      ],
      36,
    ),
  indicator: () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0.5),
  // Flat, its base on the x axis and its tip at y = 1.
  triangle: () =>
    new THREE.ExtrudeGeometry(
      new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]),
      { depth: 1, bevelEnabled: false },
    ),
  collar: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.7],
        [0.46, 1],
        [0.42, 1],
        [0.42, 0],
      ],
      32,
    ),
  button: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.72],
        [0.485, 0.86],
        [0.44, 0.96],
        [0.3, 1],
        [0, 1],
      ],
      32,
    ),
  toggleNut: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.45],
        [0.46, 0.55],
        [0.34, 0.55],
        [0.34, 1],
        [0.26, 1],
        [0, 0.9],
      ],
      24,
    ),
  bat: () =>
    turned(
      [
        [0.3, 0],
        [0.34, 0.25],
        [0.48, 0.82],
        [0.5, 0.9],
        [0.42, 0.97],
        [0.22, 1],
        [0, 1],
      ],
      18,
    ),
  box: standingBox,
  faderCap,
  slideCap,
  screw: () =>
    turned(
      [
        [0.5, 0],
        [0.5, 0.45],
        [0.44, 0.8],
        [0.32, 1],
        [0.24, 1],
        [0.24, 0.45],
        [0, 0.45],
      ],
      24,
    ),
  // A polished ball on the panel, seen as its upper half.
  ball: () =>
    turned(
      [
        [0.5, 0],
        [0.48, 0.3],
        [0.41, 0.57],
        [0.32, 0.77],
        [0.2, 0.92],
        [0.1, 0.98],
        [0, 1],
      ],
      28,
    ),
};

/** As wide as 1, and as high as the socket is for that width. */
function socketPiece(piece: 'shell' | 'hole', socket: string) {
  const points = flatOutline(FLAT_SOCKETS[socket]!, piece).map(([x, y]) => new THREE.Vector2(x, -y));
  return new THREE.ExtrudeGeometry(new THREE.Shape(points), { depth: 1, bevelEnabled: false });
}

export type ShapeLibrary = { get(shape: Shape): THREE.BufferGeometry; dispose(): void };

/** More cuts than usual are shallower ones, as in the drawing. */
function shallower(usual: number, count: number, falloff = 1.5) {
  return Math.min(1, (usual / count) ** falloff);
}

function cutKnob(count: number, depth: number, sharpness?: number) {
  return turned(KNOB_PROFILE, Math.max(72, count * 8), { count, depth, sharpness });
}

export function createShapeLibrary(): ShapeLibrary {
  const geometries = new Map<Shape, THREE.BufferGeometry>();
  return {
    get(shape) {
      let geometry = geometries.get(shape);
      if (!geometry) {
        const [name, variant] = shape.split('/') as [keyof typeof BUILDERS | 'socketShell' | 'socketHole', string?];
        geometry =
          name === 'socketShell' || name === 'socketHole'
            ? socketPiece(name === 'socketShell' ? 'shell' : 'hole', variant!)
            : BUILDERS[name](variant ? Number(variant) : undefined);
        geometries.set(shape, geometry);
      }
      return geometry;
    },
    dispose() {
      geometries.forEach(geometry => geometry.dispose());
      geometries.clear();
    },
  };
}
