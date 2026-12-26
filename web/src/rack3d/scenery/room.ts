import * as THREE from 'three';
import { KEEP_SEPARATE } from '../staticMerge.ts';
import { BACK_PIERS, type WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets, TextureSet } from './studioAssets.ts';
import { mesh, millimetreUVs, shapedPiece, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { SIDE_WALL } from './sideWall.ts';

type Box = { width: number; height: number; depth: number };

const TRIM = 14;

type Finishes = Record<
  'floor' | 'wall' | 'ceiling' | 'brick' | 'fabric' | 'hung' | 'timber',
  THREE.MeshStandardMaterial
>;

function createFinishes(assets: StudioAssets): Finishes {
  const mapped = (
    set: TextureSet,
    size: number,
    channels: { color?: boolean; rotation?: number },
    parameters: THREE.MeshStandardMaterialParameters,
  ) => {
    const placement = { width: size, rotation: channels.rotation };
    return standard({
      map: channels.color === false ? null : assets.texture(set, 'color', placement),
      normalMap: assets.texture(set, 'normal', placement),
      roughnessMap: assets.texture(set, 'roughness', placement),
      roughness: 1,
      ...parameters,
    });
  };
  const fabric = () =>
    mapped('acoustic-fabric', 420, { color: false }, { color: 0x3a3c3f, normalScale: new THREE.Vector2(0.8, 0.8) });
  return {
    floor: mapped(
      'wood-floor',
      1900,
      { rotation: Math.PI / 2 },
      { color: 0xfff6ea, roughness: 0.82, normalScale: new THREE.Vector2(0.7, 0.7) },
    ),
    wall: mapped(
      'wall-plaster',
      1700,
      {},
      { color: 0x494b4e, roughness: 0.95, normalScale: new THREE.Vector2(0.5, 0.5) },
    ),
    ceiling: mapped('wall-plaster', 1700, {}, { color: 0x26282c, normalScale: new THREE.Vector2(0.4, 0.4) }),
    brick: mapped('brick', 1180, {}, { color: 0xf3e6d4, normalScale: new THREE.Vector2(2.1, 2.1) }),
    fabric: fabric(),
    // Fades as the camera rises past it, so it has a material of its own.
    hung: Object.assign(fabric(), { transparent: true }),
    timber: standard({ map: assets.texture('oak-desk', 'color', { width: 900 }), color: 0xd6c3a8, roughness: 0.55 }),
  };
}

/** A one-sided wall or ceiling: seen from inside, invisible from behind so it never hides the rack. */
function surface(width: number, height: number, material: THREE.Material, name: string) {
  return mesh(millimetreUVs(new THREE.PlaneGeometry(width, height)), material, { name, castShadow: false });
}

/** The diffuser over a desk no wider than `desk`; over a wider one it grows with it. */
const CLOUD = { width: 1180, desk: 2250 };
const cloudWidth = ({ desk }: WorkspaceLayout) => CLOUD.width + Math.max(0, desk.maxX - desk.minX - CLOUD.desk);

/** So far below what hangs over the desk the camera begins to see through it. */
const FADE_MM = 250;

/**
 * Lets what hangs over the desk go as the camera rises to its underside, so that it never stands between the camera and
 * the desk. Its shadow and its light stay.
 */
function fadeFromAbove(hung: THREE.Mesh, underside: number) {
  const material = hung.material as THREE.MeshStandardMaterial;
  hung.userData[KEEP_SEPARATE] = true;
  hung.onBeforeRender = (_renderer, _scene, camera) => {
    material.opacity = THREE.MathUtils.clamp((underside - camera.position.y) / FADE_MM, 0, 1);
    material.depthWrite = material.opacity === 1;
  };
}

/** A box fixed to a wall, without its hidden rear face. Local +Z points into the room. */
function wallBox(
  { width, height, depth }: Box,
  material: THREE.Material,
  name: string,
  position: readonly [number, number, number],
) {
  const geometry = new THREE.BoxGeometry(width, height, depth).translate(0, 0, depth / 2);
  geometry.setIndex([...geometry.getIndex()!.array].slice(0, 30));
  geometry.clearGroups();
  return mesh(millimetreUVs(geometry), material, { name, position });
}

/** Charcoal live room after the reference: brick piers, fabric absorbers, fine timber lines and a light oak floor. */
export function buildRoom(layout: WorkspaceLayout, assets: StudioAssets): SceneryPiece {
  const finishes = createFinishes(assets);
  return shapedPiece('studio-room', layout, {
    form: next => [...roomForm(next), cloudWidth(next), next.desk.minX + next.desk.maxX],
    anchor: roomAnchor,
    build: next => roomMeshes(next, finishes),
  });
}

/** What the room and everything fixed to it depends on, and the place it all moves with. */
export const roomForm = ({ room, floorY }: WorkspaceLayout) => [
  room.minX,
  room.maxX,
  room.maxZ - room.minZ,
  room.ceilingY - floorY,
];
export const roomAnchor = ({ room, floorY }: WorkspaceLayout) => [0, floorY, room.minZ] as const;

function roomMeshes(layout: WorkspaceLayout, finishes: Finishes): THREE.Group {
  const { room, floorY } = layout;
  const object = new THREE.Group();
  const width = room.maxX - room.minX,
    depth = room.maxZ - room.minZ,
    height = room.ceilingY - floorY;
  const centerX = (room.minX + room.maxX) / 2,
    centerZ = (room.minZ + room.maxZ) / 2;

  const floor = surface(width, depth, finishes.floor, 'studio-floor');
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(centerX, floorY, centerZ);
  const ceiling = surface(width, depth, finishes.ceiling, 'studio-ceiling');
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(centerX, room.ceilingY, centerZ);
  object.add(floor, ceiling);

  /** A wall group whose local origin is the wall's floor centre and whose +Z faces the room. */
  const wall = (length: number, x: number, z: number, turn: number, name: string, faceAt = 0) => {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(x, floorY, z);
    group.rotation.y = turn;
    const face = surface(length, height, finishes.wall, `${name}-face`);
    face.position.set(faceAt, height / 2, 0);
    group.add(face, wallBox({ width: length, height: 70, depth: 14 }, finishes.fabric, 'skirting', [faceAt, 35, 0]));
    object.add(group);
    return group;
  };
  // Its piers and panels are about the middle of the world, however far it reaches to either side.
  const back = wall(width, 0, room.minZ, 0, 'back-wall', centerX);
  const left = wall(depth, room.minX, centerZ, Math.PI / 2, 'left-wall');
  const right = wall(depth, room.maxX, centerZ, -Math.PI / 2, 'right-wall');
  wall(width, centerX, room.maxZ, Math.PI, 'front-wall');

  const line = (group: THREE.Group, x: number) =>
    group.add(wallBox({ width: TRIM, height, depth: 9 }, finishes.timber, 'trim-line', [x, height / 2, 0]));
  const absorber = (group: THREE.Group, x: number, w: number, h: number, y: number, pieces?: number) => {
    const count = pieces ?? Math.max(1, Math.round(w / 620)),
      each = w / count;
    for (let index = 0; index < count; index += 1) {
      group.add(
        wallBox({ width: each - 12, height: h, depth: 64 }, finishes.fabric, 'acoustic-panel', [
          x - w / 2 + each * (index + 0.5),
          y,
          0,
        ]),
      );
    }
  };

  const pier = (group: THREE.Group, x: number) =>
    group.add(
      wallBox({ width: BACK_PIERS.width, height, depth: BACK_PIERS.depth }, finishes.brick, 'brick-pier', [
        x,
        height / 2,
        0,
      ]),
    );
  // The back wall is symmetrical about the rack: absorbers, a timber line, a brick pier, a timber line.
  // One panel from pier to pier: the pictures on it have no edge or seam behind them.
  absorber(back, 0, BACK_PIERS.offset * 2 - BACK_PIERS.width + 12, 1500, 1330, 1);
  for (const side of [-1, 1]) {
    pier(back, side * BACK_PIERS.offset);
    line(back, side * (BACK_PIERS.offset + 420));
  }
  for (const [group, sign] of [
    [left, 1],
    [right, -1],
  ] as const) {
    // Positive wall-local x runs toward the back on the left wall and toward the front on the right wall.
    const along = (z: number) => sign * (centerZ - z);
    for (const z of SIDE_WALL.piers) pier(group, along(room.minZ + z));
    // One panel each, from pier to pier: what hangs on it has no seam behind.
    for (const { from, to } of SIDE_WALL.panels)
      absorber(group, along(room.minZ + (from + to) / 2), to - from + 12, 1500, 1330, 1);
    for (const z of [980, 1680, 3120, 3820, 5180, 5880]) line(group, along(room.minZ + z));
  }
  const { minX, maxX } = layout.desk;
  const cloud = wallBox({ width: cloudWidth(layout), height: 2700, depth: 60 }, finishes.hung, 'ceiling-cloud', [
    maxX - minX > CLOUD.desk ? (minX + maxX) / 2 : 0,
    room.ceilingY,
    room.minZ + 2700,
  ]);
  cloud.rotation.x = Math.PI / 2;
  fadeFromAbove(cloud, room.ceilingY - 60);
  object.add(cloud);
  return object;
}

/** The faces of the brick piers behind the desk, for lights that graze them. */
export function pierWashPoints(layout: WorkspaceLayout): { base: THREE.Vector3; inward: THREE.Vector3 }[] {
  const { room, floorY } = layout;
  return [-1, 1].flatMap(side => [
    {
      base: new THREE.Vector3(side * BACK_PIERS.offset, floorY, room.minZ + BACK_PIERS.depth),
      inward: new THREE.Vector3(0, 0, 1),
    },
    ...SIDE_WALL.piers.slice(0, 1).map(z => ({
      base: new THREE.Vector3((side < 0 ? room.minX : room.maxX) - side * BACK_PIERS.depth, floorY, room.minZ + z),
      inward: new THREE.Vector3(-side, 0, 0),
    })),
  ]);
}
