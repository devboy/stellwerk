import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Gear, GearBody, GearRecess } from '../../generated/contracts.ts';
import { overhangMm, type CaseSide } from '../../hardware/gearFace.ts';
import { PANEL_SURFACE_Z } from '../hardwareParts.ts';
import {
  EDGES,
  fieldOutline,
  filled,
  holds,
  marginsOf,
  patch,
  runsOut,
  shade,
  steps,
  triangle,
  type Edge,
  type Patch,
} from './field.ts';

/** How far the feet stand in from the edges, and how wide they are. */
const FOOT_INSET_MM = 22,
  FOOT_MM = 14;

/** What a device stands in the world by: x right, y up from the desk, z to the front, about the middle of its outline. */
export type GearStand = {
  /** From the desk to the top edge of the back. */
  topY: number;
  backZ: number;
  /** How far the top slopes down to the front, in radians; below zero where it rises. */
  slope: number;
};

/** What the size is deeper than the body sticks out behind it, but for keys that hang over the front. */
export function standOf(gear: Pick<Gear, 'body' | 'size' | 'top'>): GearStand {
  const { depthMm, heightMm, frontHeightMm = heightMm, feetMm = 0 } = gear.body;
  return {
    topY: feetMm + heightMm,
    backZ: gear.size.depthMm / 2 - overhangMm(gear) - depthMm,
    slope: Math.atan2(heightMm - frontHeightMm, depthMm),
  };
}

type Wall = 'left' | 'right' | 'top' | 'bottom' | 'front' | 'back';
/** A convex piece of the case. */
export type Block = {
  walls: Record<Wall, Plane>;
  /** How deep below the case's own walls its own lie; one that is a cut through the case is not here. */
  depths: Partial<Record<Wall, number>>;
};
type Plane = { normal: THREE.Vector3; at: number };
/** Pieces of the rounding of an edge. */
const EDGE_STEPS = 4;

function wallsOf({ widthMm, depthMm, heightMm }: GearBody, { topY, backZ, slope }: GearStand): Record<Wall, Plane> {
  const up = new THREE.Vector3(0, Math.cos(slope), Math.sin(slope));
  return {
    left: { normal: new THREE.Vector3(-1, 0, 0), at: widthMm / 2 },
    right: { normal: new THREE.Vector3(1, 0, 0), at: widthMm / 2 },
    top: { normal: up, at: up.dot(new THREE.Vector3(0, topY, backZ)) },
    bottom: { normal: new THREE.Vector3(0, -1, 0), at: heightMm - topY },
    front: { normal: new THREE.Vector3(0, 0, 1), at: backZ + depthMm },
    back: { normal: new THREE.Vector3(0, 0, -1), at: -backZ },
  };
}

/** Where three walls meet once each has moved in by `inset`. */
function meeting(walls: readonly Plane[], inset: number): THREE.Vector3 {
  const [a, b, c] = walls.map(({ normal }) => normal) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  return new THREE.Vector3(...walls.map(({ at }) => at - inset)).applyMatrix3(
    new THREE.Matrix3(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z).invert(),
  );
}

const CORNERS = (['left', 'right'] as const).flatMap(x =>
  (['top', 'bottom'] as const).flatMap(y => (['front', 'back'] as const).map(z => [x, y, z] as const)),
);

/** What lies beyond each edge of a side, as someone looking at that sees it. */
const BEYOND: Record<CaseSide, Record<Edge, Wall>> = {
  top: { bottom: 'front', right: 'right', top: 'back', left: 'left' },
  front: { bottom: 'bottom', right: 'right', top: 'top', left: 'left' },
  back: { bottom: 'bottom', right: 'left', top: 'top', left: 'right' },
  left: { bottom: 'bottom', right: 'front', top: 'top', left: 'back' },
  right: { bottom: 'bottom', right: 'back', top: 'top', left: 'front' },
};
const OPPOSITE: Record<Wall, Wall> = {
  left: 'right',
  right: 'left',
  top: 'bottom',
  bottom: 'top',
  front: 'back',
  back: 'front',
};

