import { circle, path } from '../svg.mjs';
import { random } from './random.mjs';

/** A loose net of fine straight threads between knots, over the given areas `[x, y, width, height]`. */
export default function mesh(plate, { color, areas, cell = 8.5, seed = 5, opacity = 0.4 }) {
  const next = random(seed),
    parts = [];
  for (const [left, top, width, height] of areas) {
    const columns = Math.max(1, Math.round(width / cell)),
      rows = Math.max(1, Math.round(height / cell));
    const knots = Array.from({ length: rows + 1 }, (_, row) =>
      Array.from({ length: columns + 1 }, (_, column) => [
        left + ((column + (next() - 0.5) * 0.7) * width) / columns,
        top + ((row + (next() - 0.5) * 0.7) * height) / rows,
      ]),
    );
    const thread = ([x0, y0], [x1, y1]) => `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`;
    let threads = '';
    for (let row = 0; row <= rows; row += 1) {
      for (let column = 0; column <= columns; column += 1) {
        const knot = knots[row][column];
        if (column < columns) threads += thread(knot, knots[row][column + 1]);
        if (row < rows) threads += thread(knot, knots[row + 1][column]);
        if (column < columns && row < rows) {
          threads +=
            next() < 0.5
              ? thread(knot, knots[row + 1][column + 1])
              : thread(knots[row][column + 1], knots[row + 1][column]);
        }
        parts.push(circle(knot[0], knot[1], 0.25 + next() ** 3 * 0.6, { fill: color, 'fill-opacity': opacity }));
      }
    }
    parts.push(path(threads, { fill: 'none', stroke: color, 'stroke-width': 0.18, 'stroke-opacity': opacity }));
  }
  return parts.join('');
}
