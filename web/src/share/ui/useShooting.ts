import { messageOf } from '../../loading/parts.ts';
import { useEffect, useRef, useState } from 'react';
import { PerspectiveCamera } from 'three';
import type { Workbench } from '../../workbench/api.ts';
import { createCaption, type CaptionText } from '../darkroom/caption.ts';
import { STILL_SAMPLES } from '../darkroom/darkroom.ts';
import { EXTENSIONS, pictureFile, type PictureType } from '../darkroom/files.ts';
import { mount } from '../darkroom/lens.ts';
import { NothingToFilm, recordFilm, type FilmProgress } from '../film/recorder.ts';
import type { Transport } from '../film/timeline.ts';
import { secondsOf } from '../film/timeline.ts';
import { canWriteVideo } from '../film/videoWriter.ts';
import { aspectOf, enlarged, formatOf } from '../studio/formats.ts';
import { moodOf } from '../studio/moods.ts';
import type { Operator } from '../studio/operator.ts';
import type { Settings } from './photoSettings.ts';
import { download, fileName } from './save.ts';
import type { usePhotoStudio } from './usePhotoStudio.ts';
import type { ViewfinderHandle } from './Viewfinder.tsx';

export type Work = { label: string; progress: FilmProgress | null; stop: (() => void) | null } | null;

type Options = {
  studio: ReturnType<typeof usePhotoStudio>;
  operator: Operator | null;
  settings: Settings;
  caption: CaptionText | null;
  /** The cables that stand out, or null for all alike. */
  among: ReadonlySet<string> | null;
  viewfinder: React.RefObject<ViewfinderHandle | null>;
  notify: Workbench['notify'];
};

/** The work that takes a while, saving a picture or making a film, one at a time with the controls out of the way. */
export function useShooting({ studio, operator, settings, caption, among, viewfinder, notify }: Options) {
  const { format, mood, title, times, film, seconds, soft, of } = settings,
    size = formatOf(format).size;
  const [work, setWork] = useState<Work>(null),
    leaving = useRef(new AbortController());
  useEffect(() => () => leaving.current.abort(), []);

  const during = async (label: string, stop: AbortController | null, job: (signal: AbortSignal) => Promise<void>) => {
    if (work || !studio || !operator) return;
    setWork({ label, progress: null, stop: stop && (() => stop.abort()) });
    try {
      await studio.work(job, stop?.signal);
    } catch (error) {
      if (leaving.current.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return;
      if (!(error instanceof NothingToFilm)) console.error(error);
      notify({
        text: error instanceof Error ? messageOf(error) : 'This did not work. Try a smaller size.',
        tone: 'problem',
      });
    } finally {
      if (!leaving.current.signal.aborted) setWork(null);
    }
  };

  return {
    work,
    savePicture: (type: PictureType) =>
      during('Taking the picture', null, async signal => {
        const { set, darkroom } = studio!,
          target = enlarged(size, times),
          shot = { ...operator!.view(), look: moodOf(mood).look },
          scout = new PerspectiveCamera(),
          written = caption && createCaption(caption, target);
        try {
          mount(scout, shot.stand, shot.lens, aspectOf(size));
          await set.scene.sharpen([scout], target.height);
          const file = await pictureFile(
            await darkroom.expose({
              shotAt: () => shot,
              caption: written,
              size: target,
              samples: STILL_SAMPLES,
              layout: 'RGBA',
              signal,
            }),
            target,
            type,
          );
          signal.throwIfAborted();
          download({ name: fileName(title, format, EXTENSIONS[type]), content: file });
          notify({ text: `Saved to your downloads, ${target.width} × ${target.height}` });
        } finally {
          written?.dispose();
          darkroom.cleanUp();
        }
      }),
    saveFilm: (transport: Transport) =>
      during('Making the film', new AbortController(), async signal => {
        const { start, end } = secondsOf(transport.get());
        if (!(await canWriteVideo(size)))
          throw new Error('This browser cannot write H.264 films. Safari and Chrome can.');
        let shown = 0;
        const file = await recordFilm(
          { film, size, seconds, among, soft, of, look: moodOf(mood).look, caption, span: { start, end } },
          studio!.set,
          studio!.darkroom,
          progress => {
            viewfinder.current?.showFinished();
            // The clock beside the picture does not need every frame.
            if (performance.now() - shown > 250) {
              shown = performance.now();
              setWork(now => now && { ...now, progress });
            }
          },
          signal,
        );
        download({ name: fileName(title, format, 'mp4'), content: file });
        notify({ text: `Film saved to your downloads, ${Math.max(1, Math.round(file.size / 1e6))} MB` });
      }),
  };
}
