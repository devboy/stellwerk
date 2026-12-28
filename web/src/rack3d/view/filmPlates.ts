import * as THREE from 'three';
import type { PictureRenderer } from '../pictureRenderer.ts';
import { ON_THE_PANELS, type WorkspaceLayout } from '../workspaceLayout.ts';
import type { WorldPoint } from './inspect.ts';

/** What of the scene a plate keeps: all that lies on the side of the plane its normal points to. */
export type FilmCut = { normal: WorldPoint; constant: number; backdrop: number };

/** Where a film can write in the room: the face the back wall's pictures hang on, and the top of the desk. */
export type FilmRoom = {
  wallZ: number;
  floorY: number;
  desk: { minX: number; maxX: number; minZ: number; maxZ: number; topY: number };
};

/** The other pictures a film takes of one and the same moment. Only a test build has them. */
export type FilmPlates = {
  room(): FilmRoom;
  /** The matrix from the world's millimetres to the camera's picture, column by column. */
  projection(): number[];
  /** Draws the moment at hand again, only what the cut keeps, on a bare backdrop; with null, the whole of it. */
  draw(cut: FilmCut | null): void;
};

export function createFilmPlates(
  renderer: THREE.WebGLRenderer,
  picture: Pick<PictureRenderer, 'draw'>,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  layout: () => WorkspaceLayout,
): FilmPlates {
  return {
    room() {
      const { room, floorY, desk } = layout();
      return {
        wallZ: room.minZ + ON_THE_PANELS,
        floorY,
        desk: { minX: desk.minX, maxX: desk.maxX, minZ: desk.minZ, maxZ: desk.maxZ, topY: desk.topY },
      };
    },
    projection() {
      camera.updateMatrixWorld();
      return new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).toArray();
    },
    draw(cut) {
      const background = scene.background;
      if (cut) {
        renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(...cut.normal), cut.constant)];
        scene.background = new THREE.Color(cut.backdrop);
      }
      picture.draw(scene, camera);
      renderer.clippingPlanes = [];
      scene.background = background;
    },
  };
}
