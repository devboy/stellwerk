import { reach } from '../model.mjs';
import { path } from '../svg.mjs';
import { random } from './random.mjs';

/** Coarse grit: angular chips of mixed size strewn over the given areas `[x, y, width, height]`, clear of the parts. */
export default function chips(plate, { color, areas, count = 320, seed = 7 }, keepouts) {
  const next = random(seed),
    placed = [],
    parts = [];
  const total = areas.reduce((sum, [, , width, height]) => sum + width * height, 0);
  for (const [left, top, width, height] of areas) {
    const wanted = Math.round((count * width * height) / total);
    for (let attempt = 0, made = 0; attempt < wanted * 25 && made < wanted; attempt += 1) {
      // Coarse towards the bottom of an area, fine towards its top.
      const x = left + next() * width,
        share = next(),
        y = top + share * height,
        r = 0.25 + share ** 2 * next() * 1.5;
      if (plate.parts.some(part => Math.hypot(x - part.x, y - part.y) < Math.max(...reach(part)) + r + 0.8)) continue;
      if (
        keepouts.texts.some(
          box => x + r + 0.7 > box.x0 && x - r - 0.7 < box.x1 && y + r + 0.7 > box.y0 && y - r - 0.7 < box.y1,
        )
      )
        continue;
      if (placed.some(([px, py, pr]) => Math.hypot(x - px, y - py) < r + pr + 0.25)) continue;
      placed.push([x, y, r]);
      made += 1;
      const turn = next() * Math.PI * 2,
        sides = next() < 0.6 ? 3 : 4;
      const corners = Array.from({ length: sides }, (_, index) => {
        const angle = turn + (index / sides) * Math.PI * 2 + (next() - 0.5) * 0.9,
          far = r * (0.75 + next() * 0.6);
        return `${x + Math.cos(angle) * far} ${y + Math.sin(angle) * far}`;
      });
      parts.push(path(`M${corners.join('L')}Z`, { fill: color, 'fill-opacity': 0.45 + Math.round(next() * 40) / 100 }));
    }
  }
  return parts.join('');
}
