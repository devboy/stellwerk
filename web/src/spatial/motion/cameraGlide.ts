import type { CameraPose, CameraRig } from '../../rack3d/cameraRig.ts';

/** Takes the camera to a pose like something with weight. A new goal never makes it jerk: it keeps the speed it has. */
export type CameraGlide = {
  to(pose: CameraPose, animated: boolean): void;
  stop(): void;
  /** Where it is taking the camera, or null while it leaves it alone. */
  destination(): CameraPose | null;
  step(seconds: number): boolean;
};

const PULL = 5.2,
  STILL = 4e-4;
type Values = [x: number, y: number, z: number, yaw: number, pitch: number, distance: number, fov: number];
/** What counts as one unit of movement, so that all values come to rest together. */
const UNIT: Values = [400, 400, 400, 1, 1, 1, 20];

const read = ({ target, yaw, pitch, distance, fov }: CameraPose): Values => [
  target.x,
  target.y,
  target.z,
  yaw,
  pitch,
  Math.log(distance),
  fov,
];

export function createCameraGlide(rig: CameraRig): CameraGlide {
  let goal: CameraPose | null = null;
  const at = read(rig.pose()),
    speed: Values = [0, 0, 0, 0, 0, 0, 0];
  let wanted = at.slice() as Values;
  return {
    to(pose, animated) {
      if (!animated) {
        goal = null;
        speed.fill(0);
        rig.setPose(pose);
        return;
      }
      const now = rig.pose(),
        turns = Math.round((now.yaw - pose.yaw) / (2 * Math.PI)) * 2 * Math.PI;
      if (!goal) speed.fill(0);
      read(now).forEach((value, index) => {
        at[index] = value;
      });
      goal = { ...pose, target: pose.target.clone(), yaw: pose.yaw + turns };
      wanted = read(goal);
    },
    destination: () => goal,
    stop() {
      goal = null;
      speed.fill(0);
    },
    step(seconds) {
      if (!goal) return false;
      const fading = Math.exp(-PULL * seconds);
      let furthest = 0;
      for (let index = 0; index < at.length; index += 1) {
        const off = at[index]! - wanted[index]!,
          push = (speed[index]! + PULL * off) * seconds;
        at[index] = wanted[index]! + (off + push) * fading;
        speed[index] = (speed[index]! - PULL * push) * fading;
        furthest = Math.max(
          furthest,
          Math.abs(at[index]! - wanted[index]!) / UNIT[index]!,
          Math.abs(speed[index]!) / UNIT[index]! / PULL,
        );
      }
      if (furthest < STILL) {
        const pose = goal;
        goal = null;
        speed.fill(0);
        rig.setPose(pose);
        return true;
      }
      const pose = rig.pose();
      pose.target.set(at[0], at[1], at[2]);
      rig.setPose({ target: pose.target, yaw: at[3], pitch: at[4], distance: Math.exp(at[5]), fov: at[6] });
      return true;
    },
  };
}
