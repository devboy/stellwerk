// Sheets to judge drawings by: pictures side by side at one size, a photograph fitted to the panel as the app fits it,
// optionally only a region of each and under a millimetre grid to read positions and sizes from.
import { readFile } from 'node:fs/promises';
import { render } from './render.mjs';
import { document, el, path, rect } from './svg.mjs';

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };

async function dataURL(file) {
  return `data:${TYPES[file.split('.').pop()]};base64,${(await readFile(file)).toString('base64')}`;
}

/** Lines in panel millimetres over the region: every `step`, stronger and numbered every fifth. */
function grid({ x, y, width, height }, step, size) {
  const marks = [],
    strong = step * 5,
    ink = '#ff2bd6';
  for (let index = Math.ceil(x / step); index * step <= x + width; index += 1) {
    const at = index * step;
    marks.push(
      path(`M${at} ${y}v${height}`, {
        stroke: ink,
        'stroke-width': size * (index % 5 ? 0.06 : 0.14),
        'stroke-opacity': index % 5 ? 0.55 : 0.9,
      }),
    );
  }
  for (let index = Math.ceil(y / step); index * step <= y + height; index += 1) {
    marks.push(
      path(`M${x} ${index * step}h${width}`, {
        stroke: ink,
        'stroke-width': size * (index % 5 ? 0.06 : 0.14),
        'stroke-opacity': index % 5 ? 0.55 : 0.9,
      }),
    );
  }
  const number = (value, at) =>
    el(
      'text',
      {
        ...at,
        'font-size': size * 1.5,
        'font-family': 'sans-serif',
        fill: ink,
        stroke: '#fff',
        'stroke-width': size * 0.25,
        'paint-order': 'stroke',
      },
      String(value),
    );
  for (let at = Math.ceil(x / strong) * strong; at <= x + width; at += strong)
    marks.push(number(at, { x: at + size * 0.2, y: y + size * 1.6 }));
  for (let at = Math.ceil(y / strong) * strong; at <= y + height; at += strong)
    marks.push(number(at, { x: x + size * 0.2, y: at - size * 0.2 }));
  return marks.join('');
}

/**
 * Writes `out` with the panels `{ file, width, height }` (millimetres) next to each other. `region` keeps only that part
 * of each panel; `step` lays a grid of that spacing over them.
 */
export async function sheet(out, panels, { pxPerMm, region, step }) {
  const windows = panels.map(panel => region ?? { x: 0, y: 0, width: panel.width, height: panel.height });
  const tallest = Math.max(...windows.map(window => window.height)),
    gap = tallest / 50,
    size = tallest / 128;
  let left = gap;
  const content = [];
  for (const [index, panel] of panels.entries()) {
    const window = windows[index];
    content.push(
      el(
        'svg',
        {
          x: left,
          y: gap,
          width: window.width,
          height: window.height,
          viewBox: `${window.x} ${window.y} ${window.width} ${window.height}`,
        },
        [
          el('image', {
            x: 0,
            y: 0,
            width: panel.width,
            height: panel.height,
            preserveAspectRatio: 'xMidYMid meet',
            href: await dataURL(panel.file),
          }),
          step ? grid(window, step, size) : '',
        ],
      ),
    );
    left += window.width + gap;
  }
  await render(
    document(left, tallest + gap * 2, [rect(0, 0, left, tallest + gap * 2, { fill: '#2a2c2e' }), ...content]),
    out,
    pxPerMm,
  );
}

/** The most pixels an overview gets, which keeps its file within a few megabytes. */
const OVERVIEW_PIXELS = 7_000_000;

/** Writes `out` with groups of panels, such as a photograph beside its drawing, filling row after row. */
export async function overview(out, groups) {
  const gap = 3,
    widest = Math.max(...groups.map(group => group.reduce((sum, panel) => sum + panel.width + 1, 0)));
  const area = groups.flat().reduce((sum, panel) => sum + (panel.width + gap) * (panel.height + gap), 0);
  const rowWidth = Math.max(widest, Math.sqrt(area * 1.6)) + gap;
  const content = [];
  let left = gap,
    top = gap;
  for (const group of groups) {
    const width = group.reduce((sum, panel) => sum + panel.width + 1, 0);
    if (left + width > rowWidth && left > gap) {
      left = gap;
      top += group[0].height + gap;
    }
    for (const panel of group) {
      content.push(
        el('image', {
          x: left,
          y: top,
          width: panel.width,
          height: panel.height,
          preserveAspectRatio: 'xMidYMid meet',
          href: await dataURL(panel.file),
        }),
      );
      left += panel.width + 1;
    }
    left += gap;
  }
  const height = top + groups.at(-1)[0].height + gap;
  await render(
    document(rowWidth, height, [rect(0, 0, rowWidth, height, { fill: '#2a2c2e' }), ...content]),
    out,
    Math.min(8, Math.sqrt(OVERVIEW_PIXELS / (rowWidth * height))),
  );
}
