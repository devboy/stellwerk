import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { deskFrame, legSpots } from '../../model/desk/deskFrame.ts';
import { standingHeight, type WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { mesh, millimetreUVs, shapedPiece, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';

/** Solid oak top on a welded dark steel frame. */
export function buildDesk(layout: WorkspaceLayout, assets: StudioAssets): SceneryPiece {
  const widthOf = ({ desk }: WorkspaceLayout) => desk.maxX - desk.minX;
  const depthOf = ({ desk }: WorkspaceLayout) => desk.maxZ - desk.minZ;
  const oakTexture = (width: number) => ({
    width: Math.max(2300, width * 1.1),
    rotation: Math.PI / 2,
    offset: [0.52, 0.08] as const,
  });
  // One image spans the whole top with its grain along the length, so no repeat is visible.
  const figure = assets.texture('oak-desk', 'color', oakTexture(widthOf(layout)));
  const detail = { width: 760, rotation: Math.PI / 2 };
  const oak = standard({
    map: figure,
    color: 0xe9e4dc,
    normalMap: assets.texture('oak-desk', 'normal', detail),
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: assets.texture('oak-desk', 'roughness', detail),
    roughness: 0.78,
  });
  const steel = standard({ color: 0x17191a, metalness: 0.55, roughness: 0.48 });
  const feetOf = (next: WorkspaceLayout) => legSpots(next.desk).map(({ x, z }) => standingHeight(next, x, z));

  const piece = shapedPiece('studio-desk', layout, {
    form: next => [next.desk.topY - next.floorY, ...feetOf(next).map(foot => next.desk.topY - foot)],
    span: next => [widthOf(next), depthOf(next)],
    anchor: ({ desk }) => [(desk.minX + desk.maxX) / 2, desk.topY, (desk.minZ + desk.maxZ) / 2],
    build(next) {
      const { desk } = next,
        object = new THREE.Group();
      const width = widthOf(next),
        depth = depthOf(next);
      const centerX = (desk.minX + desk.maxX) / 2,
        centerZ = (desk.minZ + desk.maxZ) / 2;
      object.add(
        mesh(millimetreUVs(new RoundedBoxGeometry(width, desk.thickness, depth, 4, 7)), oak, {
          name: 'desk-top',
          position: [centerX, desk.topY - desk.thickness / 2, centerZ],
        }),
      );

      for (const { size, middle } of deskFrame(desk, desk.topY - desk.thickness, next.floorY, feetOf(next)))
        object.add(mesh(new RoundedBoxGeometry(...size, 2, 4), steel, { name: 'desk-frame', position: middle }));
      return object;
    },
  });
  const arrange = (next: WorkspaceLayout) => {
    piece.arrange(next);
    figure.repeat.setScalar(1 / oakTexture(widthOf(next)).width);
  };
  arrange(layout);
  return { ...piece, arrange };
}
