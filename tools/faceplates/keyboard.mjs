// A row of piano keys, seen from above.
import { EBONY, IVORY, pianoKeys } from '../../web/src/hardware/pianoKeys.ts';
import { BORE } from './style.mjs';
import { rect } from './svg.mjs';

/** The dark well under the keys, seen between them. */
export const drawKeyWell = ({ x, y, widthMm, whiteMm }) =>
  rect(x - 0.6, y - 0.6, widthMm + 1.2, whiteMm + 1.2, { rx: 0.6, fill: BORE });

export function drawKeyboard(keyboard) {
  const { whiteColor = IVORY, blackColor = EBONY } = keyboard;
  const key = ({ black, x, y, width, length }) => {
    const left = x - width / 2,
      // The top of a black key is narrower than its foot and ends before it.
      [side, front] = black ? [width * 0.13, width * 0.3] : [0, 0];
    return black
      ? [
          rect(left + 0.5, y, width + 0.7, length + 0.9, { rx: 0.8, fill: '#000', 'fill-opacity': 0.28 }),
          rect(left, y, width, length, { rx: 0.8, fill: blackColor }),
          rect(left, y, width, length, { rx: 0.8, fill: '#000', 'fill-opacity': 0.35 }),
          rect(left + side, y, width - side * 2, length - front, { rx: 0.8, fill: blackColor }),
          rect(left + side, y, width - side * 2, length - front, {
            rx: 0.8,
            fill: 'url(#relief)',
            'fill-opacity': 0.45,
          }),
        ].join('')
      : [
          rect(left, y, width, length, { rx: 0.7, fill: whiteColor }),
          rect(left, y, width, length, { rx: 0.7, fill: 'url(#relief)', 'fill-opacity': 0.25 }),
        ].join('');
  };
  return drawKeyWell(keyboard) + pianoKeys(keyboard).map(key).join('');
}
