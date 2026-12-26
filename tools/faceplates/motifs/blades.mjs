import { path } from '../svg.mjs';

const spots = points => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;

/**
 * A wild family of hard white wedges. A blade `[x1, y1, x2, y2, from, to, teeth]` runs from one point to another, wide
 * `from` millimetres at its start and `to` at its end, cut aslant at both, with saw teeth along one flank (the other one
 * where `teeth` is negative). A comb `[x, y, width, height, count, slant]` is a row of leaning slats.
 */
export default function blades(plate, { color, blades: cuts = [], combs = [] }) {
  const wedges = cuts.map(([x1, y1, x2, y2, from, to, teeth = 0]) => {
    const length = Math.hypot(x2 - x1, y2 - y1),
      along = [(x2 - x1) / length, (y2 - y1) / length],
      across = [-along[1], along[0]];
    const at = (share, side) => {
      const half = (from + (to - from) * Math.min(1, Math.max(0, share))) / 2;
      return [
        x1 + along[0] * length * share + across[0] * half * side,
        y1 + along[1] * length * share + across[1] * half * side,
      ];
    };
    const flank = side => {
      if (!teeth || Math.sign(teeth) !== side) return [at(0.04 * side, side), at(1 - 0.05 * side, side)];
      const count = Math.abs(teeth),
        points = [at(0, side)];
      for (let tooth = 0; tooth < count; tooth += 1) {
        const [x, y] = at((tooth + 0.78) / count, side * 2.1);
        points.push([x, y], at((tooth + 1) / count, side * 0.55));
      }
      return points;
    };
    return spots([...flank(1), ...flank(-1).reverse()]);
  });
  const slats = combs.flatMap(([x, y, width, height, count, slant = 1.5]) =>
    Array.from({ length: count }, (_, index) => {
      const step = width / count,
        left = x + index * step,
        tall = height * (1 - (0.5 * index) / count);
      return spots([
        [left + slant, y + height - tall],
        [left + slant + step * 0.75, y + height - tall],
        [left + step * 0.45, y + height],
        [left, y + height],
      ]);
    }),
  );
  return path([...wedges, ...slats].join(''), { fill: color });
}
