import { useLayoutEffect, type RefObject } from 'react';
import { scaled } from '../../design/scale.ts';
import type { Place } from '../darkroom/darkroom.ts';
import { frameIn, type Size } from '../studio/formats.ts';

/** The dark edge around the picture. */
const EDGE = 20;

/** Lays the frame of the picture into what the controls leave of the window. */
export function useFrameLayout(
  frame: RefObject<HTMLDivElement | null>,
  place: RefObject<(Place & { window: Size }) | null>,
  aspect: number,
  bare: boolean,
  settingsShown: boolean,
  moved: () => void,
) {
  useLayoutEffect(() => {
    const element = frame.current!,
      around = element.parentElement!;
    const lay = () => {
      const whole = { width: around.clientWidth, height: around.clientHeight },
        find = (selector: string) => around.querySelector<HTMLElement>(selector);
      // The controls are as large as the interface was set to be, and the picture takes what they leave.
      const next = frameIn(
        whole,
        aspect,
        bare
          ? { edge: 0, right: 0, bottom: 0 }
          : {
              edge: scaled(EDGE),
              right: find('.photo-settings')?.getBoundingClientRect().width ?? 0,
              bottom: find('.photo-foot')?.getBoundingClientRect().height ?? 0,
            },
      );
      around.style.setProperty('--frame-right', `${next.left + next.width}px`);
      around.style.setProperty('--foot', `${find('.photo-foot')?.getBoundingClientRect().height ?? 0}px`);
      place.current = { ...next, window: whole };
      Object.assign(element.style, {
        left: `${next.left}px`,
        top: `${next.top}px`,
        width: `${next.width}px`,
        height: `${next.height}px`,
      });
      moved();
    };
    const observer = new ResizeObserver(lay);
    observer.observe(around);
    for (const controls of around.querySelectorAll('.photo-foot, .photo-settings')) observer.observe(controls);
    lay();
    return () => observer.disconnect();
  }, [aspect, bare, settingsShown]);
}
