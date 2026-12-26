import { path } from '../svg.mjs';
import { random } from './random.mjs';

/** Punched tape: rows of thick rounded dashes of uneven length in the given areas `[x, y, width, height]`. */
export default function dashes(plate, { color, areas, pitch = 2.4, width = 1, seed = 3, opacity = 0.85 }) {
  const next = random(seed);
  let marks = '';
  for (const [left, top, wide, high] of areas) {
    for (let y = top + width / 2; y <= top + high - width / 2; y += pitch) {
      let x = left + next() * 3;
      while (x < left + wide) {
        const length = Math.min(left + wide - x, next() ** 2 * 5);
        marks += `M${x.toFixed(2)} ${y.toFixed(2)}h${length.toFixed(2)}`;
        x += length + width + 1 + next() * 3.5;
      }
    }
  }
  return path(marks, {
    fill: 'none',
    stroke: color,
    'stroke-width': width,
    'stroke-linecap': 'round',
    'stroke-opacity': opacity,
  });
}
