// Everything a cable or a stick goes into, seen from the front: the 3.5 mm jack and the other sockets.
import { FLAT_SOCKETS, SHELL_WALL, XLR_CONTACTS } from '../../web/src/hardware/socketShapes.ts';
import { disc, finished, hexNut, knurl, shadow } from './nuts.mjs';
import { BORE, METAL } from './style.mjs';
import { around, circle, group, path, rect, spots } from './svg.mjs';

/**
 * The black insert of a DIN socket: the notch that keys the plug, at the top, and five pins below on a half circle.
 * Its sizes are shares of the socket's radius `r`, `k` times as large in a ring as on a flange.
 */
function dinInsert(x, y, r, turned, k = 1) {
  return [
    circle(x, y, r * 0.56 * k, { fill: '#111214' }),
    rect(x - r * 0.09 * k, y - r * 0.56 * k, r * 0.18 * k, r * 0.16 * k, {
      fill: '#77797c',
      transform: turned ? `rotate(${turned} ${x} ${y})` : undefined,
    }),
    ...[-90, -135, 180, 135, 90].map(angle =>
      circle(...around([x, y], r * 0.34 * k, angle + turned), r * 0.075 * k, {
        fill: BORE,
        stroke: '#8d8f92',
        'stroke-width': r * 0.028 * k,
      }),
    ),
  ].join('');
}

/** A five-pin DIN socket: its metal flange with two screws around the insert. */
function dinSocket({ x, y, d, color, turn: turned = 0 }) {
  const r = d / 2;
  const screws = [turned - 90, turned + 90].map(angle => {
    const [sx, sy] = around([x, y], r * 0.83, angle);
    return (
      circle(sx, sy, r * 0.11, { fill: 'url(#nickel-inner)', stroke: '#2e3134', 'stroke-width': 0.14 }) +
      path(`M${sx - r * 0.07} ${sy}h${r * 0.14}M${sx} ${sy - r * 0.07}v${r * 0.14}`, {
        stroke: '#2e3134',
        'stroke-width': r * 0.035,
      })
    );
  });
  return [
    shadow(x, y, r, 0.8),
    circle(x, y, r, { fill: color ?? 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.2 }),
    ...screws,
    circle(x, y, r * 0.66, { fill: 'url(#nickel-inner)', stroke: METAL.edge, 'stroke-width': 0.14 }),
    dinInsert(x, y, r, turned),
  ].join('');
}

/** A DIN socket without flange or screws: a wide round ring, black or bare metal, around the insert. */
function dinRing({ x, y, d, color, turn: turned = 0 }) {
  const r = d / 2;
  return [
    shadow(x, y, r, 0.8),
    circle(x, y, r, { fill: color ?? 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.2 }),
    circle(x, y, r * 0.9, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.16 }),
    dinInsert(x, y, r, turned, 1.34),
  ].join('');
}

/** The two notches a spanner takes, in the rim of a smooth round nut. */
const notches = (x, y, r, turned) =>
  path(
    `M${[turned, turned + 180].map(angle => spots([around([x, y], r * 0.76, angle), around([x, y], r, angle)])).join('M')}`,
    {
      stroke: '#2e3134',
      'stroke-width': r * 0.16,
    },
  );

const turnedBy = (svg, x, y, degrees) => (degrees ? group([svg], { transform: `rotate(${degrees} ${x} ${y})` }) : svg);

/** How wide the hole of a quarter-inch jack is, in millimetres. */
const QUARTER_INCH = 6.35;

/** A quarter-inch jack: its nut, a ring of collar or bare metal, and the wide hole. */
function quarterInch({ x, y, d, color, nut: kind, turn: turned = 8, sleeve: collar, nutColor }) {
  const r = d / 2,
    nut = color ? r * 0.82 : r,
    hole = Math.min(QUARTER_INCH / 2, nut * 0.75);
  const outline =
    kind === 'hex'
      ? `M${spots(Array.from({ length: 6 }, (_, index) => around([x, y], nut, index * 60 + turned)))}Z`
      : disc(x, y, nut);
  return [
    shadow(x, y, r, 0.8),
    color ? circle(x, y, r, { fill: color }) : '',
    kind === 'hex'
      ? hexNut(x, y, nut, turned)
      : circle(x, y, nut, { fill: 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.18 }),
    finished(outline, nutColor),
    kind === 'slotted' ? notches(x, y, nut, turned) : '',
    collar
      ? circle(x, y, Math.min(nut * 0.9, hole * 1.35), { fill: collar })
      : circle(x, y, Math.min(nut * 0.9, hole * 1.18), {
          fill: 'url(#nickel-inner)',
          stroke: '#45484b',
          'stroke-width': 0.16,
        }),
    circle(x, y, hole, { fill: BORE }),
  ].join('');
}

