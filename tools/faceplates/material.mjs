// The faceplate as a physical thing: aluminium with its finish, lit from the upper left, with cut edges and mounting
// holes. All grain is computed noise, so no drawing contains a piece of a photograph.
import { createRequire } from 'node:module';
import { circle, el, rect } from './svg.mjs';

const { Resvg } = createRequire(new URL('../../web/package.json', import.meta.url))('@resvg/resvg-js');

/**
 * How each surface breaks up light: noise frequencies across and down in cycles per millimetre, how strongly its light
 * and dark specks show, and how much it mirrors the room.
 */
export const FINISHES = {
  // Fine lines along the length of the extrusion, as on bare or clear-anodised aluminium.
  brushed: { across: 0.15, down: 4.5, light: 0.07, dark: 0.028, gloss: 0.6, tile: 128 },
  // Bead-blasted and anodised: an even, very fine grain.
  anodised: { across: 3, down: 3, light: 0.05, dark: 0.07, gloss: 0.4, tile: 32 },
  // Powder coat: a coarser, visible texture, matte.
  powder: { across: 1.8, down: 1.8, light: 0.085, dark: 0.13, gloss: 0.12, tile: 32 },
  // Painted or glossy anodised: nearly smooth, with a soft mirror.
  satin: { across: 4, down: 4, light: 0.025, dark: 0.03, gloss: 0.9, tile: 32 },
};

/** The noise repeats: every `tile` millimetres across, so far for brushed that its streaks do not show it. */
const TILE_HEIGHT_MM = 32;
const CSS_PX_PER_MM = 96 / 25.4;
// The sharpness of a close copy. The noise is computed once at it and sampled for any other.
const GRAIN_PX_PER_MM = 16;
const tiles = new Map();

const kept = (key, make) => {
  let found = tiles.get(key);
  if (!found) {
    found = make();
    tiles.set(key, found);
  }
  return found;
};

/** How opaque the specks of one shade are on each pixel of a tile: noise where it rises above (or below) its middle. */
function specks({ across, down, tile: width }, shade, strength) {
  return kept(`${across}:${down}:${width}:${shade}:${strength}`, () => {
    const sign = shade ? 1 : -1,
      gain = strength * 2.4,
      height = TILE_HEIGHT_MM;
    const svg = el(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        width: `${width}mm`,
        height: `${height}mm`,
        viewBox: `0 0 ${width} ${height}`,
      },
      [
        el(
          'filter',
          { id: 'noise', x: 0, y: 0, width: '100%', height: '100%', 'color-interpolation-filters': 'sRGB' },
          [
            el('feTurbulence', {
              type: 'fractalNoise',
              baseFrequency: `${across} ${down}`,
              numOctaves: 2,
              seed: 7,
              stitchTiles: 'stitch',
            }),
            el('feColorMatrix', {
              type: 'matrix',
              values: `0 0 0 0 ${shade} 0 0 0 0 ${shade} 0 0 0 0 ${shade} ${sign * gain} 0 0 0 ${-sign * gain * 0.5}`,
            }),
          ],
        ),
        rect(0, 0, width, height, { filter: 'url(#noise)' }),
      ],
    );
    const image = new Resvg(svg, { fitTo: { mode: 'zoom', value: GRAIN_PX_PER_MM / CSS_PX_PER_MM } }).render(),
      pixels = image.pixels;
    const alpha = new Float32Array(image.width * image.height);
    for (let index = 0; index < alpha.length; index += 1) alpha[index] = pixels[index * 4 + 3] / 255;
    return { width: image.width, height: image.height, alpha };
  });
}

/** One tile of painted and finished aluminium, RGB. */
function tile(color, finish, lift) {
  const { light, dark } = FINISHES[finish];
  return kept(`${color}:${finish}`, () => {
    const bright = specks(FINISHES[finish], 1, light),
      shaded = specks(FINISHES[finish], 0, dark);
    const value = Number.parseInt(color.slice(1), 16),
      paint = [value >> 16, (value >> 8) & 255, value & 255];
    const rgb = Buffer.alloc(bright.alpha.length * 3);
    for (let pixel = 0, at = 0; pixel < bright.alpha.length; pixel += 1) {
      const up = bright.alpha[pixel] * lift,
        keep = 1 - shaded.alpha[pixel];
      for (let channel = 0; channel < 3; channel += 1, at += 1)
        rgb[at] = Math.round((paint[channel] + (255 - paint[channel]) * up) * keep);
    }
    return { width: bright.width, height: bright.height, rgb };
  });
}

/** What brightens a light panel would turn a black one grey, so light adds less the darker the paint is. */
function lifted(color) {
  const value = Number.parseInt(color.slice(1), 16);
  const lightness = (0.299 * (value >> 16) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)) / 255;
  return Math.max(0.3, Math.min(1, lightness * 2.2));
}

/**
 * The bare plate of this many pixels, RGB: what everything else is laid over. Its grain is made once for each paint and
 * finish and repeats, for noise over every plate would cost many times all the rest of a drawing.
 */
export function plateMaterial({ id, panel }, pxPerMm, width, height) {
  if (!FINISHES[panel.finish]) throw new Error(`${id}: no finish called ${panel.finish}`);
  const source = tile(panel.color, panel.finish, lifted(panel.color));
  const out = Buffer.allocUnsafe(width * height * 3),
    row = width * 3,
    step = source.width * 3,
    scale = GRAIN_PX_PER_MM / pxPerMm;
  // At the tile's own sharpness, give or take a hair, whole runs are copied; else the nearest pixel of the tile.
  if (Math.abs(scale - 1) < 0.02) {
    for (let y = 0; y < height; y += 1) {
      const from = (y % source.height) * step;
      for (let x = 0; x < row; x += step) source.rgb.copy(out, y * row + x, from, from + Math.min(step, row - x));
    }
    return out;
  }
  const columns = Int32Array.from({ length: width }, (_, x) => (Math.floor(x * scale) % source.width) * 3);
  for (let y = 0, to = 0; y < height; y += 1) {
    const from = (Math.floor(y * scale) % source.height) * step;
    for (let x = 0; x < width; x += 1, to += 3) {
      const at = from + columns[x];
      out[to] = source.rgb[at];
      out[to + 1] = source.rgb[at + 1];
      out[to + 2] = source.rgb[at + 2];
    }
  }
  return out;
}

