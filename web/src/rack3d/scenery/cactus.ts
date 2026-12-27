import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { baked, disposeMeshes, mesh, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { studioShape } from '../view/deskStudio.ts';

const POT = { top: 38, bottom: 29, height: 58 };
const RIBS = 11;
/** How deep the grooves between the ribs are, as a part of the radius. */
const GROOVE = 0.13;

/** A ribbed column with a round head, standing on y = 0. */
function column(radius: number, height: number): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [new THREE.Vector2(radius * 0.86, 0)];
  for (let step = 0; step <= 8; step += 1) {
    const angle = (step / 8) * (Math.PI / 2);
    profile.push(
      new THREE.Vector2(Math.max(0.1, radius * Math.cos(angle)), height - radius + radius * Math.sin(angle)),
    );
  }
  const geometry = new THREE.LatheGeometry(profile, RIBS * 6);
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index),
      z = position.getZ(index),
      swell = 1 - GROOVE + GROOVE * Math.abs(Math.cos((Math.atan2(x, z) * RIBS) / 2));
    position.setXYZ(index, x * swell, position.getY(index), z * swell);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A column with its spines, which sit along the ridges of the ribs. */
function stem(radius: number, height: number, green: THREE.Material, pale: THREE.Material): THREE.Group {
  const object = new THREE.Group();
  object.add(mesh(column(radius, height), green));
  const spine = new THREE.ConeGeometry(0.7, 5, 4).translate(0, 2.5, 0).rotateX(Math.PI / 2);
  for (let rib = 0; rib < RIBS; rib += 1) {
    const turn = (rib / RIBS) * Math.PI * 2;
    for (let y = 9 + (rib % 2) * 5; y < height - radius * 0.5; y += 11) {
      const out = y > height - radius ? Math.sqrt(radius ** 2 - (y - height + radius) ** 2) : radius;
      const tip = mesh(spine.clone(), pale, {
        position: [Math.sin(turn) * (out - 0.5), y, Math.cos(turn) * (out - 0.5)],
        castShadow: false,
      });
      tip.rotation.y = turn;
      object.add(tip);
    }
  }
  spine.dispose();
  return object;
}

/** A few petals in a ring. */
function flower(material: THREE.Material): THREE.Group {
  const object = new THREE.Group();
  for (let petal = 0; petal < 7; petal += 1) {
    const turn = (petal / 7) * Math.PI * 2;
    const leaf = mesh(new THREE.SphereGeometry(4.6, 10, 8).scale(0.6, 0.3, 1.5), material, {
      position: [Math.sin(turn) * 5, 1.5, Math.cos(turn) * 5],
    });
    leaf.rotation.set(-0.5, turn, 0, 'YXZ');
    object.add(leaf);
  }
  return object;
}

/** A small cactus in a clay pot on the desk. */
export function buildCactus(layout: WorkspaceLayout): SceneryPiece {
  const object = new THREE.Group();
  object.name = 'studio-cactus';
  const clay = standard({ color: 0xa8583a, roughness: 0.85, side: THREE.DoubleSide });
  const grit = standard({ color: 0x3a2a1e, roughness: 1 });
  const green = standard({ color: 0x4d7a45, roughness: 0.62 });
  const pale = standard({ color: 0xe8dfc0, roughness: 0.7 });
  const pink = standard({ color: 0xe4597c, roughness: 0.6 });

  const plant = new THREE.Group();
  const { top, bottom, height } = POT;
  const wall = [
    [0.1, 0],
    [bottom, 0],
    [top - 3, height - 12],
    [top, height - 12],
    [top, height],
    [top - 4, height],
    [top - 5, height - 8],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const soil = height - 7;
  const body = stem(21, 92, green, pale);
  body.position.y = soil - 4;
  const elbow = mesh(new THREE.CapsuleGeometry(8, 16, 4, 16).rotateZ(Math.PI / 2), green, {
    position: [24, soil + 38, 0],
  });
  const arm = stem(10, 38, green, pale);
  arm.position.set(32, soil + 33, 0);
  const bloom = flower(pink);
  bloom.position.set(0, soil + 87, 0);
  plant.add(
    mesh(new THREE.LatheGeometry(wall, 40), clay, { name: 'cactus-pot' }),
    mesh(new THREE.CircleGeometry(top - 5, 32).rotateX(-Math.PI / 2), grit, {
      position: [0, soil, 0],
      castShadow: false,
    }),
    body,
    elbow,
    arm,
    bloom,
  );
  // Turned so that the arm shows from where one sits.
  plant.rotation.y = 0.25;
  const spot = new THREE.Group();
  spot.name = studioShape('cactus');
  spot.add(plant);
  object.add(baked(spot));
  const arrange = ({ deskCactus: at }: WorkspaceLayout) => {
    spot.visible = !!at;
    if (at) spot.position.set(at.x, at.y, at.z);
  };
  arrange(layout);
  return { object, arrange, dispose: () => disposeMeshes(object) };
}