const NOT_SUNK = { left: 0, right: 0, top: 0, bottom: 0, front: 0, back: 0 };

/** What is left of a block once a field is cut out of it: all that lies below its floor, and a bar beyond each of its edges. */
function cut(block: Block, whole: Record<Wall, Plane>, { side, marginsMm, depthMm }: GearRecess): Block[] {
  const level = block.depths[side];
  if (level === undefined || level >= depthMm) return [block];
  const edges = EDGES.map(edge => {
    const beyond = BEYOND[side][edge],
      { normal, at } = whole[beyond];
    return { beyond, across: OPPOSITE[beyond], normal, at: at - (marginsMm[edge] ?? 0) };
  });
  // Only a cut can end a block before the field begins.
  if (edges.some(({ across, at }) => block.depths[across] === undefined && -block.walls[across].at >= at))
    return [block];
  const { normal, at } = whole[side];
  return [
    {
      walls: { ...block.walls, [side]: { normal, at: at - depthMm } },
      depths: { ...block.depths, [side]: depthMm },
    },
    ...edges
      .filter(({ beyond, at }) => at < whole[beyond].at && block.walls[beyond].at > at)
      .map(({ across, normal, at }) => ({
        walls: { ...block.walls, [across]: { normal: normal.clone().negate(), at: -at } },
        depths: { ...block.depths, [across]: undefined },
      })),
  ];
}

const wholeBlock = (body: GearBody, stand: GearStand): Block => ({ walls: wallsOf(body, stand), depths: NOT_SUNK });

/** The case with every field cut out of it, in blocks that may reach into each other. */
export function solidBlocks(body: GearBody, stand: GearStand): Block[] {
  const whole = wholeBlock(body, stand);
  return (body.recesses ?? []).reduce(
    (blocks, recess) => blocks.flatMap(block => cut(block, whole.walls, recess)),
    [whole],
  );
}

/** The fields that are hollows in a case of one piece: all of them, or none where one runs out over an edge and cuts it. */
export const hollowsOf = ({ recesses = [] }: GearBody) => (recesses.some(runsOut) ? [] : recesses);

/** The case as it is seen from outside: in one piece around its hollows, or in blocks. */
export const shellBlocks = (body: GearBody, stand: GearStand): Block[] =>
  hollowsOf(body).length ? [wholeBlock(body, stand)] : solidBlocks(body, stand);

/** The outline of a field in the panel space of its side. */
export const fieldOf = (recess: GearRecess, body: GearBody, stand: GearStand) =>
  fieldOutline(wholeSide(recess.side, body, stand), marginsOf(recess), recess.cornerMm ?? 0);

/** Whether a side is there at a place in its panel space: a field that runs out over its edge takes a piece of it away. */
export function sideCovers(side: CaseSide, body: GearBody, stand: GearStand): (x: number, y: number) => boolean {
  const pieces = shellBlocks(body, stand)
    .filter(({ depths }) => depths[side] !== undefined)
    .map(block => sideOutline(side, block, body, stand));
  return (x, y) => pieces.some(piece => holds(piece, x, y));
}

/** A block from its side, standing on the desk, and from where to where it runs across. */
export function profileOf({ walls, depths }: Block) {
  const bottom = depths.bottom === undefined ? walls.bottom : { ...walls.bottom, at: 0 };
  return {
    points: EDGES.map((edge, index) => {
      const [one, other] = [edge, EDGES[(index + 1) % EDGES.length]!].map(
        name => ({ ...walls, bottom })[BEYOND.left[name]],
      );
      const { y, z } = meeting([walls.left, one!, other!], 0);
      return { y, z };
    }),
    minX: -walls.left.at,
    maxX: walls.right.at,
  };
}

