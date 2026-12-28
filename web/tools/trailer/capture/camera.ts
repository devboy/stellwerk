import type { Page } from 'playwright-core';
import { glide } from '../../../src/design/motion.ts';
import type { FilmPose } from '../../../src/rack3d/view/filmCamera.ts';
import type { CameraKey } from '../shot.ts';
import { jackOf } from './app.ts';

const FOV = 38;
const HALF = Math.tan((FOV / 2) * (Math.PI / 180));

type World = readonly [number, number, number];
type Stop = { at: number; pose: FilmPose };

export function poseFor({ shift: [right, up] = [0, 0], yaw, pitch, seen }: CameraKey, [x, y, z]: World): FilmPose {
  return {
    target: [
      x + right * Math.cos(yaw) - up * Math.sin(yaw) * Math.sin(pitch),
      y + up * Math.cos(pitch),
      z - right * Math.sin(yaw) - up * Math.cos(yaw) * Math.sin(pitch),
    ],
    yaw,
    pitch,
    distance: seen / 2 / HALF,
    fov: FOV,
  };
}

/** The keys of a shot with everything they name looked up in the app. */
export async function stopsOf(page: Page, keys: readonly CameraKey[]): Promise<Stop[]> {
  const stops: Stop[] = [];
  for (const key of keys) {
    const middle = typeof key.look === 'string' ? (await jackOf(page, key.look))?.world : key.look;
    if (!middle) throw new Error(`no jack ${String(key.look)} to look at`);
    stops.push({ at: key.at, pose: poseFor(key, middle as World) });
  }
  return stops;
}

const mix = (a: number, b: number, part: number) => a + (b - a) * part;

function between(from: FilmPose, to: FilmPose, part: number): FilmPose {
  return {
    target: [0, 1, 2].map(axis => mix(from.target[axis]!, to.target[axis]!, part)) as FilmPose['target'],
    yaw: mix(from.yaw, to.yaw, part),
    pitch: mix(from.pitch, to.pitch, part),
    // Nearer by the same part in every moment looks even.
    distance: Math.exp(mix(Math.log(from.distance), Math.log(to.distance), part)),
    fov: mix(from.fov, to.fov, part),
  };
}

/** Where the camera is at a beat on its way through the stops, slow at both ends of each stretch. */
export function poseAt(stops: readonly Stop[], beat: number): FilmPose | null {
  const next = stops.findIndex(({ at }) => at > beat);
  if (next === 0) return null;
  if (next < 0) return stops.at(-1)!.pose;
  const from = stops[next - 1]!,
    to = stops[next]!;
  return between(from.pose, to.pose, glide((beat - from.at) / (to.at - from.at)));
}

export const takeCamera = (page: Page, pose: FilmPose) =>
  page.evaluate(to => window.__stellwerkTest!.camera()!.take(to), pose);
