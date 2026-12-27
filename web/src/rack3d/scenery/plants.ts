import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DRAW_ORDER } from '../drawOrder.ts';
import { standingHeight, type WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { studioShape } from '../view/deskStudio.ts';
import { baked, disposeMeshes, mesh, type SceneryPiece } from './sceneryParts.ts';
import { shared, standard } from '../surfaceMaterial.ts';
import { litAtTheWalls } from './wallLamps.ts';
import { fades } from './roomFade.ts';

const METRES = 1000;
const LEAF_TINT = { moneyTree: 0xffffff, calathea: 0xc6d3b2 };
const FLOOR_POT = { radius: 165, height: 285, soil: 255, stand: 120 };
const DESK_POT = { radius: 68, height: 104, soil: 92 };

function leafMaterial(source: THREE.MeshStandardMaterial, tint: number): THREE.MeshStandardMaterial {
  const leaf = standard(
    {
      map: source.map,
      normalMap: source.normalMap,
      roughnessMap: source.roughnessMap,
      roughness: 0.74,
      metalness: 0,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      color: tint,
    },
    { through: 1 },
  );
  leaf.normalScale.copy(source.normalScale);
  return leaf;
}

type Owned = { materials: THREE.Material[] };

function plantFrom(model: THREE.Group, owned: Owned, tint: number) {
  const plant = model.clone(true);
  const replacements = new Map<THREE.Material, THREE.Material>();
  plant.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = child.receiveShadow = true;
    child.renderOrder = DRAW_ORDER.scenery;
    const source = child.material as THREE.MeshStandardMaterial;
    if (source.alphaTest <= 0 && !source.transparent) {
      // Bark is no metal; a map saying so would only be one more shader.
      Object.assign(source, { metalness: 0, metalnessMap: null });
      shared(source);
      return;
    }
    let leaf = replacements.get(source);
    if (!leaf) {
      leaf = leafMaterial(source, tint);
      replacements.set(source, leaf);
      owned.materials.push(leaf);
    }
    child.material = leaf;
  });
  litAtTheWalls(plant);
  // Its shaders are built first, so that no frame has to wait for them.
  plant.visible = false;
  plant.userData.awaitsShaders = true;
  return plant;
}

function pot(
  radius: number,
  height: number,
  soilHeight: number,
  wall: number,
  ceramic: THREE.Material,
  soil: THREE.Material,
) {
  const group = new THREE.Group();
  const outer = [
    [0.01, 0],
    [radius * 0.9, 0],
    [radius * 0.94, height * 0.03],
    [radius, height * 0.4],
    [radius, height - 3],
    [radius - 2, height],
    [radius - wall, height],
    [radius - wall - 1, height - 4],
    [radius - wall - 1, soilHeight - 6],
  ] as const;
  group.add(
    mesh(
      new THREE.LatheGeometry(
        outer.map(([x, y]) => new THREE.Vector2(x, y)),
        56,
      ),
      ceramic,
      { name: 'planter' },
    ),
  );
  const surface = new THREE.CircleGeometry(radius - wall, 40, 0, Math.PI * 2).rotateX(-Math.PI / 2);
  const position = surface.getAttribute('position');
  for (let index = 1; index < position.count; index += 1)
    position.setY(index, Math.sin(index * 2.7) * radius * 0.012 - radius * 0.02);
  surface.computeVertexNormals();
  group.add(mesh(surface, soil, { name: 'planter-soil', position: [0, soilHeight, 0], castShadow: false }));
  return group;
}

export function buildPlants(layout: WorkspaceLayout, assets: StudioAssets): SceneryPiece {
  const object = new THREE.Group();
  object.name = 'studio-plants';
  const owned: Owned = { materials: [] };
  const ceramic = standard({ color: 0xcfc8ba, roughness: 0.72, side: THREE.DoubleSide });
  const glaze = standard({ color: 0x2f4a4a, roughness: 0.2, side: THREE.DoubleSide });
  const soil = standard({ color: 0x2a1e15, roughness: 1 });
  const oak = standard({ map: assets.texture('oak-desk', 'color', { width: 1 }), color: 0xe2cbb0, roughness: 0.6 });

  // Each plant stands on its own spot; its pot and leaves are placed from there.
  const floorSpot = new THREE.Group(),
    deskSpot = new THREE.Group();
  deskSpot.name = studioShape('plant');
  object.add(floorSpot, deskSpot);
  fades(floorSpot, { sight: true });
  const floorBase = new THREE.Group();
  floorBase.rotation.y = 0.5;
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    floorBase.add(
      mesh(new THREE.CylinderGeometry(13, 9, FLOOR_POT.stand + 70, 14), oak, {
        name: 'plant-stand',
        position: [x * (FLOOR_POT.radius * 0.76 + 6), (FLOOR_POT.stand + 70) / 2, z * (FLOOR_POT.radius * 0.76 + 6)],
      }),
    );
  }
  for (const turn of [Math.PI / 4, -Math.PI / 4]) {
    const bar = mesh(new RoundedBoxGeometry(FLOOR_POT.radius * 2.1, 26, 22, 2, 3), oak, {
      name: 'plant-stand',
      position: [0, FLOOR_POT.stand - 13, 0],
    });
    bar.rotation.y = turn;
    floorBase.add(bar);
  }
  const floorPot = pot(FLOOR_POT.radius, FLOOR_POT.height, FLOOR_POT.soil, 9, ceramic, soil);
  floorPot.position.y = FLOOR_POT.stand;
  floorBase.add(floorPot);
  const deskBase = pot(DESK_POT.radius, DESK_POT.height, DESK_POT.soil, 6, glaze, soil);
  floorSpot.add(baked(floorBase));
  deskSpot.add(baked(deskBase));
  const planters = [floorBase, deskBase];

  assets.model('plant-floor', model => {
    const plant = plantFrom(model, owned, LEAF_TINT.moneyTree);
    const soilY = FLOOR_POT.stand + FLOOR_POT.soil;
    const scale = Math.min(METRES, ((layout.floorPlant.height - soilY) / 1.302) * 1.04);
    plant.scale.setScalar(scale);
    plant.position.y = soilY - scale * 0.045;
    floorSpot.add(plant);
  });
  assets.model('plant-desk', model => {
    const sprigs = [
      [0.56, 0, 0.1, 0, 0],
      [0.5, 2.2, 0.2, 12, 8],
      [0.52, 4.3, 0.17, -12, 6],
    ] as const;
    for (const [scale, turn, lean, x, z] of sprigs) {
      const plant = plantFrom(model, owned, LEAF_TINT.calathea);
      plant.scale.setScalar(METRES * scale);
      plant.rotation.set(lean * Math.cos(turn), turn, -lean * Math.sin(turn), 'YXZ');
      plant.position.set(x, DESK_POT.soil - 8, z);
      deskSpot.add(plant);
    }
  });
  const arrange = (next: WorkspaceLayout) => {
    const { floorPlant, deskPlant } = next;
    floorSpot.position.set(floorPlant.x, standingHeight(next, floorPlant.x, floorPlant.z), floorPlant.z);
    deskSpot.visible = !!deskPlant;
    if (deskPlant) deskSpot.position.set(deskPlant.x, deskPlant.y, deskPlant.z);
  };
  arrange(layout);
  return {
    object,
    arrange,
    dispose() {
      // Leaf and trunk geometry belongs to the loaded models; only the planters are ours to free.
      owned.materials.forEach(material => material.dispose());
      planters.forEach(disposeMeshes);
    },
  };
}
