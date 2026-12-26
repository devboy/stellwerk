import * as THREE from 'three';

/** A camera as photographers describe it. Lengths are millimetres, as in the scene, on a 24 x 36 mm frame. */
export type Lens = {
  focalMm: number;
  /** The f-number; null keeps everything sharp. */
  stop: number | null;
  /** How far away things are perfectly sharp. */
  focusMm: number;
};
/** Where the camera stands, where it looks, and how far it is tilted to the side. */
export type Stand = { eye: THREE.Vector3; target: THREE.Vector3; rollRad: number };

const FRAME_DIAGONAL_MM = Math.hypot(24, 36);
export const FOCAL_RANGE = { min: 18, max: 180 } as const;
export const STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16] as const;

/** Every shape of picture sees the same diagonal, so a focal length feels the same in all of them. */
const frameHeightMm = (aspect: number) => FRAME_DIAGONAL_MM / Math.hypot(1, aspect);
export const verticalFov = (focalMm: number, aspect: number) =>
  THREE.MathUtils.radToDeg(2 * Math.atan(frameHeightMm(aspect) / 2 / focalMm));
export const apertureRadius = ({ focalMm, stop }: Lens) => (stop === null ? 0 : focalMm / stop / 2);

/** The widest blur of something at a distance, as a share of the picture's height. */
export function blurRadius(lens: Lens, distanceMm: number, aspect: number): number {
  const seenHeightMm = 2 * lens.focusMm * Math.tan(THREE.MathUtils.degToRad(verticalFov(lens.focalMm, aspect)) / 2);
  return (apertureRadius(lens) * Math.abs(distanceMm - lens.focusMm)) / Math.max(distanceMm, 1) / seenHeightMm;
}

const NEAREST_MM = 8,
  FARTHEST_MM = 14000;

/** Sets a camera up in the middle of the lens. */
export function mount(
  camera: THREE.PerspectiveCamera,
  { eye, target, rollRad }: Stand,
  { focalMm, focusMm }: Lens,
  aspect: number,
): void {
  camera.position.copy(eye);
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  camera.rotateZ(rollRad);
  camera.fov = verticalFov(focalMm, aspect);
  camera.aspect = aspect;
  // Panel layers sit a few hundredths of a millimetre apart; a near plane that follows the subject keeps them stable.
  camera.near = THREE.MathUtils.clamp(focusMm * 0.03, NEAREST_MM, 60);
  camera.far = FARTHEST_MM;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

/** Moves the picture of a mounted camera by parts of a pixel. */
export function shift(
  camera: THREE.PerspectiveCamera,
  middle: THREE.PerspectiveCamera,
  [x, y]: readonly [number, number],
  { width, height }: { width: number; height: number },
): void {
  camera.copy(middle);
  camera.setViewOffset(width, height, x, -y, width, height);
  camera.updateMatrixWorld(true);
}

/** Where in the pixel a sample lies, weighted towards the middle like good film: sharp, but without stair steps. */
export function inPixel(index: number): [number, number] {
  const tent = (value: number) => (value < 0.5 ? Math.sqrt(2 * value) - 1 : 1 - Math.sqrt(2 - 2 * value));
  return [tent((0.5 + index * 0.7548776662466927) % 1) * 0.75, tent((0.5 + index * 0.5698402909980532) % 1) * 0.75];
}
