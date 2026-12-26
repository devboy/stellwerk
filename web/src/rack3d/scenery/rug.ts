import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { mesh, millimetreUVs, shapedPiece, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';

const PILE_TILE = 170;
const BORDER_INSET = 14;

/** The antique carpet: a photographed pattern over a raised, matte wool pile. */
export function buildRug(layout: WorkspaceLayout, assets: StudioAssets): SceneryPiece {
  const size = ({ rug }: WorkspaceLayout) => ({ width: rug.maxX - rug.minX, depth: rug.maxZ - rug.minZ });
  const { width, depth } = size(layout),
    pile = { width: PILE_TILE };
  const wool = standard({
    map: assets.texture('rug', 'color', { width, height: depth, offset: [0.5, 0.5] }),
    normalMap: assets.texture('rug', 'normal', pile),
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: assets.texture('rug', 'roughness', pile),
    roughness: 1,
  });
  // The museum photograph is exposed for a page, not for a lit room.
  wool.color.setRGB(3, 3, 3.1);

  return shapedPiece('studio-rug', layout, {
    form: next => [size(next).width, size(next).depth],
    anchor: ({ rug, floorY }) => [(rug.minX + rug.maxX) / 2, floorY, rug.minZ],
    build(next) {
      const { rug, floorY } = next,
        { width, depth } = size(next);
      const geometry = millimetreUVs(new RoundedBoxGeometry(width, rug.thickness, depth, 3, rug.thickness * 0.42));
      const uv = geometry.getAttribute('uv');
      const position = geometry.getAttribute('position');
      for (let index = 0; index < uv.count; index += 1) {
        // The rolled edge continues the border just inside it, so the photograph never wraps to its far side.
        uv.setXY(
          index,
          THREE.MathUtils.clamp(position.getX(index), -width / 2 + BORDER_INSET, width / 2 - BORDER_INSET),
          -THREE.MathUtils.clamp(position.getZ(index), -depth / 2 + BORDER_INSET, depth / 2 - BORDER_INSET),
        );
      }
      return new THREE.Group().add(
        mesh(geometry, wool, {
          name: 'studio-rug',
          position: [(rug.minX + rug.maxX) / 2, floorY + rug.thickness / 2, (rug.minZ + rug.maxZ) / 2],
        }),
      );
    },
  });
}
