// A filmed shot with words painted into its room: the same scene, ready for the film like any other.
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from 'playwright-core';
import type { FilmRoom } from '../../../src/rack3d/view/filmPlates.ts';
import type { SceneFile } from '../capture/scene.ts';
import { WIDE } from '../format.ts';
import { sourcesIn } from '../made.ts';
import type { Seen } from '../shots/room.ts';
import { writeLayer } from '../titles/browser.ts';
import type { PageCode } from '../titles/bundle.ts';
import { laidIn, type Lettering } from './lettering.ts';
import type { RoomSheet } from './page.ts';
import { paintType } from './paint.ts';

export const ROOM_PAGE = new URL('./page.ts', import.meta.url);

/** How much of the bare plane's light white paint gives back: the wall is charcoal, the desk pale oak. */
const GAIN: Record<Lettering['on'], number> = { wall: 6.8, desk: 1.9 };

export type Writing = readonly Lettering[];

const PLATES = ['', '.white', '.black', '.behind'];

/** What a writing is made of: the take in `from` with its plates, and what paints into it. */
export const madeOf = (from: string) => [
  ...PLATES.map(plate => join(from, `scene${plate}.mp4`)),
  join(from, 'scene.json'),
  ...sourcesIn(import.meta.dirname),
];

/** Reads the scene in `from` and writes it with its words to `to`. All words of one scene stand on one plane. */
export async function writeIntoRoom(
  browser: Browser,
  code: PageCode,
  { from, to, writing }: { from: string; to: string; writing: Writing },
) {
  const scene: SceneFile = JSON.parse(await readFile(join(from, 'scene.json'), 'utf8')),
    seen = scene.extra?.seen as Seen[] | undefined,
    room = scene.extra?.room?.find(Boolean) as FilmRoom | undefined,
    plane = writing[0]!.on;
  if (!seen || !room) throw new Error(`${from} was filmed without its camera`);
  const { scale } = WIDE,
    sheet: RoomSheet = {
      width: scene.width,
      height: scene.height,
      frames: scene.frames,
      lettering: writing.map(lettering => laidIn(room, lettering)),
      views: seen.map(({ matrix, canvas }) => ({
        matrix,
        canvas: canvas.map(length => length * scale) as unknown as [number, number, number, number],
      })),
    };
  await mkdir(to, { recursive: true });
  const layer = join(to, 'type.mov');
  await writeLayer(browser, code, sheet, layer);
  await paintType({
    scene: join(from, 'scene.mp4'),
    type: layer,
    out: join(to, 'scene.mp4'),
    gain: writing[0]!.gain ?? GAIN[plane],
    ink: writing[0]!.ink,
  });
  await copyFile(join(from, 'scene.json'), join(to, 'scene.json'));
}
