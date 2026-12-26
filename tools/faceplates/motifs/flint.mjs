import { circle, path } from '../svg.mjs';
import { random } from './random.mjs';

const stroke = (d, color, width) =>
  path(d, { fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linecap': 'round' });

/** Short strokes, all leaning the same way, on a jittered grid that fills `area` ([x, y, width, height]). */
function hatch({ area: [x, y, w, h], step = 2.4, length = 1.8, angle = 60, width = 0.35 }, color, next) {
  const rad = (angle * Math.PI) / 180,
    dx = Math.cos(rad),
    dy = -Math.sin(rad);
  let d = '';
  for (let row = 0; (row + 0.5) * step <= h; row += 1) {
    for (let column = 0; (column + 0.5) * step <= w; column += 1) {
      const half = length * (0.25 + next() * 0.4);
      const cx = x + (column + 0.5 + (row % 2) * 0.35) * step + (next() - 0.5) * 0.4,
        cy = y + (row + 0.5) * step + (next() - 0.5) * 0.4;
      d += `M${cx - dx * half} ${cy - dy * half}L${cx + dx * half} ${cy + dy * half}`;
    }
  }
  return stroke(d, color, width);
}

/** Small three-stroke sparks of unequal size, scattered over `area` without touching. */
function sparks({ area: [x, y, w, h], count = 6, size = 1.6, width = 0.35 }, color, next) {
  const placed = [];
  let d = '';
  for (let attempt = 0; attempt < count * 20 && placed.length < count; attempt += 1) {
    const cx = x + next() * w,
      cy = y + next() * h,
      r = size * (0.45 + next() * 0.55),
      turn = next() * Math.PI;
    if (placed.some(([px, py, pr]) => Math.hypot(cx - px, cy - py) < r + pr + 0.4)) continue;
    placed.push([cx, cy, r]);
    for (let arm = 0; arm < 3; arm += 1) {
      const a = turn + (arm * Math.PI) / 3,
        reach = arm ? r * 0.55 : r;
      d += `M${cx - Math.cos(a) * reach} ${cy - Math.sin(a) * reach}L${cx + Math.cos(a) * reach} ${cy + Math.sin(a) * reach}`;
    }
  }
  return stroke(d, color, width);
}

/** A straight-edged run through `points`, broken into pieces of unequal length. */
function broken({ points, width = 0.55, gap = 0.9 }, color, next) {
  let d = '';
  points.slice(1).forEach(([x1, y1], index) => {
    const [x0, y0] = points[index],
      whole = Math.hypot(x1 - x0, y1 - y0);
    for (let at = 0; at < whole;) {
      const end = Math.min(whole, at + 0.6 + next() * 3.4);
      d += `M${x0 + ((x1 - x0) * at) / whole} ${y0 + ((y1 - y0) * at) / whole}L${x0 + ((x1 - x0) * end) / whole} ${y0 + ((y1 - y0) * end) / whole}`;
      at = end + gap;
    }
  });
  return stroke(d, color, width);
}

/** A loose grid of points, some left out. */
function grid({ area: [x, y, w, h], step = 1.8, r = 0.3, keep = 0.7 }, color, next) {
  let dots = '';
  for (let row = 0; row * step <= h; row += 1) {
    for (let column = 0; column * step <= w; column += 1)
      if (next() < keep) dots += circle(x + column * step, y + row * step, r, { fill: color });
  }
  return dots;
}

const PIECES = { hatch, sparks, broken, grid };

/** Flint: strokes, sparks, broken runs and loose grids, placed piece by piece. */
export default function flint(plate, { pieces, seed = 5 }) {
  const next = random(seed);
  return pieces.map(piece => PIECES[piece.kind](piece, piece.color, next)).join('');
}
