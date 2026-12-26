// The hardware as it sits on a panel, lit from the upper left. The app lays 3D bodies over knobs and buttons and reads
// their colours back from the middle and near the rim, so those keep their true colour there.
import { CLEAR_CAP } from '../../web/src/hardware/hardwareColor.ts';
import { BORE, BRASS, HARDWARE, METAL } from './style.mjs';
import { around, circle, el, group, path, rect } from './svg.mjs';
import { setText } from './type.mjs';

/** Gradients the parts share. */
export function hardwareDefs() {
  const linear = (id, stops, direction = { x1: '0.15', y1: '0.1', x2: '0.85', y2: '0.9' }) =>
    el(
      'linearGradient',
      { id, ...direction },
      stops.map(([offset, color, opacity]) => el('stop', { offset, 'stop-color': color, 'stop-opacity': opacity })),
    );
  const radial = (id, stops, centre = {}) =>
    el(
      'radialGradient',
      { id, ...centre },
      stops.map(([offset, color, opacity]) => el('stop', { offset, 'stop-color': color, 'stop-opacity': opacity })),
    );
  return el('defs', {}, [
    linear('nickel', [
      [0, METAL.light],
      [0.38, METAL.mid],
      [0.62, METAL.light],
      [1, METAL.dark],
    ]),
    linear('nickel-inner', [
      [0, METAL.dark],
      [0.55, METAL.mid],
      [1, METAL.light],
    ]),
    linear('relief', [
      [0, '#fff', 0.34],
      [0.45, '#fff', 0],
      [0.55, '#000', 0],
      [1, '#000', 0.42],
    ]),
    radial('shadow', [
      [0.6, '#000', 0.36],
      [0.82, '#000', 0.13],
      [1, '#000', 0],
    ]),
    linear('glass', [
      [0, '#1d252b'],
      [0.45, '#0b0f12'],
      [1, '#151b20'],
    ]),
    radial(
      'gloss',
      [
        [0, '#fff', 0.5],
        [0.35, '#fff', 0.14],
        [0.7, '#fff', 0],
      ],
      { cx: '0.35', cy: '0.28', r: '0.72' },
    ),
    radial('face', [
      [0, '#fff', 0.05],
      [0.8, '#000', 0],
      [1, '#000', 0.16],
    ]),
    radial(
      'brass',
      [
        [0, '#fffbe6'],
        [0.18, BRASS.light],
        [0.6, BRASS.mid],
        [0.92, BRASS.dark],
        [1, '#b08a3c'],
      ],
      { cx: '0.4', cy: '0.34', r: '0.68' },
    ),
  ]);
}

/** The soft shadow of something this wide and tall, falling down and to the right. */
const shadow = (x, y, r, height = 1) =>
  circle(x + r * 0.08 * height, y + r * 0.16 * height, r * (1.08 + 0.08 * height), { fill: 'url(#shadow)' });

const luminance = color => {
  const value = Number.parseInt(color.slice(1), 16);
  return 0.299 * (value >> 16) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
};
const markOn = color => (luminance(color) > 140 ? '#17191b' : '#f4f3ee');

/** The lamp showing through a clear cap: brightest in the middle. */
const lamp = (x, y, r) =>
  [
    [0.82, 0.16],
    [0.56, 0.22],
    [0.3, 0.38],
  ]
    .map(([share, opacity]) => circle(x, y, r * share, { fill: '#fff', 'fill-opacity': opacity }))
    .join('');

const spots = points => points.map(spot => spot.join(' ')).join('L');

