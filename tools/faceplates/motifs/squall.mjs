import { path } from '../svg.mjs';
import { random } from './random.mjs';

/** Rain behind a row of jacks: upright drops, pointed at the top and round below, strewn evenly over the panel. */
export default function squall(plate, { color, opacity = 0.4, seed = 7, cell = 7, size = 1.3 }) {
  const next = random(seed),
    { width, height } = plate;
  let drops = '';
  for (let row = 0; row * cell < height; row += 1) {
    for (let x = ((row % 2) * cell) / 2; x < width + cell; x += cell) {
      const r = size * (0.45 + next() * 0.55),
        left = x + (next() - 0.5) * cell * 0.6,
        y = row * cell + next() * cell * 0.7;
      drops +=
        `M${left.toFixed(2)} ${y.toFixed(2)}q${(r * 1.1).toFixed(2)} ${(r * 1.9).toFixed(2)} ${r.toFixed(2)} ${(r * 2.4).toFixed(2)}` +
        `a${r.toFixed(2)} ${r.toFixed(2)} 0 1 1 ${(-r * 2).toFixed(2)} 0q${(-r * 0.1).toFixed(2)} ${(-r * 0.5).toFixed(2)} ${r.toFixed(2)} ${(-r * 2.4).toFixed(2)}Z`;
    }
  }
  return path(drops, { fill: color, 'fill-opacity': opacity });
}
