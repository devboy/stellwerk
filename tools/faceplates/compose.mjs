// Puts a faceplate together: panel, ornament, print, screws, parts and lights.
import { collisions, isFree, unnamed } from './check.mjs';
import { drawCapTop, drawFlat, drawLed, drawPart, drawScreen, drawScrewHead, hardwareDefs } from './hardware.mjs';
import { drawKeyboard, drawKeyWell } from './keyboard.mjs';
import { drawScrewHole, plateLight } from './material.mjs';
import { faceplate, lampIssues, reach, ruleIssues } from './model.mjs';
import { drawMotifs } from './motifs.mjs';
import { emptyPrint, nameOf, printMarks } from './print.mjs';
import { drawSocket } from './sockets.mjs';
import { document, el, group, rect } from './svg.mjs';

/**
 * A description with the colours of one variant put in: every `"$role"` becomes the colour its palette gives that role,
 * so that a second finish of a module is only a second palette.
 */
export function dressed(description, definitionId) {
  const palette = description.variants?.[definitionId];
  if (!palette) return description;
  const put = value => {
    if (typeof value === 'string' && value.startsWith('$')) {
      const color = palette[value.slice(1)];
      if (!color) throw new Error(`${definitionId}: no colour for ${value}`);
      return color;
    }
    if (Array.isArray(value)) return value.map(put);
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, put(entry)]));
    return value;
  };
  return {
    ...put({ ...description, variants: undefined }),
    panel: { color: palette.panel, ink: palette.ink, ...(palette.finish ? { finish: palette.finish } : {}) },
  };
}

/** The module's name at the top and its maker at the foot, unless the description places them itself or says `false`. */
function identity(plate, description) {
  const between = plate.width - 4,
    title = description.title ?? {},
    sign = description.sign ?? {};
  return [
    title && {
      text: plate.name,
      at: [plate.width / 2, 6.6],
      style: 'title',
      maxWidth: between - (plate.screws.length > 2 ? 16 : 0),
      ...title,
    },
    sign && {
      text: plate.maker,
      at: [plate.width / 2, plate.height - 3.2],
      style: 'maker',
      maxWidth: between - (plate.screws.length > 2 ? 18 : 0),
      ...sign,
    },
  ].filter(Boolean);
}

/**
 * Without a description, every part is named from the library wherever there is room. Returns how many names found none.
 */
function nameFreely(plate, out) {
  let dropped = 0;
  for (const part of plate.parts) {
    const placed = ['below', 'above', 'right', 'left'].some(side => {
      const trial = emptyPrint();
      printMarks(
        plate,
        [{ text: part.name.toUpperCase(), at: part.id, side, style: 'small', maxWidth: 16, gap: 0.8 }],
        trial,
      );
      if (!isFree(plate, trial.texts[0], out.texts)) return false;
      out.svg.push(...trial.svg);
      out.texts.push(...trial.texts);
      return true;
    });
    if (!placed) dropped += 1;
  }
  return dropped;
}

/** The motifs, cut away behind every label so that they never run through lettering. */
function ornament(plate, motifs, keepouts) {
  if (!motifs.length) return '';
  const margin = 0.7;
  const holes = keepouts.texts.map(({ x0, x1, y0, y1 }) =>
    rect(x0 - margin, y0 - margin, x1 - x0 + margin * 2, y1 - y0 + margin * 2, { rx: margin, fill: '#000' }),
  );
  const mask = el(
    'mask',
    { id: 'ornament', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: plate.width, height: plate.height },
    [rect(0, 0, plate.width, plate.height, { fill: '#fff' }), ...holes],
  );
  return mask + group([drawMotifs(plate, motifs, keepouts)], { mask: 'url(#ornament)' });
}

/** A key or rocker with a level top, on which lettering can lie. */
const hasCap = ({ shape, key, point, oval }) => (shape === 'button' || shape === 'toggle') && key && !point && !oval;

/** Mounting screws of a colour are part of the look; bare ones are left to their holes. */
const coloured = ({ screws, screwColor }) =>
  screwColor ? screws.map(screw => ({ ...screw, diameterMm: 5.4, color: screwColor })) : [];

/**
 * The drawing of one module as SVG, the same without the hardware that stands on the plate, and what is wrong with it.
 * The material under it comes from `plate`.
 */
export function compose(definition, description, look = definition.id) {
  const own = dressed(description ?? {}, look),
    plate = faceplate(definition, own);
  const print = printMarks(plate, [...identity(plate, own), ...(own.print ?? [])]);
  let dropped = 0;
  if (description) printMarks(plate, plate.parts.filter(part => part.label).map(nameOf), print);
  else dropped = nameFreely(plate, print);
  const leds = own.leds ?? [];
  const keepouts = {
    texts: [
      ...print.texts,
      ...leds.map(({ x, y, d = 2.6, w = d, h = d }) => ({
        x0: x - w / 2,
        x1: x + w / 2,
        y0: y - h / 2,
        y1: y + h / 2,
      })),
    ],
  };
  const inOrder = [...plate.parts].sort((a, b) => (a.x === b.x && a.y === b.y ? reach(b)[0] - reach(a)[0] : 0));
  const face = hardware =>
    document(plate.width, plate.height, [
      hardwareDefs(),
      plateLight(plate),
      ornament(plate, own.motifs ?? [], keepouts),
      ...plate.screens.map(drawScreen),
      ...print.svg,
      ...plate.screws.map(screw => drawScrewHole(screw, own.screwStyle, plate.height)),
      plate.keyboard ? (hardware === drawPart ? drawKeyboard : drawKeyWell)(plate.keyboard) : '',
      // A view that builds the parts itself builds these too.
      ...(hardware === drawPart
        ? [...[...coloured(plate), ...plate.screwHeads].map(drawScrewHead), ...plate.sockets.map(drawSocket)]
        : []),
      ...inOrder.map(hardware),
      ...(hardware === drawFlat ? plate.parts.filter(hasCap).map(drawCapTop) : []),
      ...print.top,
      ...leds.map(drawLed),
    ]);
  const svg = face(drawPart);
  const issues = [
    ...ruleIssues(plate, own.parts ?? []),
    ...lampIssues(leds),
    ...collisions(plate, print),
    ...(description ? unnamed(plate, print) : []),
  ];
  return {
    svg,
    get bare() {
      return face(drawFlat);
    },
    plate,
    issues,
    dropped,
  };
}
