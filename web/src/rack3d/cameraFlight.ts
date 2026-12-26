import { TIMES } from '../design/motion.ts';
import type { CameraPose, CameraRig } from './cameraRig.ts';

/** Moves the camera to a pose in one short flight. Whatever else moves the camera ends it. */
export type CameraFlight = {
  /** Without `animated` the camera is there at once. */
  to(pose: CameraPose, animated: boolean): void;
  /** Where the camera is going, or where it is. */
  destination(): CameraPose;
  flying(): boolean;
  stop(): void;
  /** Goes on and returns whether it is still flying. */
  step(now: number): boolean;
};

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a: number, b: number, part: number) => a + (b - a) * part;

export function createCameraFlight(rig: CameraRig): CameraFlight {
  let flight: { from: CameraPose; to: CameraPose; start: number | null } | null = null;
  return {
    to(pose, animated) {
      if (!animated) {
        flight = null;
        rig.setPose(pose);
        return;
      }
      const from = rig.pose(),
        turn = Math.round((from.yaw - pose.yaw) / (2 * Math.PI)) * 2 * Math.PI;
      flight = { from, to: { ...pose, yaw: pose.yaw + turn }, start: null };
    },
    flying: () => flight !== null,
    destination: () => flight?.to ?? rig.pose(),
    stop() {
      flight = null;
    },
    step(now) {
      if (!flight) return false;
      flight.start ??= now;
      const { from, to, start } = flight,
        part = ease(Math.min(1, (now - start) / TIMES.move));
      if (now - start >= TIMES.move) {
        flight = null;
        rig.setPose(to);
        return false;
      }
      rig.setPose({
        target: from.target.clone().lerp(to.target, part),
        yaw: mix(from.yaw, to.yaw, part),
        pitch: mix(from.pitch, to.pitch, part),
        distance: Math.exp(mix(Math.log(from.distance), Math.log(to.distance), part)),
        fov: mix(from.fov, to.fov, part),
      });
      return true;
    },
  };
}
