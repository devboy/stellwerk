import { path } from '../svg.mjs';
import { random } from './random.mjs';

/**
 * Fine streamlines of air over the whole plate, turning round the `eyes` `[x, y, strength, size]`: the sign of the
 * strength says which way an eye turns.
 */
export default function wind(plate, { color, eyes, seed = 5, lines = 150, width = 0.22 }) {
  const next = random(seed);
  const flow = (x, y) => {
    let u = 0.55,
      v = 0.12 * Math.sin(x / 11);
    for (const [ex, ey, strength, size] of eyes) {
      const dx = x - ex,
        dy = y - ey,
        far = Math.hypot(dx, dy) || 1,
        pull = strength / (1 + (far / size) ** 2);
      u += (-dy / far) * pull - (dx / far) * Math.abs(pull) * 0.12;
      v += (dx / far) * pull - (dy / far) * Math.abs(pull) * 0.12;
    }
    const speed = Math.hypot(u, v) || 1;
    return [u / speed, v / speed];
  };
  let strokes = '';
  for (let line = 0; line < lines; line += 1) {
    let x = next() * plate.width,
      y = next() * plate.height;
    const steps = 14 + Math.floor(next() * 30);
    let d = `M${x.toFixed(2)} ${y.toFixed(2)}`;
    for (let step = 0; step < steps; step += 1) {
      const [u, v] = flow(x, y);
      const [mu, mv] = flow(x + u * 0.45, y + v * 0.45);
      x += mu * 0.9;
      y += mv * 0.9;
      d += `L${x.toFixed(2)} ${y.toFixed(2)}`;
    }
    strokes += d;
  }
  return path(strokes, {
    fill: 'none',
    stroke: color,
    'stroke-width': width,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
}
