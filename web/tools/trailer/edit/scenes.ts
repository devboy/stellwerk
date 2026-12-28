// The scene of each shot, made from its take: its words painted into the room, its time or its stretch cut, and checked
// to be as long as its shot and in BT.709.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';
import type { SceneFile } from '../capture/scene.ts';
import type { FilmShot } from '../film/model.ts';
import { framesOf } from '../beats.ts';
import { FRAMES_PER_SECOND, WIDE, type Format } from '../format.ts';
import { made } from '../made.ts';
import { probePicture } from '../mux/ffmpeg.ts';
import { takeFolder, WORK } from '../places.ts';
import { madeOf, ROOM_PAGE, writeIntoRoom } from '../room/room.ts';
import { openBrowser } from '../titles/browser.ts';
import { bundlePage, type PageCode } from '../titles/bundle.ts';
import { excerptTake } from './excerpt.ts';
import { retimeTake } from './retime.ts';

export type Filmed = { scene: SceneFile; video: string };

export async function loadScene(dir: string, frames: number, { width, height }: Format): Promise<Filmed> {
  const video = join(dir, 'scene.mp4'),
    json = join(dir, 'scene.json');
  if (!existsSync(video) || !existsSync(json)) throw new Error(`no scene.mp4 and scene.json in ${dir}`);
  const scene: SceneFile = JSON.parse(await readFile(json, 'utf8')),
    picture = await probePicture(video);
  for (const [file, found] of [
    [json, scene],
    [video, picture],
  ] as const)
    if (found.width !== width || found.height !== height || found.fps !== FRAMES_PER_SECOND || found.frames !== frames)
      throw new Error(
        `${file} is ${found.width}x${found.height}, ${found.frames} frames at ${found.fps}; ` +
          `the shot wants ${frames} frames of ${width}x${height} at ${FRAMES_PER_SECOND}`,
      );
  if (picture.matrix !== 'bt709') throw new Error(`${video} is not tagged BT.709 but '${picture.matrix}'`);
  return { scene, video };
}

const RETIMED_BY = [join(import.meta.dirname, 'retime.ts'), join(import.meta.dirname, '../mux/pick.ts')];

/** Makes the scenes of shots, one after the other; `close` ends what it opened for painting words. */
export function sceneMaker(marks: string) {
  let painter: Promise<[Browser, PageCode]> | undefined;
  return {
    /** Undefined for a shot without a take. */
    async of({ id, take, words, retime, excerpt, beats }: FilmShot): Promise<Filmed | undefined> {
      if (!take) return;
      const frames = framesOf(beats);
      let dir = takeFolder(take.name);
      if (words) {
        const from = dir,
          to = join(WORK, 'words', take.name);
        await made(join(marks, 'words', take.name), join(to, 'scene.mp4'), words, madeOf(from), async () =>
          writeIntoRoom(...(await (painter ??= Promise.all([openBrowser(), bundlePage(ROOM_PAGE)]))), {
            from,
            to,
            writing: words,
          }),
        );
        dir = to;
      }
      if (retime) {
        const from = dir,
          to = join(WORK, 'retimed', id);
        await made(
          join(marks, 'retimed', id),
          join(to, 'scene.mp4'),
          [frames, retime],
          [join(from, 'scene.mp4'), join(from, 'scene.json'), ...RETIMED_BY],
          () => retimeTake(from, to, frames, retime),
        );
        dir = to;
      }
      if (excerpt) return excerptTake(dir, join(WORK, 'excerpts', id), frames, excerpt, WIDE);
      return loadScene(dir, frames, WIDE);
    },
    async close() {
      if (painter) await (await painter)[0].close();
    },
  };
}
