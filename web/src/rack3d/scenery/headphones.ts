import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { baked, disposeMeshes, mesh, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { studioShape } from '../view/deskStudio.ts';

/** A closed studio pair, by its true size: the middle of each cup from the middle, and below the top of the band. */
const CUP = { apart: 78, below: 160, radius: 50, depth: 40 };
/** A cup is a little taller than wide. */
const OVAL = 1.12;

type Finishes = ReturnType<typeof createFinishes>;
const createFinishes = () => ({
  metal: standard({ color: 0x5d6063, roughness: 0.38, metalness: 0.85 }),
  black: standard({ color: 0x121314, roughness: 0.5, metalness: 0.15 }),
  velour: standard({ color: 0x1c1b1c, roughness: 1 }),
});

const tube = (points: readonly (readonly [number, number, number])[], radius: number, segments = 48) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map(point => new THREE.Vector3(...point))),
    segments,
    radius,
    8,
  );

/** One cup about its own middle, its pad toward -X: a grey housing with a black cap, and the velour ring. */
function cup({ metal, black, velour }: Finishes): THREE.Group {
  const object = new THREE.Group();
  const { radius, depth } = CUP;
  const turned = (profile: readonly (readonly [number, number])[]) =>
    new THREE.LatheGeometry(
      profile.map(([x, y]) => new THREE.Vector2(x, y)),
      48,
    )
      .rotateZ(-Math.PI / 2)
      .scale(1, OVAL, 1);
  object.add(
    mesh(
      turned([
        [radius - 8, -depth / 2 + 8],
        [radius - 1, -depth / 2 + 14],
        [radius - 3, depth / 2 - 8],
        [radius - 9, depth / 2 - 2],
      ]),
      metal,
    ),
    mesh(
      turned([
        [radius - 9, depth / 2 - 2],
        [radius - 16, depth / 2 + 1],
        [0.1, depth / 2 + 2],
      ]),
      black,
    ),
    mesh(
      new THREE.TorusGeometry(radius - 16, 13, 14, 40)
        .scale(1, 1, 0.8)
        .rotateY(Math.PI / 2)
        .scale(1, OVAL, 1),
      velour,
      { position: [-depth / 2 + 3, 0, 0] },
    ),
  );
  return object;
}

/**
 * The band with its padding, the two forks and cups. The top of the band is the origin and the cups are left and right
 * below it, turned on their forks so that they rest on their pads once laid down.
 */
function pair(finishes: Finishes): THREE.Group {
  const object = new THREE.Group();
  const { apart, below, radius } = CUP;
  const arch = (lift: number) =>
    [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(step => {
      const angle = (step / 4) * 1.32;
      return [Math.sin(angle) * (apart + 10), (Math.cos(angle) - 1) * 118 + lift, 0] as const;
    });
  object.add(mesh(tube(arch(0), 3.4), finishes.metal), mesh(tube(arch(-3).slice(2, -2), 11), finishes.velour));
  for (const side of [-1, 1]) {
    const end = arch(0)[side < 0 ? 0 : 8]!;
    const x = side * apart;
    object.add(
      mesh(tube([end, [side * (apart + 16), -below + radius + 14, 0]], 4, 4), finishes.metal),
      mesh(
        tube(
          [
            [side * (apart + 16), -below + radius + 14, 0],
            [side * (apart + 26), -below + 26, 0],
            [side * (apart + 22), -below, 0],
          ],
          3.6,
          16,
        ),
        finishes.black,
      ),
    );
    const one = cup(finishes);
    one.position.set(x, -below, 0);
    one.rotation.y = -Math.PI / 2;
    object.add(one);
  }
  return object;
}

/** A coiled cable along a way. */
function coil(way: readonly (readonly [number, number, number])[], material: THREE.Material): THREE.Mesh {
  const along = new THREE.CatmullRomCurve3(way.map(point => new THREE.Vector3(...point)));
  const turns = Math.round(along.getLength() / 8),
    frames = along.computeFrenetFrames(turns * 10, false);
  const points = frames.normals.map((normal, index) => {
    const part = index / (turns * 10),
      angle = part * turns * Math.PI * 2;
    return along
      .getPointAt(part)
      .addScaledVector(normal, Math.cos(angle) * 7)
      .addScaledVector(frames.binormals[index]!, Math.sin(angle) * 7);
  });
  return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), turns * 10, 2.2, 5), material);
}

/** Laid down on the desk, band toward the back, its cable curled up beside it. */
function lying(finishes: Finishes): THREE.Group {
  const object = new THREE.Group();
  const held = pair(finishes);
  held.rotation.x = -Math.PI / 2;
  held.position.set(0, CUP.depth / 2 + 8, -CUP.below / 2);
  object.add(
    held,
    coil(
      [
        [-CUP.apart + 30, 12, CUP.below / 2],
        [0, 9, CUP.below / 2 + 25],
        [34, 9, 30],
        [-4, 9, -5],
        [-30, 9, 30],
      ],
      finishes.velour,
    ),
  );
  return object;
}

/** The headphones, lying at a corner of the desk. */
export function buildHeadphones(layout: WorkspaceLayout): SceneryPiece {
  const object = new THREE.Group();
  object.name = 'studio-headphones';
  const spot = new THREE.Group(),
    turned = lying(createFinishes());
  spot.name = studioShape('headphones');
  turned.rotation.y = -0.35;
  spot.add(turned);
  object.add(baked(spot));
  const arrange = ({ headphones: at }: WorkspaceLayout) => {
    spot.visible = !!at;
    if (at) spot.position.set(at.x, at.y, at.z);
  };
  arrange(layout);
  return { object, arrange, dispose: () => disposeMeshes(object) };
}
