import { reach } from '../model.mjs';
import { circle, path } from '../svg.mjs';
import { random } from './random.mjs';

/** A meteor shower: short parallel streaks falling across the whole panel, each with a bright head, clear of the parts. */
export default function shower(plate, { color, count = 80, angle = 118, seed = 5 }, keepouts) {
  const next = random(seed),
    fall = (angle * Math.PI) / 180,
    dx = Math.sin(fall),
    dy = -Math.cos(fall),
    placed = [];
  const free = (x, y) =>
    plate.parts.every(part => Math.hypot(x - part.x, y - part.y) > Math.max(...reach(part)) + 1.6) &&
    keepouts.texts.every(box => x < box.x0 - 1 || x > box.x1 + 1 || y < box.y0 - 1 || y > box.y1 + 1);
  const parts = [];
  for (let attempt = 0; attempt < count * 30 && placed.length < count; attempt += 1) {
    const length = 2.5 + next() ** 2 * 11,
      x = next() * plate.width,
      y = next() * plate.height;
    const headX = x + dx * length,
      headY = y + dy * length,
      width = 0.22 + next() * 0.34;
    if (headX < 1 || headX > plate.width - 1 || headY < 1 || headY > plate.height - 1) continue;
    if (![0, 0.25, 0.5, 0.75, 1].every(share => free(x + dx * length * share, y + dy * length * share))) continue;
    if (placed.some(([px, py]) => Math.hypot(x - px, y - py) < 6)) continue;
    placed.push([x, y]);
    parts.push(
      path(`M${x} ${y}L${headX - dy * width} ${headY + dx * width}L${headX + dy * width} ${headY - dx * width}Z`, {
        fill: color,
        'fill-opacity': 0.5,
      }),
    );
    parts.push(circle(headX, headY, width, { fill: color }));
  }
  return parts.join('');
}
