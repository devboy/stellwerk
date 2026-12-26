import { useEffect, useRef, type RefObject } from 'react';
import { pictureFrames } from '../../frames/pictureFrames';
import { createCaptioner } from '../darkroom/caption.ts';
import type { Place } from '../darkroom/darkroom.ts';
import type { Size } from '../studio/formats.ts';
import type { PhotoStudio } from '../studio/photoStudio.ts';
import type { Picture } from './Viewfinder.tsx';

const REST_AFTER_MS = 180;

/** Draws the picture into its place whenever something changes, and once more, better, when the camera has come to rest. */
export function usePictureLoop(
  studio: PhotoStudio,
  latest: RefObject<{ picture: Picture; busy: boolean }>,
  place: RefObject<(Place & { window: Size }) | null>,
) {
  const request = useRef(0),
    rest = useRef(0),
    captions = useRef<ReturnType<typeof createCaptioner>>(null);
  const restSoon = () => {
    window.clearTimeout(rest.current);
    rest.current = window.setTimeout(() => {
      if (place.current && !latest.current!.busy) void latest.current!.picture.rest?.(place.current).then(draw);
    }, REST_AFTER_MS);
  };
  const draw = () => {
    request.current ||= pictureFrames.request(now => {
      request.current = 0;
      const { picture: shown, busy: taken } = latest.current!;
      if (!place.current || taken) return;
      const next = shown.frame(now, place.current);
      if (!next) return;
      const ratio = studio.set.scene.renderer.getPixelRatio(),
        { width, height } = place.current;
      const written = (captions.current ??= createCaptioner()).of(
        next.words,
        shown.size ?? { width: Math.round(width * ratio), height: Math.round(height * ratio) },
      );
      studio.darkroom.preview(next.shot, written, place.current.window, place.current, shown.size);
      if (next.again) draw();
    });
  };
  const moved = () => {
    restSoon();
    draw();
  };
  useEffect(draw);
  useEffect(
    () => () => {
      pictureFrames.cancel(request.current);
      window.clearTimeout(rest.current);
      captions.current?.dispose();
    },
    [],
  );
  return {
    /** Something in the picture has changed. */
    moved,
    /** Shows the last finished picture instead, while others are being taken. */
    showFinished: () => {
      if (place.current) studio.darkroom.showFinished(place.current.window, place.current);
    },
  };
}
