import { circle } from '../svg.mjs';

/** Wide, faint rings that spread from one spot, mostly off the panel: our own ornament for large plain fields. */
export default function echoes(plate, { centre, color, radius = 55, step = 5, width = 0.5 }) {
  const rings = [];
  for (let r = step * 2; r <= radius; r += step)
    rings.push(circle(centre[0], centre[1], r, { fill: 'none', stroke: color, 'stroke-width': width }));
  return rings.join('');
}
