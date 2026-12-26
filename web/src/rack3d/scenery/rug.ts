import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RUG, type WorkspaceLayout } from '../workspaceLayout.ts';
import type { StudioAssets } from './studioAssets.ts';
import { mesh, millimetreUVs, shapedPiece, type SceneryPiece } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';

const PILE_TILE = 170;
const BORDER_INSET = 14;
/** Narrow enough for the pattern to turn where it is mirrored without a visible kink. */
const STRIP_MM = 20;

/**
 * Where on the photograph, in millimetres from its middle, a point of a rug lies that is `beyond` wider than that: both
 * ends keep the border and their scale, and between them the middle of the pattern is mirrored to and fro.
 */
export function patternAt(x: number, beyond: number): number {
  const half = beyond / 2;
  return Math.abs(x) >= half ? x - Math.sign(x) * half : Math.abs(x) - half;
}

/** A flat rug with corners every so often, and one at each place where the pattern turns. */
function widened(width: number, thickness: number, depth: number, beyond: number): THREE.BufferGeometry {
  const strips = Math.ceil(width / STRIP_MM),
    geometry = new THREE.BoxGeometry(width, thickness, depth, strips),
    position = geometry.getAttribute('position');
  for (const turn of [-beyond / 2, 0, beyond / 2]) {
    const nearest = Math.round((turn / width + 0.5) * strips) * (width / strips) - width / 2;
    for (let index = 0; index < position.count; index += 1)
      if (Math.abs(position.getX(index) - nearest) < 0.01) position.setX(index, turn);
  }
  return geometry;
}

/** The antique carpet: a photographed pattern over a raised, matte wool pile. */
export function buildRug(layout: WorkspaceLayout, assets: StudioAssets): SceneryPiece {
  const size = ({ rug }: WorkspaceLayout) => ({ width: rug.maxX - rug.minX, depth: rug.maxZ - rug.minZ });
  const { depth } = size(layout),
    pile = { width: PILE_TILE };
  const wool = standard({
    map: assets.texture('rug', 'color', { width: RUG.width, height: depth, offset: [0.5, 0.5] }),
    normalMap: assets.texture('rug', 'normal', pile),
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: assets.texture('rug', 'roughness', pile),
    roughness: 1,
  });
  wool.normalMap!.channel = wool.roughnessMap!.channel = 1;
  // The museum photograph is exposed for a page, not for a lit room.
  wool.color.setRGB(3, 3, 3.1);

  return shapedPiece('studio-rug', layout, {
    form: next => [size(next).width, size(next).depth],
    anchor: ({ rug, floorY }) => [(rug.minX + rug.maxX) / 2, floorY, rug.minZ],
    build(next) {
      const { rug, floorY } = next,
        { width, depth } = size(next);
      const beyond = width - RUG.width;
      // A wider rug needs corners between its ends, for the pattern to be laid out anew there.
      const geometry = millimetreUVs(
        beyond > 0
          ? widened(width, rug.thickness, depth, beyond)
          : new RoundedBoxGeometry(width, rug.thickness, depth, 3, rug.thickness * 0.42),
      );
      const uv = geometry.getAttribute('uv');
      const position = geometry.getAttribute('position');
      for (let index = 0; index < uv.count; index += 1) {
        // The rolled edge continues the border just inside it, so the photograph never wraps to its far side.
        uv.setXY(
          index,
          THREE.MathUtils.clamp(
            patternAt(position.getX(index), beyond),
            -RUG.width / 2 + BORDER_INSET,
            RUG.width / 2 - BORDER_INSET,
          ),
          -THREE.MathUtils.clamp(position.getZ(index), -depth / 2 + BORDER_INSET, depth / 2 - BORDER_INSET),
        );
      }
      // The pile lies one way all over, so only the pattern is mirrored: mirrored pile would catch the light as a patch.
      const pile = uv.clone();
      if (beyond > 0) for (let index = 0; index < pile.count; index += 1) pile.setX(index, position.getX(index));
      geometry.setAttribute('uv1', pile);
      return new THREE.Group().add(
        mesh(geometry, wool, {
          name: 'studio-rug',
          position: [(rug.minX + rug.maxX) / 2, floorY + rug.thickness / 2, (rug.minZ + rug.maxZ) / 2],
        }),
      );
    },
  });
}