/** A threaded collar of plastic standing in the nut, with the hole in it. */
const sleeve = (x, y, r, color) =>
  circle(x, y, r * 0.7, { fill: color }) +
  circle(x, y, r * 0.66, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.08 }) +
  circle(x, y, r * 0.36, { fill: BORE, stroke: '#fff', 'stroke-opacity': 0.22, 'stroke-width': r * 0.05 });

/**
 * An XLR socket: a wide black ring around a dark insert with a notch for the key, pins in an output and holes in an
 * input. A combined one takes a quarter-inch plug in its middle as well.
 */
function xlr({ x, y, d, color = '#17181a', direction, socket, turn: turned = 0 }) {
  const r = d / 2,
    input = direction !== 'out';
  return [
    shadow(x, y, r, 0.8),
    circle(x, y, r, { fill: color, stroke: '#000', 'stroke-width': 0.2 }),
    circle(x, y, r * 0.93, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.1 }),
    circle(x, y, r * 0.78, { fill: input ? '#232528' : BORE, stroke: '#4c4f52', 'stroke-width': r * 0.02 }),
    turnedBy(
      rect(x - r * 0.12, y - r * 0.78, r * 0.24, r * 0.16, { rx: r * 0.03, fill: input ? BORE : '#4c4f52' }),
      x,
      y,
      turned,
    ),
    ...XLR_CONTACTS[socket].map(angle =>
      circle(...around([x, y], r * 0.46, angle + turned), r * 0.1, {
        fill: input ? BORE : 'url(#nickel)',
        stroke: input ? '#6d7073' : '#2e3134',
        'stroke-width': r * 0.025,
      }),
    ),
    socket === 'combo'
      ? circle(x, y, QUARTER_INCH / 2 + 0.5, { fill: '#2b2d30' }) + circle(x, y, QUARTER_INCH / 2, { fill: BORE })
      : '',
  ].join('');
}

/** A phono jack: a bright shell around an insulator in the colour of its channel. */
function rca({ x, y, d, color = '#e9e9e6' }) {
  const r = d / 2;
  return [
    shadow(x, y, r, 1.1),
    circle(x, y, r, { fill: 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.18 }),
    circle(x, y, r * 0.76, { fill: color, stroke: METAL.edge, 'stroke-width': 0.14 }),
    circle(x, y, r * 0.76, { fill: 'url(#face)' }),
    circle(x, y, r * 0.36, { fill: BORE, stroke: METAL.mid, 'stroke-width': r * 0.08 }),
  ].join('');
}

const metalShell = { fill: 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.18 };

/** A rectangle as large as these shares of the socket's width, `down` below its middle. */
const share = ({ x, y, d }, [across, along, down = 0], attributes) =>
  rect(x - (d * across) / 2, y + d * (down - along / 2), d * across, d * along, attributes);

/** A rectangle of these lengths with its two upper corners cut off by `cut`. */
function chamfered(x, y, width, height, cut) {
  const [left, right, top, bottom] = [x - width / 2, x + width / 2, y - height / 2, y + height / 2];
  return `M${spots([
    [left, bottom],
    [left, top + cut],
    [left + cut, top],
    [right - cut, top],
    [right, top + cut],
    [right, bottom],
  ])}Z`;
}

/** The outline of a metal shell, its lower corners cut off where that edge is narrower, `inset` inside it. */
function shellOutline({ x, y, d }, { height, lower }, inset = 0) {
  const [upper, under, half] = [
    d / 2 - inset,
    (d * lower) / 2 - inset * (lower < 1 ? 0.8 : 1),
    (d * height) / 2 - inset,
  ];
  return `M${spots([
    [x - upper, y - half],
    [x + upper, y - half],
    [x + upper, y],
    [x + under, y + half],
    [x - under, y + half],
    [x - upper, y],
  ])}Z`;
}

function shell(part, form) {
  return [
    path(shellOutline(part, form), metalShell),
    path(shellOutline(part, form, part.d * SHELL_WALL), { fill: BORE }),
    share(part, form.tongue, { rx: 0.15, fill: part.color ?? form.color }),
  ].join('');
}

/** A flat oval socket. */
function oval(part, { height, hole, tongue, color }) {
  const round = ([across, along], attributes) =>
    share(part, [across, along], { rx: (part.d * along) / 2, ...attributes });
  return round([1, height], metalShell) + round(hole, { fill: BORE }) + round(tongue, { fill: part.color ?? color });
}

/** A square socket, two corners of its hole cut off at the top. */
function box(part, { height, hole: [across, along], cut, tongue, color }) {
  const { x, y, d } = part;
  return [
    share(part, [1, height], { rx: 0.4, ...metalShell }),
    path(chamfered(x, y, d * across, d * along, d * across * cut), { fill: BORE }),
    share(part, tongue, { rx: 0.2, fill: part.color ?? color }),
  ].join('');
}

