import { path } from '../svg.mjs';

/** Level lines of water: stacked sine strokes over the given areas `[x, y, width, height]`, each shifted from the last. */
export default function waves(plate, { color, areas, pitch = 2.2, length = 9, swell = 0.8, width = 0.3, opacity = 1 }) {
  let lines = '';
  for (const [left, top, wide, high] of areas) {
    for (let row = 0, y = top + swell; y <= top + high - swell; row += 1, y = top + swell + row * pitch) {
      for (let step = 0; step <= wide * 2; step += 1) {
        const x = left + step / 2;
        lines += `${step ? 'L' : 'M'}${x.toFixed(2)} ${(y + Math.sin((x / length + row * 0.17) * Math.PI * 2) * swell).toFixed(2)}`;
      }
    }
  }
  return path(lines, {
    fill: 'none',
    stroke: color,
    'stroke-width': width,
    'stroke-opacity': opacity,
    'stroke-linecap': 'round',
  });
}