/** Short radial ridges around a circle, each with a lit and a shaded flank. */
function knurl(x, y, inner, outer, count) {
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

/** The fan of light and shade that a turned metal face throws back. */
function conic(x, y, r) {
  let wedges = '';
  for (let index = 0; index < 90; index += 1) {
    const angle = index * 4,
      wave = Math.cos(((angle + 40) * Math.PI) / 90);
    wedges += path(`M${x} ${y}L${spots([around([x, y], r, angle), around([x, y], r, angle + 4.6)])}Z`, {
      fill: wave > 0 ? '#fff' : '#000',
      'fill-opacity': Math.round(Math.abs(wave) ** 3 * (wave > 0 ? 0.34 : 0.3) * 100) / 100,
    });
  }
  return wedges;
}

/** A six-sided nut, flats lit from above, with the sleeve and bore of its jack. */
function hexNut(x, y, r, turned) {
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

/** The colour a nut is finished in, over its metal so that the light on it still shows. */
const finished = (outline, color) => (color ? path(outline, { fill: color, 'fill-opacity': 0.88 }) : '');
const disc = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

/** The two notches a spanner takes, in the rim of a smooth round nut. */
const notches = (x, y, r, turned) =>
  path(
    `M${[turned, turned + 180].map(angle => spots([around([x, y], r * 0.76, angle), around([x, y], r, angle)])).join('M')}`,
    {
      stroke: '#2e3134',
      'stroke-width': r * 0.16,
    },
  );

/** Half the height of a USB-B socket, of its width. */
const USB_B = 0.44;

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

/** Where the three pins or holes of an XLR socket sit, its key being at the top. */
const XLR_PINS = [60, 180, 300];

/**
 * An XLR socket: a wide black ring around a dark insert with a notch for the key, pins in an output and holes in an
 * input. A combined one takes a quarter-inch plug in its middle as well.
 */
function xlr({ x, y, d, color = '#17181a', direction, socket }) {
  const r = d / 2,
    input = direction !== 'out';
  return [
    shadow(x, y, r, 0.8),
    circle(x, y, r, { fill: color, stroke: '#000', 'stroke-width': 0.2 }),
    circle(x, y, r * 0.93, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.1 }),
    circle(x, y, r * 0.78, { fill: input ? '#232528' : BORE, stroke: '#4c4f52', 'stroke-width': r * 0.02 }),
    rect(x - r * 0.12, y - r * 0.78, r * 0.24, r * 0.16, { rx: r * 0.03, fill: input ? BORE : '#4c4f52' }),
    ...XLR_PINS.map(angle =>
      circle(...around([x, y], r * 0.46, angle), r * 0.1, {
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

/** A square USB socket, two corners cut off at the top, or the flat oval one; `d` is its width. */
function usb({ x, y, d, socket }) {
  const metal = { fill: 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.18 };
  if (socket === 'usb-c') {
    const oval = (w, h, attributes) => rect(x - w / 2, y - h / 2, w, h, { rx: h / 2, ...attributes });
    return (
      oval(d, d * 0.36, metal) + oval(d * 0.9, d * 0.27, { fill: BORE }) + oval(d * 0.66, d * 0.08, { fill: '#3a3d40' })
    );
  }
  const [w, h] = [d * 0.72, d * 0.66],
    cut = w * 0.18;
  const hole = [
    [x - w / 2, y + h / 2],
    [x - w / 2, y - h / 2 + cut],
    [x - w / 2 + cut, y - h / 2],
    [x + w / 2 - cut, y - h / 2],
    [x + w / 2, y - h / 2 + cut],
    [x + w / 2, y + h / 2],
  ];
  return [
    rect(x - d / 2, y - d * USB_B, d, d * USB_B * 2, { rx: 0.4, ...metal }),
    path(`M${spots(hole)}Z`, { fill: BORE }),
    rect(x - w * 0.3, y - h * 0.2, w * 0.6, h * 0.4, { rx: 0.2, fill: '#d9d9d4' }),
  ].join('');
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
  'usb-b': usb,
  'usb-c': usb,
};

function jack(part) {
  if (part.socket) return SOCKETS[part.socket](part);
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

/**
 * Grips that are not round: how many cuts go around, how deep they reach (of the radius) and how narrow they are (the
 * higher, the narrower).
 */
const CUTS = {
  fluted: { count: 9, depth: 0.085, sharpness: 3, falloff: 0.5 },
  scalloped: { count: 6, depth: 0.11, sharpness: 1.6 },
  notched: { count: 10, depth: 0.09, sharpness: 0.25 },
  // Narrow notches on the diagonals.
  keyed: { count: 4, depth: 0.11, sharpness: 24, from: 45 },
  // Hollow flanks that meet in points.
  lobed: { count: 6, depth: 0.2, sharpness: 0.7, pointed: true },
};

/** The outline of a knob grip with rounded cuts in it. */
function cutOutline(x, y, r, count, { count: usual, depth: deepest, sharpness, falloff = 1.5, from = 0, pointed }) {
  // More cuts are shallower ones.
  const points = [],
    depth = deepest * Math.min(1, (usual / count) ** falloff);
  for (let step = 0; step < count * 14; step += 1) {
    const angle = (step / (count * 14)) * 360,
      wave = ((angle - from) * count * Math.PI) / 180,
      groove = (pointed ? Math.abs(Math.sin(wave / 2)) : Math.max(0, Math.cos(wave))) ** sharpness;
    points.push(around([x, y], r * (1 - depth * groove), angle));
  }
  return `M${spots(points)}Z`;
}

/** A wide dial under a knob, numbered and ticked, as some cutoff knobs have. */
function skirtDial(x, y, r, { color, ink }) {
  const parts = [
    circle(x, y, r, { fill: color, stroke: '#2b2d2f', 'stroke-width': 0.3 }),
    conic(x, y, r * 0.99),
    circle(x, y, r * 0.985, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.03 }),
  ];
  for (let index = 0; index < 50; index += 1) {
    const angle = index * 7.2,
      inner = index % 5 ? 0.9 : 0.85;
    parts.push(
      path(`M${spots([around([x, y], r * inner, angle), around([x, y], r * 0.965, angle)])}`, {
        stroke: ink,
        'stroke-width': 0.2,
      }),
    );
  }
  for (let value = 0; value < 10; value += 1) {
    const [tx, ty] = around([x, y], r * 0.73, value * 36);
    const set = setText(String(value), { cap: r * 0.15, weight: 700, width: 90, track: 0 });
    parts.push(group([set.draw(tx, ty, ink)], { transform: `rotate(${value * 36} ${tx} ${ty})` }));
  }
  return parts.join('');
}

/** The dot or triangle on a turning skirt, halfway between the knob and the rim. */
function skirtSign(x, y, r, angle, { knob: share, dot, sign }) {
  const at = (reach, turned = 0) => around([x, y], reach, angle + turned),
    middle = (r * (1 + share)) / 2,
    size = r * (1 - share);
  if (sign !== 'triangle') return circle(...at(middle), size * 0.3, { fill: dot });
  // Its tip outwards.
  const spread = ((size * 0.22) / middle) * (180 / Math.PI);
  return path(
    `M${spots([at(middle + size * 0.36), at(middle - size * 0.34, spread), at(middle - size * 0.34, -spread)])}Z`,
    {
      fill: dot,
    },
  );
}

/** A raised pointer moulded on a skirt, from under the knob to the rim, with a line along its back. */
function skirtRidge(x, y, r, angle, { color, knob: share }, markColor) {
  const at = (reach, turned) => around([x, y], r * reach, angle + turned);
  const ridge = `M${spots([at(share * 0.8, -16), at(0.98, -4), at(0.98, 4), at(share * 0.8, 16)])}Z`;
  return (
    path(ridge, { fill: color, stroke: '#000', 'stroke-opacity': 0.55, 'stroke-width': r * 0.025 }) +
    path(ridge, { fill: '#fff', 'fill-opacity': 0.14 }) +
    path(`M${spots([at(share, 0), at(0.93, 0)])}`, {
      stroke: markColor ?? markOn(color),
      'stroke-width': r * 0.07,
      'stroke-linecap': 'round',
    })
  );
}

/**
 * A round foot, wider than the knob on it, which turns with it: plain or ribbed, opaque or clear, and it may carry a
 * sign or a ridge.
 */
function flange({ x, y, d, turn = 0, skirt, mark, markColor }) {
  const r = d / 2,
    { color, dot, ribs, finish } = skirt,
    angle = (turn * 180) / Math.PI,
    clear = finish === 'clear',
    fill = { fill: color, 'fill-opacity': clear ? 0.22 : undefined },
    edge = { stroke: clear ? color : '#000', 'stroke-opacity': clear ? 0.9 : 0.45, 'stroke-width': r * 0.025 };
  return [
    ribs ? path(cutOutline(x, y, r, ribs, CUTS.notched), { ...fill, ...edge }) : circle(x, y, r, { ...fill, ...edge }),
    finish === 'metal' ? conic(x, y, r * 0.98) : '',
    circle(x, y, r * (ribs ? 0.86 : 0.95), { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.09 }),
    clear ? circle(x, y, r * 0.95, { fill: 'url(#gloss)', 'fill-opacity': 0.6 }) : '',
    dot ? skirtSign(x, y, r, angle, skirt) : '',
    mark === 'ridge' ? skirtRidge(x, y, r, angle, skirt, markColor) : '',
  ].join('');
}

/** The line or dot that shows where a knob points. */
function pointer({ x, y, d, turn = 0, mark = 'line', markColor, body }, face, cap) {
  // A ridge is part of the skirt the knob stands on.
  if (mark === 'none' || mark === 'ridge') return '';
  // A tab lies on the grip, from the edge of the face to the rim.
  const angle = (turn * 180) / Math.PI,
    ink = markColor ?? markOn(mark === 'tab' || mark === 'stripe' ? body : cap);
  // A lug: a small eye that stands out from the rim.
  if (mark === 'lug') {
    const [lx, ly] = around([x, y], d * 0.5, angle),
      eye = markColor ?? body;
    return (
      circle(lx, ly, d * 0.11, { fill: eye, stroke: '#000', 'stroke-opacity': 0.45, 'stroke-width': d * 0.012 }) +
      circle(lx, ly, d * 0.045, { fill: BORE })
    );
  }
  if (mark === 'tab')
    return path(`M${spots([around([x, y], face * 0.92, angle), around([x, y], d * 0.49, angle)])}`, {
      stroke: ink,
      'stroke-width': d * 0.18,
      'stroke-linejoin': 'round',
    });
  // A thin line on the grip and skirt, from the face to the rim.
  if (mark === 'stripe')
    return path(`M${spots([around([x, y], face, angle), around([x, y], d * 0.48, angle)])}`, {
      stroke: ink,
      'stroke-width': Math.max(0.35, face * 0.13),
      'stroke-linecap': 'round',
    });
  // A dot on the grip, outside the face.
  if (mark === 'pip') return circle(...around([x, y], (face + d / 2) / 2, angle), d * 0.05, { fill: ink });
  // A raised bar from near the middle out to the rim.
  if (mark === 'bar') {
    const stroke = (dx, dy, attributes) =>
      path(
        `M${spots([around([x + dx, y + dy], d * 0.04, angle), around([x + dx, y + dy], d * 0.49, angle)])}`,
        attributes,
      );
    return (
      stroke(0.35, 0.7, { stroke: '#000', 'stroke-opacity': 0.45, 'stroke-width': d * 0.13 }) +
      stroke(0, 0, { stroke: ink, 'stroke-width': d * 0.13 }) +
      stroke(0, 0, { stroke: 'url(#relief)', 'stroke-opacity': 0.5, 'stroke-width': d * 0.05 })
    );
  }
  // A small triangle at the edge of the face, its tip outwards.
  if (mark === 'triangle')
    return path(
      `M${spots([
        around([x, y], face * 1.02, angle),
        around([x, y], face * 0.62, angle - 19),
        around([x, y], face * 0.62, angle + 19),
      ])}Z`,
      { fill: ink },
    );
  if (mark === 'dot') return circle(...around([x, y], face * 0.64, angle), d * 0.055, { fill: ink });
  const from = around([x, y], d * 0.11, angle),
    to = around([x, y], Math.min(d * 0.46, face * 1.14), angle);
  return path(`M${spots([from, to])}`, {
    stroke: ink,
    'stroke-width': Math.max(0.45, d * 0.062),
    'stroke-linecap': 'round',
  });
}

/** A glossy knob cut in flat facets, `flutes` of them around (8 unless said). */
function faceted({ x, y, d, body, color, turn = 0, flutes: count = 8, mark, markColor }, below) {
  const r = d / 2,
    cap = color ?? body,
    top = r * 0.62,
    step = 360 / count,
    angle = (turn * 180) / Math.PI;
  const rim = index => around([x, y], r, index * step),
    crown = index => around([x, y], top, index * step);
  const parts = [
    below,
    path(`M${spots(Array.from({ length: count }, (_, index) => rim(index)))}Z`, {
      fill: body,
      stroke: '#000',
      'stroke-width': r * 0.03,
      'stroke-linejoin': 'round',
    }),
  ];
  for (let index = 0; index < count; index += 1) {
    // Lit from the upper left: the flank facing 315 degrees is brightest.
    const facing = Math.cos((((index + 0.5) * step - 315) * Math.PI) / 180);
    const flank = `M${spots([rim(index), rim(index + 1), crown(index + 1), crown(index)])}Z`;
    parts.push(
      path(flank, {
        fill: facing > 0 ? '#fff' : '#000',
        'fill-opacity': Math.round(Math.abs(facing) ** 2 * (facing > 0 ? 0.34 : 0.5) * 100) / 100,
      }),
    );
    parts.push(
      path(`M${spots([rim(index), crown(index)])}`, {
        stroke: '#fff',
        'stroke-opacity': 0.22,
        'stroke-width': r * 0.035,
      }),
    );
  }
  const face = `M${spots(Array.from({ length: count }, (_, index) => crown(index)))}Z`;
  parts.push(
    path(face, {
      fill: cap,
      stroke: '#fff',
      'stroke-opacity': 0.28,
      'stroke-width': r * 0.035,
      'stroke-linejoin': 'round',
    }),
  );
  parts.push(circle(x, y, r * 0.95, { fill: 'url(#gloss)', 'fill-opacity': 0.8 }));
  if (mark !== 'none')
    parts.push(
      path(`M${spots([around([x, y], r * 0.12, angle), around([x, y], r * 0.86, angle)])}`, {
        stroke: markColor ?? markOn(cap),
        'stroke-width': Math.max(0.5, d * 0.062),
        'stroke-linecap': 'round',
      }),
    );
  return parts.join('');
}

const FACE_SHARES = { smooth: 0.74, bar: 0.42, lobed: 0.74 };

/** A raised bar across a knob, narrowing to where it points. */
function handle({ x, y, d, body, turn = 0 }) {
  const angle = (turn * 180) / Math.PI;
  const outline = [
    [0.99, -9],
    [0.99, 9],
    [0.42, 62],
    [0.42, 118],
    [0.99, 166],
    [0.99, 194],
    [0.42, 242],
    [0.42, 298],
  ].map(([reach, turnedBy]) => around([x, y], (d / 2) * reach, angle + turnedBy));
  const shape = `M${spots(outline)}Z`;
  return (
    path(shape, { fill: body, stroke: '#fff', 'stroke-opacity': 0.3, 'stroke-width': d * 0.016 }) +
    path(shape, { fill: 'url(#relief)', 'fill-opacity': 0.8 })
  );
}

/**
 * A knob seen from above: its grip in the body colour, and on it the face in the cap colour. `grip` is knurled, fluted,
 * scalloped, notched, keyed, lobed, smooth, faceted, bar or beak; `metal` turns the face on a lathe. The pointer runs to
 * `rim`, which is wider than the knob where it stands on a turning skirt. With a `drive` it is a trimmer, only a screw.
 */
function knob(part) {
  const { x, y, d, body, color, turn = 0, grip = 'knurled', metal, clear, skirt, face: faceShare, rim = d } = part;
  if (part.drive) return drawScrewHead({ ...part, diameterMm: d });
  // A smaller knob standing on a wide skirt: a numbered dial, or a flange that turns with it.
  if (skirt) {
    const inner = { ...part, d: d * skirt.knob, skirt: undefined };
    return (
      shadow(x, y, d / 2, 0.7) +
      (skirt.ink ? skirtDial(x, y, d / 2, skirt) + knob(inner) : flange(part) + knob({ ...inner, rim: d }))
    );
  }
  const r = d / 2,
    cap = color ?? (clear ? CLEAR_CAP : body),
    face = r * (faceShare ?? FACE_SHARES[grip] ?? 0.7),
    angle = (turn * 180) / Math.PI;
  const parts = [shadow(x, y, r, 1.3)];
  const outline = CUTS[grip]
    ? cutOutline(x, y, r, part.flutes ?? CUTS[grip].count, CUTS[grip])
    : `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`;
  parts.push(path(outline, { fill: body }), path(outline, { fill: 'url(#relief)', 'fill-opacity': 0.7 }));
  if (grip === 'knurled')
    parts.push(knurl(x, y, r * 0.8, r * 0.975, Math.max(20, Math.round(d * 4))), circle(x, y, r * 0.8, { fill: body }));
  // A thin lit edge keeps the cuts visible on a black knob.
  if (CUTS[grip]) parts.push(path(outline, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.07 }));
  // Flat flanks around a glossy crown, each catching the light by the way it faces.
  if (grip === 'faceted') return faceted(part, shadow(x, y, r, 1.3));
  if (grip === 'beak') {
    // A pointer knob: a round body and a tapering nose, together no wider than the knob.
    const nose = [
      [0.56, -56],
      [1, -9],
      [1, 9],
      [0.56, 56],
      [0.74, 146],
      [0.9, 180],
      [0.74, 214],
    ].map(([reach, turnedBy]) => around([x, y], r * reach, angle + turnedBy));
    const shape = `M${spots(nose)}Z`;
    parts.push(
      path(shape, {
        fill: cap,
        stroke: '#000',
        'stroke-opacity': 0.55,
        'stroke-width': r * 0.035,
        'stroke-linejoin': 'round',
      }),
      path(shape, { fill: 'url(#relief)', 'fill-opacity': 0.85 }),
    );
    parts.push(
      path(`M${spots([around([x, y], r * 0.2, angle), around([x, y], r * 0.94, angle)])}`, {
        stroke: part.markColor ?? markOn(cap),
        'stroke-width': r * 0.1,
        'stroke-linecap': 'round',
      }),
    );
    return parts.join('');
  }
  // A handle across the knob, the way it points.
  if (grip === 'bar') parts.push(handle(part));
  // A lobed knob is one glossy piece, unless its cap has a colour of its own.
  if (grip !== 'lobed' || cap !== body) {
    // The wall of the face, lit from above, then the face itself.
    parts.push(circle(x, y + r * 0.035, face * 1.06, { fill: '#000', 'fill-opacity': 0.4 }));
    parts.push(circle(x, y, face, { fill: cap }));
    if (metal) parts.push(conic(x, y, face * 0.96));
    parts.push(
      circle(x, y, face, { fill: 'url(#face)' }),
      circle(x, y, face * 0.96, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': face * 0.07 }),
    );
    if (clear) parts.push(lamp(x, y, face));
    parts.push(circle(x, y, r, { fill: 'url(#gloss)', 'fill-opacity': luminance(cap) > 140 ? 0.3 : 0.45 }));
  } else parts.push(circle(x, y, r * 0.8, { fill: 'url(#gloss)' }));
  // On a handle the line starts where the face ends and runs to the rim.
  const onBar = grip === 'bar' && (part.mark ?? 'line') === 'line';
  parts.push(
    onBar
      ? path(`M${spots([around([x, y], face * 1.15, angle), around([x, y], r * 0.94, angle)])}`, {
          stroke: part.markColor ?? markOn(body),
          'stroke-width': d * 0.045,
          'stroke-linecap': 'round',
        })
      : pointer({ ...part, d: part.mark === 'pip' ? d : rim }, face, cap),
  );
  return parts.join('');
}

/** How far a lever's ball stands from its nut, in radii: seen from the front it is foreshortened. */
export const LEVER = 0.82;

const toggleCollar = ({ x, y, d, collar }) =>
  circle(x, y, d * 0.64, { fill: collar }) +
  circle(x, y, d * 0.61, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': d * 0.06 });

/** A lever on a hex nut; `lean` runs from -1 to 1 along the travel, which leans by `angleDeg` from upright. */
/** A rocker in its frame: the end it leans to is pressed in and in shade. */
function rocker({ x, y, key: [width, height], lean, color = '#1d1f22', bezel = '#0e0f10', angleDeg = 0 }) {
  const [dx, dy] = around([0, 0], lean, angleDeg),
    sideways = Math.abs(dx) > Math.abs(dy),
    [w, h] = [width - 1.4, height - 1.4],
    [halfW, halfH] = sideways ? [w / 2, h] : [w, h / 2];
  const half = (side, attributes) =>
    rect(
      x - halfW / 2 + (sideways ? (side * halfW) / 2 : 0),
      y - halfH / 2 + (sideways ? 0 : (side * halfH) / 2),
      halfW,
      halfH,
      attributes,
    );
  const pressed = Math.sign(sideways ? dx : dy);
  return [
    rect(x - width / 2 + 0.2, y - height / 2 + 0.6, width, height, { rx: 1, fill: '#000', 'fill-opacity': 0.3 }),
    rect(x - width / 2, y - height / 2, width, height, { rx: 1, fill: bezel }),
    rect(x - w / 2, y - h / 2, w, h, { rx: 0.6, fill: color }),
    half(pressed, { fill: '#000', 'fill-opacity': 0.35 }),
    half(-pressed, { fill: '#fff', 'fill-opacity': 0.1 }),
    rect(x - w / 2, y - h / 2, w, h, { rx: 0.6, fill: 'url(#relief)', 'fill-opacity': 0.6 }),
  ].join('');
}

function toggle(part) {
  if (part.key) return rocker(part);
  const { x, y, d, lean, color, collar, angleDeg = 0, nut: kind, nutColor, turn: turned = 18 } = part,
    r = d / 2;
  const hex = (radius, from) =>
    `M${spots(Array.from({ length: 6 }, (_, index) => around([x, y], radius, index * 60 + from)))}Z`;
  const [tipX, tipY] = around([x, y], r * LEVER * Math.abs(lean), angleDeg + (lean < 0 ? 180 : 0));
  const metal = { fill: 'url(#nickel)', stroke: '#3c3f42', 'stroke-width': 0.18 };
  return [
    shadow(x, y, r),
    collar ? toggleCollar({ x, y, d, collar }) : '',
    kind === 'round'
      ? circle(x, y, r * 0.98, metal) +
        finished(disc(x, y, r * 0.98), nutColor) +
        circle(x, y, r * 0.84, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.16 })
      : path(hex(r * 0.98, turned), { ...metal, 'stroke-linejoin': 'round' }) +
        finished(hex(r * 0.98, turned), nutColor),
    circle(x, y, r * 0.66, { fill: 'url(#nickel-inner)', stroke: METAL.edge, 'stroke-width': 0.16 }),
    circle(x, y, r * 0.4, { fill: '#2b2e31' }),
    // The lever's shadow, its shaft and the ball at its end.
    path(`M${x + r * 0.3} ${y + r * 0.45}L${tipX + r * 0.4} ${tipY + r * 0.7}`, {
      stroke: '#000',
      'stroke-opacity': 0.3,
      'stroke-width': r * 0.6,
      'stroke-linecap': 'round',
    }),
    path(`M${x} ${y}L${tipX} ${tipY}`, {
      stroke: color ?? METAL.dark,
      'stroke-width': r * 0.56,
      'stroke-linecap': 'round',
    }),
    path(`M${x} ${y}L${tipX} ${tipY}`, {
      stroke: '#fff',
      'stroke-opacity': 0.6,
      'stroke-width': r * 0.18,
      'stroke-linecap': 'round',
    }),
    circle(tipX, tipY, r * 0.38, { fill: color ?? METAL.mid }),
    circle(tipX, tipY, r * 0.38, { fill: 'url(#gloss)' }),
    circle(tipX - r * 0.1, tipY - r * 0.12, r * 0.09, { fill: '#fff', 'fill-opacity': 0.9 }),
  ].join('');
}

function button({ x, y, d, cap, color, clear, bezel = '#141517' }) {
  const r = d / 2,
    face = color ?? (clear ? CLEAR_CAP : cap);
  return [
    shadow(x, y, r, 0.9),
    circle(x, y, r, { fill: bezel }),
    circle(x, y, r * 0.98, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.08 }),
    circle(x, y + r * 0.04, r * 0.82, { fill: '#000', 'fill-opacity': 0.45 }),
    circle(x, y, r * 0.8, { fill: face }),
    clear ? lamp(x, y, r * 0.8) : '',
    circle(x, y, r * 0.8, { fill: 'url(#face)' }),
    circle(x, y, r * 0.76, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.09 }),
    circle(x, y, r * 0.8, { fill: 'url(#gloss)' }),
  ].join('');
}

/** A triangular key: the same rim and face as a rectangular one, its tip to the side `point` names. */
function arrowKey({ x, y, key: [width, height], face, point, clear, bezel }) {
  const side = point === 'left' ? -1 : 1;
  const triangle = (share, attributes, dx = 0, dy = 0) => {
    // Smaller ones share the middle of weight, a third of the way from the flat side.
    const at = (u, v) => [x + dx + side * width * (u * share - (1 - share) / 6), y + dy + height * v * share];
    return path(`M${spots([at(-0.5, -0.5), at(0.5, 0), at(-0.5, 0.5)])}Z`, {
      'stroke-linejoin': 'round',
      ...attributes,
    });
  };
  const rounded = (share, fill, more, dx, dy) =>
    triangle(share, { fill, stroke: fill, 'stroke-width': Math.min(width, height) * 0.12 * share, ...more }, dx, dy);
  return [
    rounded(0.94, '#000', { opacity: 0.3 }, 0.2, 0.5),
    rounded(0.94, bezel),
    rounded(0.76, face),
    triangle(0.76, { fill: 'url(#relief)', 'fill-opacity': 0.7 }),
    clear ? lamp(x - (side * width) / 6, y, Math.min(width, height) * 0.36) : '',
    triangle(0.56, { fill: 'url(#gloss)', 'fill-opacity': 0.5 }),
  ].join('');
}

/** A soft pad to be played: matt, thick at its edge and without the gloss of a key. */
function pad({ x, y, key: [width, height], face, bezel }) {
  const round = Math.min(width, height) * 0.12;
  const block = (inset, attributes) =>
    rect(x - width / 2 + inset, y - height / 2 + inset, width - inset * 2, height - inset * 2, {
      rx: Math.max(0.4, round - inset / 2),
      ...attributes,
    });
  return [
    rect(x - width / 2 + 0.3, y - height / 2 + 0.8, width, height, { rx: round, fill: '#000', 'fill-opacity': 0.32 }),
    block(0, { fill: bezel }),
    block(0.6, { fill: face }),
    block(0.6, { fill: 'url(#relief)', 'fill-opacity': 0.55 }),
    block(2.2, { fill: face }),
    block(2.2, { fill: '#fff', 'fill-opacity': 0.04 }),
  ].join('');
}

/** A rectangular keycap, as wide and tall as `key` says. */
function keycap(part) {
  const { x, y, key, cap, color, clear, oval, dish, point, bezel = '#141517' } = part,
    [width, height] = key;
  const face = color ?? (clear ? CLEAR_CAP : cap);
  // Part of the panel: only its colour, and a hairline where a rim colour is given.
  if (part.flat)
    return rect(x - width / 2, y - height / 2, width, height, {
      rx: oval ? Math.min(width, height) / 2 : 0.4,
      fill: face,
      stroke: part.bezel,
      'stroke-width': part.bezel && 0.3,
    });
  if (point) return arrowKey({ ...part, face, bezel });
  if (part.grip === 'pad') return pad({ ...part, face, bezel });
  const block = (inset, attributes) =>
    rect(x - width / 2 + inset, y - height / 2 + inset, width - inset * 2, height - inset * 2, {
      rx: oval ? Math.min(width, height) / 2 - inset : Math.min(width, height) * 0.1,
      ...attributes,
    });
  return [
    rect(x - width / 2 + 0.2, y - height / 2 + 0.5, width, height, {
      rx: oval ? Math.min(width, height) / 2 : Math.min(width, height) * 0.12,
      fill: '#000',
      'fill-opacity': 0.3,
    }),
    block(0, { fill: bezel }),
    block(0.45, { fill: face }),
    block(0.45, { fill: 'url(#relief)', 'fill-opacity': 0.7 }),
    block(1.1, { fill: face }),
    clear ? lamp(x, y, Math.min(width, height) * 0.45) : '',
    block(1.1, { fill: 'url(#gloss)', 'fill-opacity': 0.5 }),
    // A shallow round dish in the middle of the cap, shaded on the side the light comes from.
    dish
      ? circle(x, y, Math.min(width, height) * 0.3, {
          fill: face,
          stroke: 'url(#nickel-inner)',
          'stroke-width': 0.3,
          'stroke-opacity': 0.5,
        }) + circle(x, y, Math.min(width, height) * 0.3, { fill: 'url(#face)' })
      : '',
  ].join('');
}

const slotPlate = (x, y, shape, { width, length }) =>
  (shape === 'slide'
    ? rect(x - width / 2 - 0.35, y - length / 2 - 0.35, width + 0.7, length + 0.7, { rx: 0.6, fill: '#3a3d40' })
    : '') +
  rect(x - width / 2, y - length / 2, width, length, {
    rx: Math.min(width, length) / 2.4,
    fill: BORE,
    stroke: '#77797c',
    'stroke-width': 0.18,
  });

const slotTrack = ({ x, y, shape, slot }) =>
  group([slotPlate(x, y, shape, slot)], {
    transform: slot.angleDeg ? `rotate(${slot.angleDeg} ${x} ${y})` : undefined,
  });

/** A slot with its cap at the low end of the travel, or where the description rests it. */
function slotted({ x, y, shape, slot, color, markColor, grip: kind, rest = 0 }) {
  const { width, length, capWidth, capLength, angleDeg } = slot;
  const cap = color ?? HARDWARE.fader.cap,
    along = y + (0.5 - rest) * (length - capLength),
    slide = shape === 'slide';
  const left = x - capWidth / 2,
    top = along - capLength / 2,
    ink = markColor ?? markOn(cap);
  const track = [slotPlate(x, y, shape, slot)];
  const turned = angleDeg ? `rotate(${angleDeg} ${x} ${y})` : undefined;
  // A glossy bulb in place of the ridged block.
  if (kind === 'ball') {
    const oval = (dx, dy, attributes) =>
      el('ellipse', { cx: x + dx, cy: along + dy, rx: capWidth / 2, ry: capLength / 2, ...attributes });
    return group(
      [
        ...track,
        oval(0.3, 0.6, { fill: '#000', 'fill-opacity': 0.32 }),
        oval(0, 0, { fill: cap }),
        oval(0, 0, { fill: 'url(#relief)' }),
        oval(0, 0, { fill: 'url(#gloss)' }),
      ],
      { transform: turned },
    );
  }
  // A smooth rounded block with a line across it.
  if (kind === 'rounded') {
    const block = attributes =>
      rect(left, top, capWidth, capLength, { rx: Math.min(capWidth, capLength) * 0.3, ...attributes });
    return group(
      [
        ...track,
        rect(left + 0.2, top + 0.5, capWidth, capLength, {
          rx: Math.min(capWidth, capLength) * 0.3,
          fill: '#000',
          'fill-opacity': 0.3,
        }),
        block({ fill: cap }),
        block({ fill: 'url(#relief)' }),
        block({ fill: 'url(#gloss)', 'fill-opacity': 0.6 }),
        rect(left + 0.15, along - capLength * 0.09, capWidth - 0.3, capLength * 0.18, { fill: ink }),
      ],
      { transform: turned },
    );
  }
  // A tall cap, its flanks hollowed for a finger on each side of the travel.
  if (kind === 'crossfader') {
    const block = attributes => rect(left, top, capWidth, capLength, { rx: capLength * 0.24, ...attributes });
    const flank = (from, attributes) =>
      rect(left + capWidth * 0.04, from, capWidth * 0.92, capLength * 0.3, { rx: capLength * 0.14, ...attributes });
    return group(
      [
        ...track,
        rect(left + 0.4, top + 1, capWidth, capLength, { rx: capLength * 0.24, fill: '#000', 'fill-opacity': 0.34 }),
        block({ fill: cap }),
        block({ fill: 'none', stroke: 'url(#relief)', 'stroke-width': 0.6 }),
        flank(top + capLength * 0.05, { fill: '#fff', 'fill-opacity': 0.1 }),
        flank(top + capLength * 0.65, { fill: '#000', 'fill-opacity': 0.35 }),
        rect(left + capWidth * 0.04, along - capLength * 0.05, capWidth * 0.92, capLength * 0.1, { fill: ink }),
      ],
      { transform: turned },
    );
  }
  // A plain block with a lamp in it, in the mark's colour.
  if (kind === 'lit') {
    const lamp = (inset, attributes) =>
      rect(x - capWidth * inset, along - capLength * inset, capWidth * inset * 2, capLength * inset * 2, {
        rx: 0.3,
        ...attributes,
      });
    return group(
      [
        ...track,
        rect(left + 0.2, top + 0.45, capWidth, capLength, { rx: 0.5, fill: '#000', 'fill-opacity': 0.3 }),
        rect(left, top, capWidth, capLength, { rx: 0.5, fill: cap }),
        rect(left, top, capWidth, capLength, { rx: 0.5, fill: 'url(#relief)' }),
        lamp(0.3, { fill: ink }),
        lamp(0.3, { fill: 'url(#gloss)' }),
      ],
      { transform: turned },
    );
  }
  const grip = (slide ? [-1.35, -0.45, 0.45, 1.35] : [-0.32 * capLength, 0.32 * capLength]).map(
    step =>
      rect(left + 0.25, along + step - 0.2, capWidth - 0.5, 0.4, { fill: '#000', 'fill-opacity': 0.5 }) +
      rect(left + 0.25, along + step + 0.2, capWidth - 0.5, 0.22, { fill: '#fff', 'fill-opacity': 0.28 }),
  );
  return group(
    [
      ...track,
      rect(left + 0.2, top + 0.45, capWidth, capLength, { rx: 0.7, fill: '#000', 'fill-opacity': 0.3 }),
      rect(left, top, capWidth, capLength, {
        rx: 0.6,
        fill: cap,
        stroke: '#000',
        'stroke-opacity': 0.6,
        'stroke-width': 0.2,
      }),
      rect(left, top, capWidth, capLength, { rx: 0.6, fill: 'url(#relief)' }),
      ...grip,
      slide ? '' : rect(left, along - 0.35, capWidth, 0.7, { fill: ink }),
    ],
    { transform: turned },
  );
}

/** A brass ball head, polished. */
function touchpoint({ x, y, d }) {
  const r = d / 2;
  return [
    shadow(x, y, r, 1.3),
    circle(x, y, r, { fill: 'url(#brass)', stroke: BRASS.dark, 'stroke-width': 0.14 }),
    circle(x - r * 0.3, y - r * 0.34, r * 0.13, { fill: '#fff', 'fill-opacity': 0.85 }),
    path(
      `M${spots([around([x, y], r * 0.72, 115)])}A${r * 0.72} ${r * 0.72} 0 0 1 ${spots([around([x, y], r * 0.72, 205)])}`,
      {
        fill: 'none',
        stroke: BRASS.light,
        'stroke-opacity': 0.55,
        'stroke-width': r * 0.11,
        'stroke-linecap': 'round',
      },
    ),
  ].join('');
}

/** A long black stick on a chrome pivot in a round well, seen leaning a little towards the viewer's side. */
function stickJoystick({ x, y, d }) {
  const r = d / 2,
    tip = y + r * 0.42,
    across = r * 0.4;
  const stick = (dx, dy, attributes) =>
    path(`M${x + dx} ${y + dy}L${x + dx} ${tip + dy}`, {
      'stroke-width': across,
      'stroke-linecap': 'round',
      ...attributes,
    });
  return [
    shadow(x, y, r),
    circle(x, y, r, { fill: '#141517' }),
    circle(x, y, r * 0.93, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.14 }),
    circle(x, y, r * 0.66, { fill: BORE, stroke: '#fff', 'stroke-opacity': 0.14, 'stroke-width': r * 0.04 }),
    circle(x, y - r * 0.08, r * 0.22, { fill: 'url(#nickel)' }),
    circle(x, y - r * 0.08, r * 0.22, { fill: 'url(#gloss)' }),
    stick(r * 0.12, r * 0.16, { stroke: '#000', 'stroke-opacity': 0.4 }),
    stick(0, 0, { stroke: '#1b1d1f' }),
    circle(x, tip, across / 2, { fill: '#232528', stroke: '#000', 'stroke-width': r * 0.025 }),
    circle(x, tip, across / 2, { fill: 'url(#gloss)', 'fill-opacity': 0.5 }),
  ].join('');
}

/** A round base with a boot and a short stick. */
function joystick(part) {
  if (part.grip === 'stick') return stickJoystick(part);
  const { x, y, d } = part,
    r = d / 2;
  return [
    shadow(x, y, r),
    circle(x, y, r, { fill: '#17181a' }),
    circle(x, y, r * 0.96, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.1 }),
    circle(x, y, r * 0.56, { fill: '#232528', stroke: '#000', 'stroke-width': r * 0.04 }),
    circle(x, y, r * 0.3, { fill: 'url(#nickel)' }),
    circle(x, y, r * 0.3, { fill: 'url(#gloss)' }),
  ].join('');
}

/** A capacitive key without artwork of its own: a flat plated ring. */
const touchpad = ({ x, y, d }) =>
  circle(x, y, d / 2 - 0.2, { fill: '#8a8d90', 'fill-opacity': 0.22, stroke: '#b9bcbe', 'stroke-width': 0.35 });

const DRAW = { jack, knob, toggle, button, joystick, fader: slotted, slide: slotted, touchpoint, touchpad };

/** The glass of a display, dark or tinted until the description prints something on it. */
export const drawScreen = ({ x, y, width, height, color }) => {
  const glass = attributes => rect(x, y, width, height, { rx: 0.5, ...attributes });
  return (
    rect(x - 0.4, y - 0.4, width + 0.8, height + 0.8, { rx: 0.9, fill: '#050607' }) +
    (color
      ? glass({ fill: color }) + glass({ fill: 'url(#glass)', 'fill-opacity': 0.35 })
      : glass({ fill: 'url(#glass)' }))
  );
};

/** What the tool goes into: a cross, one slot or a hex socket, turned `angle` degrees. */
function recess(x, y, r, drive, angle) {
  const dark = { stroke: '#000', 'stroke-opacity': 0.6, 'stroke-width': r * 0.2, 'stroke-linecap': 'round' };
  if (drive === 'hex')
    return path(`M${spots(Array.from({ length: 6 }, (_, index) => around([x, y], r * 0.5, index * 60 + angle)))}Z`, {
      fill: '#000',
      'fill-opacity': 0.75,
    });
  if (drive === 'slot')
    return path(`M${spots([around([x, y], r * 0.78, angle), around([x, y], r * 0.78, angle + 180)])}`, {
      ...dark,
      'stroke-width': r * 0.24,
    });
  return path(`M${x - r * 0.5} ${y}h${r}M${x} ${y - r * 0.5}v${r}`, dark);
}

/** A screw on the panel that holds no rail: a round head, bright unless a colour is given. */
export function drawScrewHead({ x, y, diameterMm: d, color, drive, turn = 0 }) {
  const r = d / 2;
  return [
    shadow(x, y, r, 0.8),
    circle(x, y, r, { fill: color ?? 'url(#nickel)', stroke: '#2e3134', 'stroke-width': 0.2 }),
    circle(x, y, r * 0.86, { fill: 'none', stroke: 'url(#relief)', 'stroke-width': r * 0.16 }),
    recess(x, y, r, drive, (turn * 180) / Math.PI),
  ].join('');
}

export const drawPart = part => (part.key && part.shape !== 'toggle' ? keycap(part) : DRAW[part.shape](part));

/**
 * What of a part is flat on the plate, for a view that builds the part itself: the dial under a knob, the collar under a
 * toggle, the slot of a fader, the ring of a touch key.
 */
export function drawFlat(part) {
  // A touch key is flat whatever its outline.
  if (part.key && part.shape !== 'toggle') return part.shape === 'touchpad' ? keycap(part) : '';
  if (part.shape === 'knob') return part.skirt?.ink ? skirtDial(part.x, part.y, part.d / 2, part.skirt) : '';
  if (part.shape === 'toggle') return part.collar ? toggleCollar(part) : '';
  if (part.shape === 'fader' || part.shape === 'slide') return slotTrack(part);
  return part.shape === 'touchpad' ? touchpad(part) : '';
}

/** The top of a key in its own colour, for lettering that lies on it: a view that builds the key lays this on its cap. */
export const drawCapTop = ({ x, y, key: [width, height], color, cap }) =>
  rect(x - width / 2, y - height / 2, width, height, { rx: 0.6, fill: color ?? cap });

/** What a lamp is, seen from the front, by its `shape`; a round dome without one. */
const LAMP_OUTLINES = {
  diamond: (x, y, r, attributes) =>
    path(`M${x} ${y - r * 1.25}L${x + r * 1.25} ${y}L${x} ${y + r * 1.25}L${x - r * 1.25} ${y}Z`, attributes),
  square: (x, y, r, attributes) => rect(x - r, y - r, r * 2, r * 2, { rx: r * 0.2, ...attributes }),
};

/** Every `shape` a lamp may have. */
export const LAMP_SHAPES = ['lens', ...Object.keys(LAMP_OUTLINES)];

/** The rings moulded into a clear lens. */
const lensRings = (x, y, r) =>
  [0.82, 0.6, 0.38, 0.16]
    .map(
      share =>
        circle(x, y, r * share, { fill: 'none', stroke: '#000', 'stroke-opacity': 0.28, 'stroke-width': r * 0.06 }) +
        circle(x, y, r * (share - 0.07), {
          fill: 'none',
          stroke: '#fff',
          'stroke-opacity': 0.6,
          'stroke-width': r * 0.05,
        }),
    )
    .join('');

/** A lamp of diameter `d`, or a bar `w` wide and `h` high. */
export function drawLed({ x, y, d = 2.6, w, h, color, lit, shape }) {
  if (w)
    return [
      lit ? rect(x - w / 2 - 0.5, y - h / 2 - 0.5, w + 1, h + 1, { rx: 0.7, fill: color, 'fill-opacity': 0.28 }) : '',
      rect(x - w / 2 - 0.15, y - h / 2 - 0.15, w + 0.3, h + 0.3, { rx: 0.35, fill: '#000', 'fill-opacity': 0.42 }),
      rect(x - w / 2, y - h / 2, w, h, { rx: 0.25, fill: color }),
      rect(x - w / 2, y - h / 2, w, h, { rx: 0.25, fill: 'url(#gloss)' }),
    ].join('');
  const r = d / 2,
    outline = LAMP_OUTLINES[shape] ?? circle;
  return [
    lit
      ? outline(x, y, r * 1.75, { fill: color, 'fill-opacity': 0.16 }) +
        outline(x, y, r * 1.35, { fill: color, 'fill-opacity': 0.28 })
      : '',
    outline(x, y, r * 1.2, { fill: '#000', 'fill-opacity': 0.42 }),
    outline(x, y, r, { fill: color }),
    outline(x, y, r, { fill: 'url(#face)' }),
    shape === 'lens' ? lensRings(x, y, r) : '',
    outline(x, y, r, { fill: 'url(#gloss)' }),
    circle(x - r * 0.3, y - r * 0.33, r * 0.2, { fill: '#fff', 'fill-opacity': 0.8 }),
  ].join('');
}