/** The panel space of a side, with its surface at z = 0: from its top left corner x to the right, y up, z out of it. */
export function sideFrame(side: CaseSide, body: GearBody, { topY, backZ, slope }: GearStand): THREE.Matrix4 {
  const { widthMm, depthMm, heightMm, frontHeightMm = heightMm } = body,
    half = widthMm / 2,
    frontZ = backZ + depthMm,
    frontY = topY - heightMm + frontHeightMm,
    highest = Math.max(topY, frontY);
  const { turn, at }: { turn: THREE.Matrix4; at: [number, number, number] } = {
    top: { turn: new THREE.Matrix4().makeRotationX(slope - Math.PI / 2), at: [-half, topY, backZ] },
    front: { turn: new THREE.Matrix4(), at: [-half, frontY, frontZ] },
    left: { turn: new THREE.Matrix4().makeRotationY(-Math.PI / 2), at: [-half, highest, backZ] },
    right: { turn: new THREE.Matrix4().makeRotationY(Math.PI / 2), at: [half, highest, frontZ] },
    back: { turn: new THREE.Matrix4().makeRotationY(Math.PI), at: [half, topY, backZ] },
  }[side] as { turn: THREE.Matrix4; at: [number, number, number] };
  return turn.setPosition(...at);
}

/** A side of a block in its panel space, moved in by `inset`: counterclockwise from the lower left, its lower edge first. */
export function sideOutline(
  side: CaseSide,
  { walls }: Pick<Block, 'walls'>,
  body: GearBody,
  stand: GearStand,
  inset = 0,
): THREE.Vector2[] {
  const into = sideFrame(side, body, stand).invert();
  return EDGES.map((edge, index) => {
    const before = EDGES[(index + EDGES.length - 1) % EDGES.length]!;
    const { x, y } = meeting([walls[side], walls[BEYOND[side][before]], walls[BEYOND[side][edge]]], inset).applyMatrix4(
      into,
    );
    return new THREE.Vector2(x, y);
  });
}

/** The whole side, whatever is sunk into it. */
export const wholeSide = (side: CaseSide, body: GearBody, stand: GearStand) =>
  sideOutline(side, wholeBlock(body, stand), body, stand);

/** Directions on the rounding between two or three walls, each piece of it as a triangle. */
function rounding(into: Patch, normals: readonly THREE.Vector3[], at: THREE.Vector3, edge: number) {
  const [a, b, c] = normals as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
  const toward = (i: number, j: number) =>
    new THREE.Vector3()
      .addScaledVector(a, EDGE_STEPS - i - j)
      .addScaledVector(b, i)
      .addScaledVector(c, j)
      .normalize();
  const put = (...ways: THREE.Vector3[]) =>
    triangle(
      into,
      ways.map(way => at.clone().addScaledVector(way, edge)),
      ways,
    );
  for (let i = 0; i < EDGE_STEPS; i += 1)
    for (let j = 0; i + j < EDGE_STEPS; j += 1) {
      put(toward(i, j), toward(i + 1, j), toward(i, j + 1));
      if (i + j < EDGE_STEPS - 1) put(toward(i + 1, j), toward(i + 1, j + 1), toward(i, j + 1));
    }
}

/** The case without its feet: every edge rounded, and the fields sunk into it. */
export function bodyGeometry(body: GearBody, stand: GearStand): THREE.BufferGeometry {
  const { edgeMm: edge = 0 } = body,
    hollows = hollowsOf(body),
    hollowed = [...new Set(hollows.map(({ side }) => side))],
    all = patch();
  for (const { walls } of shellBlocks(body, stand)) rounded(all, walls, edge, hollowed);
  for (const side of hollowed) {
    const own = patch(),
      fields = hollows.filter(recess => recess.side === side),
      rims = fields.map(recess => fieldOf(recess, body, stand));
    filled(own, sideOutline(side, wholeBlock(body, stand), body, stand, edge), 0, rims);
    fields.forEach(({ depthMm }, index) => {
      filled(own, rims[index]!, -depthMm);
      steps(own, rims[index]!, depthMm);
    });
    const placed = geometryOf(own).applyMatrix4(sideFrame(side, body, stand));
    all.positions.push(...placed.getAttribute('position').array);
    all.normals.push(...placed.getAttribute('normal').array);
  }
  return geometryOf(all);
}

