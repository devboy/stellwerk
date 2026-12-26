import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { standingHeight, type WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { mesh, millimetreUVs, shapedPiece, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';

const TUBE = 50;
const LEG_INSET = 62;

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
  const legsOf = (next: WorkspaceLayout) => {
    const { desk } = next,
      x = [desk.minX + LEG_INSET, desk.maxX - LEG_INSET],
      z = [desk.minZ + LEG_INSET, desk.maxZ - LEG_INSET];
    return { x, z, feet: x.flatMap(legX => z.map(legZ => standingHeight(next, legX, legZ))) };
  };

  const piece = shapedPiece('studio-desk', layout, {
    form: next => [next.desk.topY - next.floorY, ...legsOf(next).feet.map(foot => next.desk.topY - foot)],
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

      const underside = desk.topY - desk.thickness;
      const tube = (size: readonly [number, number, number], position: readonly [number, number, number]) => {
        object.add(mesh(new RoundedBoxGeometry(...size, 2, 4), steel, { name: 'desk-frame', position }));
      };
      const { x: legsX, z: legsZ, feet } = legsOf(next);
      legsX.forEach((x, column) => {
        legsZ.forEach((z, row) => {
          const foot = feet[column * legsZ.length + row]!;
          tube([TUBE, underside - foot, TUBE], [x, (underside + foot) / 2, z]);
        });
        tube([TUBE, TUBE, legsZ[1]! - legsZ[0]! - TUBE], [x, underside - TUBE / 2, centerZ]);
      });
      for (const z of legsZ) tube([legsX[1]! - legsX[0]! - TUBE, TUBE, TUBE], [centerX, underside - TUBE / 2, z]);
      tube([legsX[1]! - legsX[0]! - TUBE, TUBE * 0.8, TUBE * 0.6], [centerX, next.floorY + 170, legsZ[0]!]);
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