/** An optical socket: a square black body with the door that closes its hole, coloured where a cap sits in it. */
function optical(part, { hole, cut, tongue: [door], color, body }) {
  const { x, y, d } = part;
  return [
    share(part, [1, 1], { rx: d * 0.06, fill: body, stroke: '#000', 'stroke-width': 0.2 }),
    share(part, [0.92, 0.92], { rx: d * 0.05, fill: 'none', stroke: 'url(#relief)', 'stroke-width': d * 0.05 }),
    share(part, hole, { fill: BORE }),
    path(chamfered(x, y, d * door, d * door, d * door * cut), { fill: part.color ?? color }),
  ].join('');
}

const OUTLINES = { shell, oval, box, optical };

/** A socket of the table, drawn lying and turned as the part says. */
function flat(part) {
  const form = FLAT_SOCKETS[part.socket];
  return turnedBy(OUTLINES[form.outline](part, form), part.x, part.y, part.turn);
}

/** A bayonet socket: a metal barrel with its two studs, a white insulator and the hole for the pin. */
function bnc({ x, y, d, turn: turned = 0 }) {
  const r = d / 2;
  const studs = [turned - 90, turned + 90].map(angle =>
    circle(...around([x, y], r * 0.72, angle), r * 0.16, {
      fill: 'url(#nickel)',
      stroke: '#2e3134',
      'stroke-width': 0.14,
    }),
  );
  return [
    shadow(x, y, r, 1.2),
    hexNut(x, y, r, 8),
    ...studs,
    circle(x, y, r * 0.66, { fill: 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.18 }),
    circle(x, y, r * 0.54, { fill: 'url(#nickel-inner)' }),
    circle(x, y, r * 0.44, { fill: '#e9e9e6' }),
    circle(x, y, r * 0.44, { fill: 'url(#face)' }),
    circle(x, y, r * 0.16, { fill: BORE, stroke: METAL.mid, 'stroke-width': r * 0.05 }),
  ].join('');
}

const SOCKETS = {
  din: dinSocket,
  'din-ring': dinRing,
  6.35: quarterInch,
  xlr,
  combo: xlr,
  rca,
  bnc,
  ...Object.fromEntries(Object.keys(FLAT_SOCKETS).map(socket => [socket, flat])),
};

export const drawSocket = part => SOCKETS[part.socket](part);

export function jack(part) {
  if (part.socket) return drawSocket(part);
  const { x, y, d, color, nut: kind, turn: turned = 8, sleeve: collar, nutColor } = part,
    r = d / 2,
    nut = color ? r * 0.7 : r,
    glint = nut * (collar ? 0.25 : 0.34);
  if (kind === 'hex') {
    return [
      shadow(x, y, r, 0.8),
      color ? circle(x, y, r, { fill: color }) : '',
      hexNut(x, y, nut, turned),
      finished(
        `M${spots(Array.from({ length: 6 }, (_, index) => around([x, y], nut, index * 60 + turned)))}Z`,
        nutColor,
      ),
      collar
        ? sleeve(x, y, nut, collar)
        : circle(x, y, nut * 0.52, { fill: 'url(#nickel-inner)', stroke: '#45484b', 'stroke-width': 0.16 }) +
          circle(x, y, nut * 0.42, { fill: BORE }),
    ].join('');
  }
  return [
    shadow(x, y, r, 0.8),
    // A coloured collar of plastic under the nut.
    color
      ? circle(x, y, r, { fill: color }) +
        circle(x, y, r * 0.96, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.09 })
      : '',
    circle(x, y, nut, { fill: 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.18 }),
    kind === 'slotted'
      ? notches(x, y, nut, turned)
      : kind === 'round'
        ? ''
        : knurl(x, y, nut * 0.84, nut * 0.97, Math.round(nut * 9)),
    circle(x, y, nut * 0.78, { fill: 'url(#nickel)', stroke: METAL.edge, 'stroke-width': 0.14 }),
    collar
      ? finished(disc(x, y, nut), nutColor) + sleeve(x, y, nut, collar)
      : // A finished nut keeps a thin bright ring of bare metal around the hole.
        finished(disc(x, y, nut), nutColor) +
        circle(x, y, nut * (nutColor ? 0.56 : 0.62), {
          fill: nutColor ? 'url(#nickel)' : 'url(#nickel-inner)',
          stroke: '#45484b',
          'stroke-width': 0.16,
        }) +
        circle(x, y, nut * 0.48, { fill: BORE }),
    // The contact spring glints at the back of the bore.
    path(`M${spots([around([x, y], glint, 130)])}A${glint} ${glint} 0 0 1 ${spots([around([x, y], glint, 230)])}`, {
      fill: 'none',
      stroke: '#8d8f90',
      'stroke-opacity': 0.55,
      'stroke-width': nut * 0.07,
      'stroke-linecap': 'round',
    }),
  ].join('');
}