const gradient = (id, stops, direction) =>
  el(
    'linearGradient',
    { id, ...direction },
    stops.map(([offset, color, opacity]) => el('stop', { offset, 'stop-color': color, 'stop-opacity': opacity })),
  );

/** What lies on the material and under the print: the light of the room and the cut edges. */
export function plateLight(plate) {
  const { width, height } = plate,
    finish = FINISHES[plate.panel.finish];
  const gloss = finish.gloss * lifted(plate.panel.color);
  return [
    el('defs', {}, [
      gradient(
        'room',
        [
          [0, '#fff', 0.1 * gloss],
          [0.24, '#fff', 0],
          [0.46, '#fff', 0.07 * gloss],
          [0.7, '#fff', 0],
          [1, '#fff', 0.04 * gloss],
        ],
        { x1: '0', y1: '0', x2: '0.9', y2: '0.55' },
      ),
    ]),
    rect(0, 0, width, height, { fill: 'url(#room)' }),
    // A chamfer catches the light above and to the left and falls into shade on the other two sides.
    el('path', {
      d: `M0.2 ${height - 0.2}V0.2H${width - 0.2}`,
      fill: 'none',
      stroke: '#fff',
      'stroke-opacity': 0.34,
      'stroke-width': 0.35,
    }),
    el('path', {
      d: `M0.2 ${height - 0.2}H${width - 0.2}V0.2`,
      fill: 'none',
      stroke: '#000',
      'stroke-opacity': 0.45,
      'stroke-width': 0.4,
    }),
  ].join('');
}

/**
 * The flecks of a textured paint in one colour, for an area that is printed with it. A repeating tile of seeded dots;
 * returns its definition and what to fill with.
 */
export function flecks(color) {
  const id = `fleck-${color.slice(1)}`,
    side = 9;
  let state = 17,
    dots = '';
  const next = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  for (let index = 0; index < 260; index += 1)
    dots += circle(0.2 + next() * (side - 0.4), 0.2 + next() * (side - 0.4), 0.05 + next() * 0.11, {
      fill: color,
      'fill-opacity': Math.round((0.35 + next() * 0.65) * 100) / 100,
    });
  return {
    definition: el('pattern', { id, width: side, height: side, patternUnits: 'userSpaceOnUse' }, dots),
    fill: `url(#${id})`,
  };
}

/** Half the length of each sort of slot. */
const SLOT_HALF_MM = { slot: 3, oval: 2.2 };

/** Half the width of a mounting notch that is open to the edge of the panel. */
const NOTCH_HALF_MM = 1.8;

/** A notch from the upper or lower edge, whichever is nearer, round at its inner end. */
function notch({ x, y }, height) {
  const r = NOTCH_HALF_MM,
    upper = y < height / 2,
    edge = upper ? 0 : height,
    // Its inner end is the hole's lower edge and catches the light above, and is in shade below.
    turn = upper ? 0 : 1;
  const end = `A${r} ${r} 0 0 ${turn} ${x + r} ${y}`;
  return (
    el('path', { d: `M${x - r} ${edge}V${y}${end}V${edge}Z`, fill: '#0a0b0c' }) +
    el('path', {
      d: `M${x - r} ${y}${end}`,
      fill: 'none',
      stroke: upper ? '#fff' : '#000',
      'stroke-opacity': upper ? 0.45 : 0.55,
      'stroke-width': 0.3,
    })
  );
}

/** A mounting hole or slot seen through: the dark behind it, shaded under its upper edge, lit on its lower one. */
export function drawScrewHole({ x, y }, style = 'slot', height) {
  if (style === 'notch') return notch({ x, y }, height);
  if (style === 'hole') {
    return (
      circle(x, y, 1.75, { fill: '#08090a' }) +
      el('path', {
        d: `M${x - 1.75} ${y}A1.75 1.75 0 0 0 ${x + 1.75} ${y}`,
        fill: 'none',
        stroke: '#fff',
        'stroke-opacity': 0.4,
        'stroke-width': 0.3,
      })
    );
  }
  const half = SLOT_HALF_MM[style];
  return (
    rect(x - half, y - 1.6, half * 2, 3.2, { rx: 1.6, fill: '#0a0b0c' }) +
    rect(x - half + 0.5, y - 0.3, half * 2 - 1, 1.6, { rx: 0.8, fill: '#26282a' }) +
    el('path', {
      d: `M${x - half} ${y}A1.6 1.6 0 0 0 ${x - half + 1.6} ${y + 1.6}H${x + half - 1.6}A1.6 1.6 0 0 0 ${x + half} ${y}`,
      fill: 'none',
      stroke: '#fff',
      'stroke-opacity': 0.5,
      'stroke-width': 0.3,
    }) +
    el('path', {
      d: `M${x - half} ${y}A1.6 1.6 0 0 1 ${x - half + 1.6} ${y - 1.6}H${x + half - 1.6}A1.6 1.6 0 0 1 ${x + half} ${y}`,
      fill: 'none',
      stroke: '#000',
      'stroke-opacity': 0.55,
      'stroke-width': 0.35,
    })
  );
}
