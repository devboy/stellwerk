// Our own small signs for the functions panels mark without words. Each is drawn in a box of one unit around the origin.
import { el, path } from './svg.mjs';

const STROKED = {
  saw: 'M-0.5 0.35L0.4 -0.35L0.4 0.35',
  ramp: 'M-0.4 0.35L-0.4 -0.35L0.5 0.35',
  tri: 'M-0.5 0.35L0 -0.35L0.5 0.35',
  square: 'M-0.5 0.35L-0.5 -0.35L0 -0.35L0 0.35L0.5 0.35L0.5 -0.35',
  pulse: 'M-0.6 0.3L-0.25 0.3L-0.25 -0.3L0.25 -0.3L0.25 0.3L0.6 0.3',
  sine: 'M-0.5 0C-0.33 -0.55 -0.17 -0.55 0 0C0.17 0.55 0.33 0.55 0.5 0',
  steps: 'M-0.5 0.35L-0.5 0.05L-0.17 0.05L-0.17 -0.35L0.17 -0.35L0.17 -0.1L0.5 -0.1L0.5 0.35',
  random: 'M-0.5 0.2L-0.3 0.2L-0.3 -0.3L-0.05 -0.3L-0.05 0.35L0.2 0.35L0.2 -0.05L0.5 -0.05',
  exp: 'M-0.45 0.4C0.15 0.4 0.4 0.05 0.45 -0.4',
  lin: 'M-0.4 0.4L0.4 -0.4',
  glide: 'M-0.5 0.2C-0.2 0.45 0.1 0.2 0.35 -0.1M0.12 -0.14L0.37 -0.13L0.36 0.13',
  plug: 'M-0.45 0.4L0.45 -0.4',
};

const FILLED = {
  down: 'M-0.5 -0.4L0.5 -0.4L0 0.45Z',
  up: 'M-0.5 0.4L0.5 0.4L0 -0.45Z',
  right: 'M-0.4 -0.5L0.45 0L-0.4 0.5Z',
  left: 'M0.4 -0.5L-0.45 0L0.4 0.5Z',
};

/** How high each kind of peak of a two-peak filter stands: low, notch, band, high. */
const PEAKS = { L: -0.22, N: 0.3, B: -0.45, H: -0.34 };

function peaks(letters) {
  const feature = (letter, at) => `L${at - 0.17} 0.08L${at} ${0.08 + PEAKS[letter]}L${at + 0.17} 0.08`;
  return `M-0.55 0.08${feature(letters[0], -0.22)}${feature(letters[1], 0.22)}L0.55 0.08`;
}

/** A sign of `size` millimetres at this spot. `weight` is the line width of the stroked ones, in millimetres. */
export function icon(name, [x, y], { size = 2.4, color, weight = 0.4, rotate = 0 }) {
  const transform = `translate(${x} ${y})${rotate ? ` rotate(${rotate})` : ''} scale(${size})`;
  if (FILLED[name]) return el('g', { transform }, path(FILLED[name], { fill: color }));
  const shape = name.startsWith('peaks:') ? peaks(name.slice(6)) : STROKED[name];
  if (!shape) throw new Error(`Unknown icon: ${name}`);
  return el(
    'g',
    { transform },
    path(shape, {
      fill: 'none',
      stroke: color,
      'stroke-width': weight / size,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
}
