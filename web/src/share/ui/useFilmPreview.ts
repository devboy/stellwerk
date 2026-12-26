import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { CaptionText } from '../darkroom/caption.ts';
import type { Look } from '../darkroom/look.ts';
import { screenFilm, type FilmChoice, type Screening } from '../film/screening.ts';
import type { Transport } from '../film/timeline.ts';
import type { PhotoStudio } from '../studio/photoStudio.ts';
import type { Hand, Picture, ViewfinderHandle } from './Viewfinder.tsx';

type Preview = {
  /** Null while there is no film to show: outside of film mode, and until the stage is arranged for it. */
  choice: FilmChoice | null;
  look: Look;
  caption: CaptionText | null;
  transport: Transport;
  viewfinder: RefObject<ViewfinderHandle | null>;
  nothingToFilm(): void;
};

/** The chosen film, running live in the viewfinder, from the plan it is saved from. */
export function useFilmPreview(
  studio: PhotoStudio | null,
  { choice, look, caption, transport, viewfinder, nothingToFilm }: Preview,
) {
  const [screening, setScreening] = useState<Screening | null>(null),
    current = useRef<Screening | null>(null);
  useEffect(() => {
    if (!studio || !choice) return;
    const next = screenFilm(studio.set, choice);
    if (!next) {
      nothingToFilm();
      return;
    }
    current.current = next;
    setScreening(next);
    // Loading sharp prints stalls the picture, so the film waits for all of them before it runs.
    transport.hold(true);
    void studio.set.scene.sharpen(next.scouts(), choice.size.height).then(() => {
      if (next.over) return;
      transport.hold(false);
      viewfinder.current?.refresh();
    });
    return () => {
      next.leave();
      setScreening(null);
    };
  }, [studio, !choice, choice?.film, choice?.size, choice?.seconds, choice?.among, choice?.soft, choice?.of]);
  // Playing, pausing and seeking all want a new picture; while it runs, one is on its way already.
  useEffect(() => transport.subscribe(() => viewfinder.current?.refresh()), [transport]);

  const picture = useMemo<Picture | null>(() => {
    if (!studio || !screening || !choice) return null;
    const { scene } = studio.set;
    return {
      size: choice.size,
      frame(now) {
        if (screening.over) return null;
        transport.tick(now);
        const { at, seconds, playing } = transport.get(),
          second = at * seconds;
        // Shadows follow a few at a time, so that the film does not wait for them.
        const behind = scene.castShadowsBit(screening.stage(second));
        const own = screening.words(second);
        return {
          shot: { ...screening.shot(second), look },
          words: own === undefined ? caption && { ...caption, opacity: 1 } : own,
          again: playing || behind,
        };
      },
    };
  }, [studio, screening, choice?.size, look, caption]);
  const hand = useMemo<Hand>(() => ({ click: () => transport.toggle() }), [transport]);
  return { picture, hand, /** Takes the film off the stage at once. */ drop: () => current.current?.leave() };
}
