import * as THREE from 'three';
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { mesh, shapedPiece, type SceneryPiece } from './sceneryParts.ts';

export const BACKDROP_COLOR = 0xa9adab;

/** Neutral sweep shown when the studio is off: the rack and its gear rest on it at desktop height. */
export function buildBackdrop(layout: WorkspaceLayout): SceneryPiece {
  const shadow = new THREE.ShadowMaterial({ opacity: 0.24 });
  const center = ({ desk }: WorkspaceLayout) =>
    [(desk.minX + desk.maxX) / 2, desk.topY - 0.4, (desk.minZ + desk.maxZ) / 2] as const;
  return shapedPiece('neutral-backdrop', layout, {
    form: () => [],
    anchor: center,
    build: next =>
      new THREE.Group().add(
        mesh(new THREE.CircleGeometry(3200, 72).rotateX(-Math.PI / 2), shadow, {
          name: 'backdrop-floor',
          position: center(next),
          castShadow: false,
        }),
      ),
  });
}
