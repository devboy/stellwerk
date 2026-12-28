import * as THREE from 'three';
import type { CameraRig } from '../cameraRig.ts';
import type { CameraDirector } from './cameraDirector.ts';
import type { WorldPoint } from './inspect.ts';

/** Where a film looks from, in plain numbers a script can hold. */
export type FilmPose = { target: WorldPoint; yaw: number; pitch: number; distance: number; fov: number };

/** The camera in the hands of a script that films the app. Only a test build has it. */
export type FilmCamera = {
  pose(): FilmPose;
  /** Takes the camera as a hand would, so that no flight and no framing moves it any more, and puts it there. */
  take(pose: FilmPose): void;
};

export function createFilmCamera(rig: CameraRig, director: Pick<CameraDirector, 'userTakes'>): FilmCamera {
  return {
    pose() {
      const { target, ...pose } = rig.pose();
      return { ...pose, target: [target.x, target.y, target.z] };
    },
    take({ target, ...pose }) {
      director.userTakes();
      rig.setPose({ ...pose, target: new THREE.Vector3(...target) });
    },
  };
}
