import { path } from '../svg.mjs';

/** Fish scales: overlapping half rings row on row, between `top` and `bottom`. */
export default function lattice(plate, { color, side = 4.6, top = 0, bottom = plate.height }) {
  const r = side / 2;
  let arcs = '';
  for (let row = 0; top + r + row * r <= bottom; row += 1) {
    for (let x = row % 2 ? -r : 0; x < plate.width; x += side) {
      const y = (top + r + row * r).toFixed(2);
      for (const radius of [r, r * 0.55])
        arcs += `M${(x + r - radius).toFixed(2)} ${y}a${radius.toFixed(2)} ${radius.toFixed(2)} 0 0 1 ${(radius * 2).toFixed(2)} 0`;
    }
  }
  return path(arcs, { fill: 'none', stroke: color, 'stroke-width': 0.22 });
}
