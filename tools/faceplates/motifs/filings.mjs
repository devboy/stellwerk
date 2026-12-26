import { path } from '../svg.mjs';
import { random } from './random.mjs';

/**
 * Iron filings between two `poles` `[x, y]`: short needles, each lying along the field, thick near the poles and thin far
 * off, down to `bottom`.
 */
export default function filings(plate, { color, poles: [north, south], bottom, seed = 11, step = 2.1 }) {
  const next = random(seed);
  const heavy = [],
    light = [];
  for (let row = step / 2; row < bottom; row += step * 0.87) {
    for (let column = ((Math.round(row / step) % 2) * step) / 2; column < plate.width; column += step) {
      const x = column + (next() - 0.5) * step * 0.7,
        y = row + (next() - 0.5) * step * 0.7;
      let u = 0,
        v = 0;
      for (const [[px, py], charge] of [
        [north, 1],
        [south, -1],
      ]) {
        const dx = x - px,
          dy = y - py,
          square = dx * dx + dy * dy + 4;
        u += (charge * dx) / square ** 1.5;
        v += (charge * dy) / square ** 1.5;
      }
      const strength = Math.hypot(u, v) || 1,
        near = Math.min(Math.hypot(x - north[0], y - north[1]), Math.hypot(x - south[0], y - south[1]));
      if (near < 3 || next() < Math.min(0.55, near / 90)) continue;
      const half = 0.45 + next() * 0.55 + Math.max(0, 0.6 - near / 50);
      (near < 24 ? heavy : light).push(
        `M${(x - (u / strength) * half).toFixed(2)} ${(y - (v / strength) * half).toFixed(2)}L${(x + (u / strength) * half).toFixed(2)} ${(y + (v / strength) * half).toFixed(2)}`,
      );
    }
  }
  const stroke = (d, width, opacity) =>
    path(d.join(''), {
      fill: 'none',
      stroke: color,
      'stroke-width': width,
      'stroke-opacity': opacity,
      'stroke-linecap': 'round',
    });
  return stroke(heavy, 0.3, 0.85) + stroke(light, 0.2, 0.6);
}
