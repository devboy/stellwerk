// The metal that jacks, toggles and knobs share: nuts, knurls and the shadow under them.
import { METAL } from './style.mjs';
import { around, circle, path, spots } from './svg.mjs';

/** The soft shadow of something this wide and tall, falling down and to the right. */
export const shadow = (x, y, r, height = 1) =>
  circle(x + r * 0.08 * height, y + r * 0.16 * height, r * (1.08 + 0.08 * height), { fill: 'url(#shadow)' });

/** Short radial ridges around a circle, each with a lit and a shaded flank. */
export function knurl(x, y, inner, outer, count) {
  let light = '',
    dark = '';
  for (let index = 0; index < count; index += 1) {
    const angle = (index / count) * 360,
      half = 90 / count;
    light += `M${spots([around([x, y], inner, angle), around([x, y], outer, angle)])}`;
    dark += `M${spots([around([x, y], inner, angle + half * 2), around([x, y], outer, angle + half * 2)])}`;
  }
  const width = (outer * 1.9) / count;
  return (
    path(light, { stroke: '#fff', 'stroke-opacity': 0.28, 'stroke-width': width }) +
    path(dark, { stroke: '#000', 'stroke-opacity': 0.45, 'stroke-width': width })
  );
}

/** A six-sided nut, flats lit from above, with the sleeve and bore of its jack. */
export function hexNut(x, y, r, turned) {
  const corners = Array.from({ length: 6 }, (_, index) => around([x, y], r, index * 60 + turned));
  return (
    path(`M${spots(corners)}Z`, {
      fill: 'url(#nickel)',
      stroke: '#35383b',
      'stroke-width': 0.2,
      'stroke-linejoin': 'round',
    }) +
    circle(x, y, r * 0.8, { fill: 'url(#nickel-inner)', stroke: METAL.edge, 'stroke-width': 0.14 }) +
    circle(x, y, r * 0.68, { fill: 'url(#nickel)', stroke: METAL.edge, 'stroke-width': 0.14 })
  );
}

/** The colour a nut is finished in, over its metal so that the light on it still shows. */
export const finished = (outline, color) => (color ? path(outline, { fill: color, 'fill-opacity': 0.88 }) : '');
export const disc = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
