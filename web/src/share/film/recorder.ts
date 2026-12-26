import { createCaptioner, type CaptionText } from '../darkroom/caption.ts';
import type { Darkroom } from '../darkroom/darkroom.ts';
import type { Look } from '../darkroom/look.ts';
import type { PhotoSet } from '../studio/set.ts';
import { screenFilm, type FilmChoice } from './screening.ts';
import { createVideoWriter, FRAMES_PER_SECOND } from './videoWriter.ts';

export type FilmOrder = FilmChoice & {
  look: Look;
  /** Written into the picture throughout, unless the film has words of its own. */
  caption: CaptionText | null;
  /** Only this part of the film is saved, in seconds of the whole; all of it without. */
  span?: { start: number; end: number };
  /** See `videoWriter`; without it the film is as good as the networks take it. */
  bitsPerPixel?: number;
};
export type FilmProgress = { part: number; secondsLeft: number | null };

/** Half of every frame's time, as in cinema: movement is smooth without looking smeared. */
const SHUTTER = 0.5;
const SAMPLES = 12;

export class NothingToFilm extends Error {
  constructor() {
    super('There is no cable to film here.');
  }
}

/** Takes a film frame by frame. However slow that is, the film runs evenly. */
export async function recordFilm(
  order: FilmOrder,
  set: PhotoSet,
  darkroom: Darkroom,
  onProgress: (progress: FilmProgress) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const {
      size,
      seconds,
      look,
      caption: fixed,
      bitsPerPixel,
      span: { start, end } = { start: 0, end: seconds },
    } = order,
    screening = screenFilm(set, order);
  if (!screening) throw new NothingToFilm();
  const writer = createVideoWriter(size, bitsPerPixel),
    captions = createCaptioner(),
    count = Math.round((end - start) * FRAMES_PER_SECOND),
    started = performance.now();
  try {
    // Sharp prints for the whole way are there from the start, so none changes while it is seen.
    await set.scene.sharpen(screening.scouts(), size.height);
    for (let frame = 0; frame < count; frame += 1) {
      const second = start + frame / FRAMES_PER_SECOND;
      const shotAt = (moment: number) => ({
        ...screening.shot(second + ((moment - 0.5) * SHUTTER) / FRAMES_PER_SECOND),
        look,
      });
      if (screening.stage(second)) set.scene.castShadows();
      const own = screening.words(second),
        words = own === undefined ? fixed && { ...fixed, opacity: 1 } : own;
      await writer.add(
        await darkroom.expose({
          shotAt,
          caption: captions.of(words, size),
          size,
          samples: SAMPLES,
          layout: 'NV12',
          signal,
        }),
      );
      const part = (frame + 1) / count,
        spent = (performance.now() - started) / 1000;
      onProgress({ part, secondsLeft: frame > 10 ? spent / part - spent : null });
    }
    return await writer.finish();
  } catch (error) {
    writer.cancel();
    throw error;
  } finally {
    captions.dispose();
    screening.leave();
    darkroom.cleanUp();
  }
}
