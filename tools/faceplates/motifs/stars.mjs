import { reach } from '../model.mjs';
import { path } from '../svg.mjs';
import { random } from './random.mjs';

/** Four-pointed stars of mixed size in the given areas `[x, y, width, height]`, clear of the parts and each other. */
export default function stars(plate, { color, areas, count = 40, largest = 2.2, seed = 9 }, keepouts) {
  const next = random(seed),
    placed = [];
  let marks = '';
  for (let attempt = 0; attempt < count * 40 && placed.length < count; attempt += 1) {
    const [left, top, width, height] = areas[attempt % areas.length];
    const r = 0.5 + next() ** 2 * (largest - 0.5),
      x = left + next() * width,
      y = top + next() * height;
    if (plate.parts.some(part => Math.hypot(x - part.x, y - part.y) < Math.max(...reach(part)) + r + 0.4)) continue;
    if (
      keepouts.texts.some(
        box => x + r > box.x0 - 0.7 && x - r < box.x1 + 0.7 && y + r > box.y0 - 0.7 && y - r < box.y1 + 0.7,
      )
    )
      continue;
    if (placed.some(([px, py, pr]) => Math.hypot(x - px, y - py) < r + pr + 0.6)) continue;
    placed.push([x, y, r]);
    marks += `M${x.toFixed(2)} ${(y - r).toFixed(2)}Q${x} ${y} ${(x + r).toFixed(2)} ${y}Q${x} ${y} ${x} ${(y + r).toFixed(2)}Q${x} ${y} ${(x - r).toFixed(2)} ${y}Q${x} ${y} ${x} ${(y - r).toFixed(2)}Z`;
  }
  return path(marks, { fill: color });
}
