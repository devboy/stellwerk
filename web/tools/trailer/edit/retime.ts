// A take played at another pace: the time of the piece against the time of what was filmed, straight from key to key,
// holding before the first and after the last. What comes out is a scene like any other, its events and pointer carried
// along.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pixel, SceneFile } from '../capture/scene.ts';
import { FRAMES_PER_SECOND, WIDE } from '../format.ts';
import { probePicture } from '../mux/ffmpeg.ts';
import { pickPictures } from '../mux/pick.ts';

/** A frame of the new piece and the time of the take it shows there, in the take's frames. */
export type Keys = readonly (readonly [frame: number, time: number])[];

export function timeAt(keys: Keys, frame: number) {
  const next = keys.findIndex(([at]) => at > frame);
  if (next === 0) return keys[0]![1];
  if (next < 0) return keys.at(-1)![1];
  const [a, x] = keys[next - 1]!,
    [b, y] = keys[next]!;
  return x + ((frame - a) / (b - a)) * (y - x);
}

/** The first frame of a piece of `frames` frames that shows what the take has at `time`; null where none does. */
export function frameShowing(keys: Keys, time: number, frames: number) {
  if (timeAt(keys, 0) > time + 0.5) return null;
  for (let frame = 0; frame < frames; frame += 1) if (timeAt(keys, frame) >= time - 1e-6) return frame;
  return null;
}

/** Plays the take in `dir` by the keys for `frames` frames, into `out`. */
export async function retimeTake(dir: string, out: string, frames: number, keys: Keys) {
  const video = join(dir, 'scene.mp4'),
    scene: SceneFile = JSON.parse(await readFile(join(dir, 'scene.json'), 'utf8')),
    { frames: pictures } = await probePicture(video),
    fine = pictures / scene.frames,
    { width, height } = WIDE;
  if (scene.width !== width || scene.height !== height || !Number.isInteger(fine))
    throw new Error(`${dir} is ${scene.width}x${scene.height} with ${pictures} pictures of ${scene.frames} frames`);
  /** The last of a frame's pictures is the one at the frame's own time. */
  const pick = (frame: number) =>
      Math.max(0, Math.min(pictures - 1, Math.round(timeAt(keys, frame) * fine) + fine - 1)),
    takeFrame = (frame: number) => Math.max(0, Math.min(scene.frames - 1, Math.round(timeAt(keys, frame)))),
    events = scene.events
      .flatMap(event => {
        const frame = frameShowing(keys, event.frame, frames);
        return frame === null ? [] : [{ ...event, frame }];
      })
      .sort((a, b) => a.frame - b.frame),
    pointer: (Pixel | null)[] = Array.from({ length: frames }, (_, frame) => scene.tracks.pointer[takeFrame(frame)]!);

  await mkdir(out, { recursive: true });
  await pickPictures(video, pick, { width, height, frames, fps: FRAMES_PER_SECOND, out: join(out, 'scene.mp4') });
  const retimed: SceneFile = {
    ...{ fps: FRAMES_PER_SECOND, frames, width, height },
    events,
    tracks: { pointer },
  };
  await writeFile(join(out, 'scene.json'), `${JSON.stringify(retimed)}\n`);
}
