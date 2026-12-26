import { PerspectiveCamera } from 'three';
import { pictureFile } from '../darkroom/files.ts';
import { mount } from '../darkroom/lens.ts';
import { STILL_SAMPLES } from '../darkroom/darkroom.ts';
import { recordFilm } from '../film/recorder.ts';
import { FOR_THE_WEB } from '../film/videoWriter.ts';
import { aspectOf, formatOf, type Size } from '../studio/formats.ts';
import { moodOf } from '../studio/moods.ts';
import type { PhotoStudio } from '../studio/photoStudio.ts';
import { compose, heroShot, type View } from '../studio/shots.ts';
import { wholeOf } from '../studio/subjects.ts';

export type PageFile = { name: string; content: Blob };
export type PageProgress = (label: string, part: number | null) => void;

const COVER: Size = { width: 1920, height: 1080 },
  COVER_TALL: Size = { width: 1080, height: 1350 },
  TURN: Size = { width: 1280, height: 720 };
/** Pictures for looking around, from the left end to the right end. */
const TURN_COUNT = 33,
  TURN_YAW = 1.05,
  TURN_SAMPLES = 24;
const FILM_SECONDS = 9;
/** Smaller files matter more here than the last bit of quality; some messengers ignore a preview above 300 KB. */
const QUALITY = { cover: 0.86, preview: 0.82, turn: 0.66 };
const MOOD = moodOf('golden');

/** The rack stands in the upper part, because the title is written over the lower one. */
const cover = ({ set: { scene, project } }: PhotoStudio, size: Size) => {
  const aspect = aspectOf(size),
    tall = aspect < 1,
    whole = wholeOf(scene, project, 'desk');
  return compose(whole.body(!tall), { yaw: tall ? -0.42 : 0.3, pitch: whole.wide ? 0.5 : 0.3 }, aspect, {
    focalMm: 50,
    stop: 2,
    fill: tall && !whole.wide ? 0.94 : 0.8,
    offset: [tall ? -0.06 : 0, tall ? 0.02 : 0.13],
  });
};
const hero = ({ set }: PhotoStudio, size: Size) => heroShot(set.scene, set.project, aspectOf(size));

/** Everything on a page that has to be rendered. The rack is shown in one light, with the panels that were chosen. */
export function createPageCamera(studio: PhotoStudio, addedPictures: boolean, signal: AbortSignal) {
  const { set, darkroom } = studio;
  const arrange = () => set.arrange({ mood: MOOD, addedPictures, highlighted: null, bareWalls: true });
  const picture = async (view: View, size: Size, quality: number, samples = STILL_SAMPLES) => {
    const shot = { ...view, look: MOOD.look },
      scout = new PerspectiveCamera();
    mount(scout, view.stand, view.lens, aspectOf(size));
    await set.scene.sharpen([scout], size.height);
    return pictureFile(
      await darkroom.expose({ shotAt: () => shot, caption: null, size, samples, layout: 'RGBA', signal }),
      size,
      'image/jpeg',
      quality,
    );
  };
  return {
    /** The picture shown under a link, taken on its own so that it can be looked at before anything else is made. */
    async preview(): Promise<Blob> {
      await arrange();
      const size = formatOf('1.91:1').size;
      return picture(hero(studio, size), size, QUALITY.preview);
    },
    async *covers(): AsyncGenerator<PageFile> {
      await arrange();
      yield { name: 'cover.jpg', content: await picture(cover(studio, COVER), COVER, QUALITY.cover) };
      yield { name: 'cover-tall.jpg', content: await picture(cover(studio, COVER_TALL), COVER_TALL, QUALITY.cover) };
    },
    async *turn(onPart: (part: number) => void): AsyncGenerator<PageFile> {
      await arrange();
      const { scene, project } = set,
        whole = wholeOf(scene, project, 'desk'),
        middle = compose(whole.body(false), { yaw: 0, pitch: whole.wide ? 0.55 : 0.34 }, aspectOf(TURN), {
          focalMm: 50,
          stop: 5.6,
          fill: 0.8,
          offset: [0, -0.04],
        });
      const { target, eye } = middle.stand,
        away = eye.distanceTo(target),
        rise = eye.y - target.y,
        ground = Math.sqrt(away * away - rise * rise);
      for (let index = 0; index < TURN_COUNT; index += 1) {
        const yaw = ((index / (TURN_COUNT - 1)) * 2 - 1) * TURN_YAW,
          from = eye.clone().set(target.x + Math.sin(yaw) * ground, eye.y, target.z + Math.cos(yaw) * ground);
        yield {
          name: `turn/${index + 1}.jpg`,
          content: await picture(
            { ...middle, stand: { ...middle.stand, eye: from } },
            TURN,
            QUALITY.turn,
            TURN_SAMPLES,
          ),
        };
        onPart((index + 1) / TURN_COUNT);
      }
    },
    async *film(onPart: (part: number) => void): AsyncGenerator<PageFile> {
      await arrange();
      const sizes = [
        ['film.mp4', COVER],
        ['film-tall.mp4', COVER_TALL],
      ] as const;
      for (const [index, [name, size]] of sizes.entries()) {
        const content = await recordFilm(
          {
            film: 'around',
            size,
            seconds: FILM_SECONDS,
            look: MOOD.look,
            among: null,
            of: 'desk',
            soft: true,
            caption: null,
            bitsPerPixel: FOR_THE_WEB,
          },
          set,
          darkroom,
          ({ part }) => onPart((index + part) / sizes.length),
          signal,
        );
        yield { name, content };
      }
    },
    turnCount: TURN_COUNT,
  };
}
export type PageCamera = ReturnType<typeof createPageCamera>;