/** Adds a block with every edge rounded, leaving out the flat of the walls named. */
function rounded(all: Patch, walls: Record<Wall, Plane>, edge: number, open: readonly Wall[]) {
  const corners = CORNERS.map(names => ({
    names,
    at: meeting(
      names.map(name => walls[name]),
      edge,
    ),
  }));
  for (const name of Object.keys(walls) as Wall[]) {
    if (open.includes(name)) continue;
    const { normal } = walls[name],
      flat = [normal, normal, normal],
      [a, b, c, d] = corners
        .filter(({ names }) => (names as readonly Wall[]).includes(name))
        .map(({ at }) => at.clone().addScaledVector(normal, edge)) as [
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
        THREE.Vector3,
      ];
    // As they are listed, b and c lie across from each other.
    triangle(all, [a, b, c], flat);
    triangle(all, [b, d, c], flat);
  }
  if (edge) {
    for (const { names, at } of corners)
      rounding(
        all,
        names.map(name => walls[name].normal),
        at,
        edge,
      );
    corners.forEach((from, index) => {
      for (const to of corners.slice(index + 1)) {
        const shared = from.names.filter(name => (to.names as readonly Wall[]).includes(name));
        if (shared.length !== 2) continue;
        const [first, second] = shared.map(name => walls[name].normal) as [THREE.Vector3, THREE.Vector3];
        const way = (step: number) =>
          new THREE.Vector3()
            .addScaledVector(first, EDGE_STEPS - step)
            .addScaledVector(second, step)
            .normalize();
        for (let step = 0; step < EDGE_STEPS; step += 1) {
          const [low, high] = [way(step), way(step + 1)],
            on = (corner: THREE.Vector3, normal: THREE.Vector3) => corner.clone().addScaledVector(normal, edge);
          triangle(all, [on(from.at, low), on(to.at, low), on(to.at, high)], [low, low, high]);
          triangle(all, [on(from.at, low), on(to.at, high), on(from.at, high)], [low, high, high]);
        }
      }
    });
  }
}

export function geometryOf({ positions, normals }: Patch): THREE.BufferGeometry {
  return new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
}

/** The shade in the fields, which lies just above their floors and above what is printed there; null without a field. */
export function shadeGeometry(body: GearBody, stand: GearStand): THREE.BufferGeometry | null {
  if (!body.recesses?.length) return null;
  const pieces = body.recesses.map(recess => {
    const { positions, colors } = shade(wholeSide(recess.side, body, stand), recess);
    return new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
      .translate(0, 0, 0.12)
      .applyMatrix4(sideFrame(recess.side, body, stand));
  });
  const merged = mergeGeometries(pieces);
  pieces.forEach(piece => piece.dispose());
  return merged;
}

/** Where the four feet stand; they reach a little into the case. */
export function feetGeometry({ widthMm, depthMm, feetMm = 0 }: GearBody, { backZ }: GearStand) {
  const at = [-1, 1].flatMap(side =>
    [backZ + FOOT_INSET_MM, backZ + depthMm - FOOT_INSET_MM].map(z =>
      new THREE.Matrix4().makeTranslation(side * (widthMm / 2 - FOOT_INSET_MM), feetMm / 2, z),
    ),
  );
  return { geometry: new THREE.CylinderGeometry(FOOT_MM / 2, FOOT_MM / 2 - 1, feetMm + 0.5, 24), at };
}

/** Puts a side, built like the panel of a module, onto the case: its surface lies in the case's. */
export function putSide(object: THREE.Object3D, side: CaseSide, body: GearBody, stand: GearStand) {
  const frame = sideFrame(side, body, stand);
  object.position.setFromMatrixPosition(frame);
  object.quaternion.setFromRotationMatrix(frame);
  object.translateZ(-PANEL_SURFACE_Z);
}
