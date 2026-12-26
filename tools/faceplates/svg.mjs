/** The few SVG elements the faceplate drawing needs, as strings. Lengths are panel millimetres. */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

const number = value => (Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000));

/** An element with its attributes; `undefined` and `false` ones are left out. */
export function el(name, attributes = {}, children) {
  let tag = `<${name}`;
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    if (value === true) throw new TypeError(`<${name}> needs a value for ${key}, not true`);
    tag += ` ${key}="${typeof value === 'number' ? number(value) : String(value).replace(/[&<>"]/g, c => ESCAPES[c])}"`;
  }
  return children === undefined
    ? `${tag}/>`
    : `${tag}>${Array.isArray(children) ? children.join('') : children}</${name}>`;
}

export const circle = (cx, cy, r, attributes) => el('circle', { cx, cy, r, ...attributes });
export const rect = (x, y, width, height, attributes) => el('rect', { x, y, width, height, ...attributes });
export const path = (d, attributes) => el('path', { d, ...attributes });
export const group = (children, attributes) => el('g', attributes, children);

/** The corners of a path, for after its `M`, unrounded. */
export const spots = points => points.map(spot => spot.join(' ')).join('L');

export const line = points => points.map(([x, y], index) => `${index ? 'L' : 'M'}${number(x)} ${number(y)}`).join('');

/** A polyline whose corners are rounded by up to `radius`. */
export function rounded(points, radius) {
  if (!radius || points.length < 3) return line(points);
  const toward = ([x, y], [tx, ty]) => {
    const distance = Math.hypot(tx - x, ty - y),
      share = Math.min(radius, distance / 2) / (distance || 1);
    return [x + (tx - x) * share, y + (ty - y) * share];
  };
  let d = `M${points[0].map(number).join(' ')}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const corner = points[index],
      before = toward(corner, points[index - 1]),
      after = toward(corner, points[index + 1]);
    d += `L${before.map(number).join(' ')}Q${corner.map(number).join(' ')} ${after.map(number).join(' ')}`;
  }
  return `${d}L${points.at(-1).map(number).join(' ')}`;
}

/** A closed outline whose corners are rounded by up to `radius`. */
export function closed(points, radius) {
  if (!radius) return `${line(points)}Z`;
  const toward = ([x, y], [tx, ty]) => {
    const distance = Math.hypot(tx - x, ty - y),
      share = Math.min(radius, distance / 2) / (distance || 1);
    return [x + (tx - x) * share, y + (ty - y) * share];
  };
  const corners = points.map((corner, index) => ({
    corner,
    before: toward(corner, points.at(index - 1)),
    after: toward(corner, points[(index + 1) % points.length]),
  }));
  return `M${corners.at(-1).after.map(number).join(' ')}${corners.map(({ corner, before, after }) => `L${before.map(number).join(' ')}Q${corner.map(number).join(' ')} ${after.map(number).join(' ')}`).join('')}Z`;
}

/** The point at this distance and clock angle (0 up, clockwise) from a centre. */
export function around([cx, cy], radius, degrees) {
  const angle = (degrees * Math.PI) / 180;
  return [cx + Math.sin(angle) * radius, cy - Math.cos(angle) * radius];
}

export function arc(centre, radius, from, to) {
  const [x0, y0] = around(centre, radius, from),
    [x1, y1] = around(centre, radius, to);
  return `M${number(x0)} ${number(y0)}A${number(radius)} ${number(radius)} 0 ${Math.abs(to - from) > 180 ? 1 : 0} ${to > from ? 1 : 0} ${number(x1)} ${number(y1)}`;
}

export function document(width, height, children) {
  return el(
    'svg',
    {
      xmlns: 'http://www.w3.org/2000/svg',
      width: `${number(width)}mm`,
      height: `${number(height)}mm`,
      viewBox: `0 0 ${number(width)} ${number(height)}`,
    },
    children,
  );
}
