import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Pixel, SceneFile } from '../capture/scene.ts';
import { FRAMES_PER_SECOND, type Format } from '../format.ts';
import { ffmpeg } from '../mux/ffmpeg.ts';
import { made } from '../made.ts';
import { loadScene, type Filmed } from './scenes.ts';

/** A hard scale step from frame `from` of the excerpt on, held on `x`, `y` of the take as nearly as its edges allow. */
export type Punch = { from: number; scale: number; x: number; y: number };

export type Excerpt = {
  from: number;
  punches?: readonly Punch[];
  /**
   * Frames of the excerpt that are not to be seen, where the take is not yet all there or shows something for a moment:
   * the frame before is shown again instead.
   */
  held?: readonly number[];
};

type Crop = { from: number; to: number; x: number; y: number; width: number; height: number };

const even = (value: number) => 2 * Math.round(value / 2);

export function cropsOf(
  frames: number,
  punches: readonly Punch[],
  { width, height }: Pick<Format, 'width' | 'height'>,
) {
  const steps = [{ from: 0, scale: 1, x: width / 2, y: height / 2 }, ...punches];
  return steps
    .map(({ from, scale, x, y }, index): Crop => {
      if (scale < 1) throw new Error(`a punch cannot show more than the picture: scale ${scale}`);
      const wide = even(width / scale),
        tall = even(height / scale);
      return {
        from,
        to: Math.min(frames, steps[index + 1]?.from ?? frames),
        x: even(Math.max(0, Math.min(width - wide, x - wide / 2))),
        y: even(Math.max(0, Math.min(height - tall, y - tall / 2))),
        width: wide,
        height: tall,
      };
    })
    .filter(({ from, to }) => to > from);
}

export function excerptOf(scene: SceneFile, frames: number, { from, punches = [] }: Excerpt): SceneFile {
  if (from < 0 || from + frames > scene.frames)
    throw new Error(`the take has ${scene.frames} frames, not the ${from} to ${from + frames} of the excerpt`);
  const crops = cropsOf(frames, punches, scene),
    seen = (frame: number, x: number, y: number): Pixel => {
      const crop = crops.find(crop => frame < crop.to)!;
      return [((x - crop.x) * scene.width) / crop.width, ((y - crop.y) * scene.height) / crop.height];
    },
    moved = (track: readonly (Pixel | null)[]) =>
      track.slice(from, from + frames).map((at, frame) => at && seen(frame, ...at));
  return {
    ...scene,
    frames,
    events: scene.events
      .filter(({ frame }) => frame >= from && frame < from + frames)
      .map(event => {
        const frame = event.frame - from,
          [x, y] = seen(frame, event.at.x, event.at.y);
        return { ...event, frame, at: { x, y } };
      }),
    tracks: { pointer: moved(scene.tracks.pointer) },
  };
}

const CODEC = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '12'];
const BT709 = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv'];

/** Drops frames of the take and fills their places with the one before, before anything is cut from it. */
const holding = (frames: readonly number[]) =>
  `select='not(${frames.map(frame => `eq(n\\,${frame})`).join('+')})',fps=${FRAMES_PER_SECOND},`;

async function cutPicture(
  video: string,
  frames: number,
  { from, punches = [], held }: Excerpt,
  format: Format,
  out: string,
) {
  const crops = cropsOf(frames, punches, format),
    split = crops.map((_, index) => `[in${index}]`).join(''),
    parts = crops.map(
      ({ from: start, to, x, y, width, height }, index) =>
        `[in${index}]trim=start_frame=${from + start}:end_frame=${from + to},setpts=PTS-STARTPTS,` +
        `crop=${width}:${height}:${x}:${y},scale=${format.width}:${format.height}:flags=lanczos,setsar=1[out${index}]`,
    ),
    joined = `${crops.map((_, index) => `[out${index}]`).join('')}concat=n=${crops.length}:v=1:a=0,format=yuv420p[picture]`;
  await ffmpeg([
    ...[
      '-i',
      video,
      '-filter_complex',
      [
        `[0:v]${held ? holding(held.map(frame => from + frame)) : ''}split=${crops.length}${split}`,
        ...parts,
        joined,
      ].join(';'),
    ],
    ...['-map', '[picture]', '-r', String(FRAMES_PER_SECOND), '-frames:v', String(frames)],
    ...[...CODEC, ...BT709, out],
  ]);
}

export async function excerptTake(
  dir: string,
  out: string,
  frames: number,
  excerpt: Excerpt,
  format: Format,
): Promise<Filmed> {
  const video = join(dir, 'scene.mp4'),
    json = join(dir, 'scene.json'),
    scene: SceneFile = JSON.parse(await readFile(json, 'utf8'));
  await mkdir(out, { recursive: true });
  await made(
    join(out, 'marks'),
    join(out, 'scene.mp4'),
    [frames, excerpt],
    [video, json, import.meta.filename],
    async () => {
      await writeFile(join(out, 'scene.json'), `${JSON.stringify(excerptOf(scene, frames, excerpt))}\n`);
      await cutPicture(video, frames, excerpt, format, join(out, 'scene.mp4'));
    },
  );
  return loadScene(out, frames, format);
}
