import { FRAMES_PER_SECOND } from '../../format.ts';
import type { Cursor } from '../sheet.ts';
import { el, svg, type Layer, type Stage } from './stage.ts';
import { clamp } from './tokens.ts';

/** The film's pointer: a slim arrow cut at the tail. Its light body ends in the track's point, the edge lies outside. */
const ARROW = 'M0 0L0 60L12 44L32 40Z';
const PRESSED_BY = 0.1;
/** The ring of a press: how long it is seen, and from and by how far its radius grows. */
const RING = { frames: 0.24 * FRAMES_PER_SECOND, from: 18, by: 46 };

export function cursorLayer({ pointer, presses }: Cursor, stage: Stage): Layer {
  const { quick, ease } = stage.motion,
    edged = Math.ceil(quick);
  const hand = svg('g', {}, svg('path', { class: 'cursor__body', d: ARROW })),
    rings = presses.map(() => [
      svg('circle', { class: 'cursor__ring-casing' }),
      svg('circle', { class: 'cursor__ring' }),
    ]),
    // The rings lie over the arrow: each is a whole circle.
    picture = svg('svg', { width: stage.width, height: stage.height }, hand, ...rings.flat()),
    element = el('div', 'layer', picture);

  /** How many frames in a row, up to a short while, the pointer is in sight from `frame` in one direction. */
  const run = (frame: number, step: 1 | -1) => {
    let count = 0;
    for (let at = frame; count < edged; at += step, count++) if (at >= 0 && at < pointer.length && !pointer[at]) break;
    return count;
  };

  return {
    element,
    draw(frame) {
      const at = pointer[frame];
      let dip = 0;
      presses.forEach((press, index) => {
        const age = frame - press.frame,
          alive = age >= 0 && age < RING.frames,
          part = clamp(age / RING.frames),
          // The ring is round the tip wherever that is.
          [x, y] = at ?? press.at;
        if (age >= 0 && age < quick) dip = Math.sin((Math.PI * (age + 2)) / (quick + 2));
        for (const circle of rings[index]!) {
          circle.style.visibility = alive ? 'visible' : 'hidden';
          circle.setAttribute('cx', String(x));
          circle.setAttribute('cy', String(y));
          circle.setAttribute('r', String(RING.from + RING.by * ease(part)));
          circle.style.opacity = String(1 - part ** 2);
        }
      });
      hand.style.visibility = at ? 'visible' : 'hidden';
      if (!at) return;
      hand.setAttribute('transform', `translate(${at[0]} ${at[1]}) scale(${1 - PRESSED_BY * dip})`);
      // Fades at the ends of a stretch in sight. The shot's own ends are cuts, where the hand is simply there.
      hand.style.opacity = String(Math.min(ease(run(frame, -1) / quick), ease(run(frame, 1) / quick)));
    },
  };
}
