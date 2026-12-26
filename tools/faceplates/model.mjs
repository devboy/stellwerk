// What a faceplate carries, merged from the library's facts and the module's description. Geometry comes from the same
// functions the app builds its 2D outlines and 3D parts with, so the print stays under the hardware.
import { concentricControlRings } from '../../web/src/hardware/concentricControls.ts';
import { portRadius, roundControlRadius, slotBody } from '../../web/src/hardware/controlOutline.ts';
import { resolveControlPhysicalType } from '../../web/src/hardware/controlPhysicalType.ts';
import { asDrawn } from '../../web/src/hardware/controlPose.ts';
import { panelScrews } from '../../web/src/hardware/panelScrews.ts';
import { isIndependentPhysicalControl } from '../../web/src/hardware/physicalControlBinding.ts';
import { socketReach } from '../../web/src/hardware/socketShapes.ts';
import { HP_MM } from '../../web/src/generated/contracts.ts';
import { LAMP_SHAPES } from './hardware.mjs';
import { HARDWARE, PLAIN_PANEL, TYPE } from './style.mjs';

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The part of the id that each `*` of the pattern stands for, or null where the pattern doesn't fit. `shape:pattern`
 * means only parts of that shape, for a jack and a control may share an id.
 */
export function captures(pattern, part) {
  const colon = pattern.indexOf(':'),
    ids = pattern.slice(colon + 1);
  if (colon >= 0 && pattern.slice(0, colon) !== part.shape) return null;
  const found = new RegExp(`^${ids.split('*').map(escape).join('(.*?)')}$`).exec(part.id);
  return found ? found.slice(1) : null;
}

/** Puts the captures back in place of each `*` of every string in a template. */
export function fill(template, values) {
  if (typeof template === 'string') {
    let index = 0;
    return template.replace(/\*/g, () => values[Math.min(index++, values.length - 1)] ?? '*');
  }
  if (Array.isArray(template)) return template.map(item => fill(item, values));
  if (template && typeof template === 'object')
    return Object.fromEntries(Object.entries(template).map(([key, value]) => [key, fill(value, values)]));
  return template;
}

/** What a rule of a description may say: how a part is named. What it is, the library says. */
const RULE_KEYS = new Set([
  'match',
  'label',
  'at',
  'gap',
  'labelStyle',
  'labelColor',
  'labelCap',
  'labelLength',
  'labelLead',
  'unnamed',
]);

/** Only what is said, so that the rest keeps its default. */
const said = entries =>
  Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== undefined && value !== ''));

/** Rules that say something unknown or fit no part, which is how a misspelling shows. */
export function ruleIssues(plate, rules) {
  return rules.flatMap(rule => [
    ...Object.keys(rule)
      .filter(key => !RULE_KEYS.has(key))
      .map(key => `a rule says "${key}", which means nothing`),
    ...[rule.match]
      .flat()
      .filter(pattern => !plate.parts.some(part => captures(pattern, part)))
      .map(pattern => `no part matches "${pattern}"`),
  ]);
}

/** Lamps of a shape there is none of, which would be drawn round. */
export function lampIssues(leds) {
  return leds
    .filter(({ shape }) => shape !== undefined && !LAMP_SHAPES.includes(shape))
    .map(({ x, y, shape }) => `the lamp at ${x} ${y} has the shape "${shape}", which means nothing`);
}

/** Everything the description says about one part; later rules count over earlier ones. */
function ruled(part, rules) {
  const said = {};
  for (const { match, ...rule } of rules) {
    for (const pattern of [match].flat()) {
      const found = captures(pattern, part);
      if (!found) continue;
      Object.assign(said, rule, rule.label === undefined ? {} : { label: fill(rule.label, found) });
      break;
    }
  }
  return said;
}

function jack(definition, port, rings) {
  return {
    id: port.id,
    kind: 'port',
    shape: 'jack',
    x: port.xMm,
    y: port.yMm,
    d: port.diameterMm ?? portRadius(definition, port, rings) * 2,
    name: port.label,
    direction: port.direction,
    ...said({
      color: port.color,
      nut: port.nut,
      sleeve: port.sleeveColor,
      nutColor: port.nutColor,
      turn: port.turnDeg,
      socket: port.socket,
    }),
  };
}

function actuator(definition, control, rings) {
  const type = resolveControlPhysicalType(control),
    slot = slotBody(definition, control, rings),
    { keycap } = control;
  const part = {
    id: control.id,
    kind: 'control',
    x: control.xMm,
    y: control.yMm,
    name: control.label,
    control,
    ...said({
      color: control.color,
      body: control.bodyColor,
      grip: control.grip,
      flutes: control.flutes,
      mark: control.mark,
      markColor: control.markColor,
      face: control.faceShare,
      skirt: control.skirt,
      bezel: control.bezel,
      collar: control.collar,
      drive: control.drive,
      nut: control.nut,
      nutColor: control.nutColor,
      metal: control.capFinish && control.capFinish === 'metal',
      clear: control.capFinish && control.capFinish === 'clear',
      angleDeg: control.axis === 'horizontal' ? 90 : control.angleDeg,
    }),
  };
  // Its cap stands where the library says it does by default, and else at the low end.
  if (slot)
    return {
      ...part,
      ...HARDWARE.fader,
      ...part,
      shape: type === 'slide' ? 'slide' : 'fader',
      slot,
      rest: asDrawn(control).travel,
    };
  const d = control.diameterMm ?? roundControlRadius(definition, control) * 2;
  if (control.kind === 'button') {
    const key = keycap && {
      key: [keycap.widthMm, keycap.heightMm],
      oval: keycap.oval,
      dish: keycap.dish,
      point: keycap.point,
      flat: keycap.flat,
    };
    return { ...HARDWARE.button, ...part, ...key, shape: type === 'touchpad' ? 'touchpad' : 'button', d };
  }
  if (control.kind === 'touchpoint') return { ...part, shape: 'touchpoint', d };
  if (control.kind === 'switch' && type !== 'rotary-selector')
    return {
      ...part,
      ...(keycap && { ...HARDWARE.rocker, key: [keycap.widthMm, keycap.heightMm] }),
      shape: 'toggle',
      d,
      lean: asDrawn(control).lean,
      ...said({ turn: control.turnDeg }),
    };
  const { turn } = asDrawn(control);
  return { ...HARDWARE.knob, ...part, shape: control.kind === 'joystick' ? 'joystick' : 'knob', d, turn };
}

/** Half the width and height the part covers on the panel. */
export function reach({ d, slot, key, socket, turn }) {
  if (key) return [key[0] / 2, key[1] / 2];
  if (socket) return socketReach({ d, socket, turn });
  if (!slot) return [d / 2, d / 2];
  const across = Math.max(slot.width, slot.capWidth) / 2,
    along = slot.length / 2,
    angle = (slot.angleDeg * Math.PI) / 180;
  const cos = Math.abs(Math.cos(angle)),
    sin = Math.abs(Math.sin(angle));
  return [across * cos + along * sin, across * sin + along * cos];
}

/**
 * The faceplate of one module: its size, colours, screws and every part with its appearance and printed name. Without a
 * description it is what the library alone says.
 */
export function faceplate(definition, description = {}) {
  const width = definition.hp * HP_MM,
    height = definition.panelHeightMm;
  const rings = concentricControlRings(definition.controls);
  const found = [
    ...definition.ports.map(port => jack(definition, port, rings)),
    ...definition.controls.filter(isIndependentPhysicalControl).map(control => actuator(definition, control, rings)),
  ];
  const parts = found.map(part => {
    const {
      label,
      at = 'below',
      gap,
      labelStyle,
      labelColor,
      labelCap,
      labelLength,
      labelLead,
      unnamed,
    } = ruled(part, description.parts ?? []);
    return { ...part, label, at, gap, labelStyle, labelColor, labelCap, labelLength, labelLead, unnamed };
  });
  return {
    id: definition.id,
    width,
    height,
    maker: description.maker ?? definition.manufacturer,
    name: description.name ?? definition.model,
    panel: { ...PLAIN_PANEL, ...description.panel },
    // A module's own weights and widths count over ours, except for the maker's name.
    type: Object.fromEntries(
      Object.entries(TYPE).map(([name, style]) => [
        name,
        name === 'maker' ? style : { ...style, ...description.type?.all, ...description.type?.[name] },
      ]),
    ),
    screws: panelScrews(definition),
    screwHeads: definition.screwHeads ?? [],
    sockets: (definition.sockets ?? []).map(({ socket, x, y, widthMm, turnDeg, color }) => ({
      socket,
      x,
      y,
      d: widthMm,
      turn: turnDeg,
      color,
    })),
    screwColor: definition.screwColor,
    screens: definition.screens ?? [],
    keyboard: definition.keyboard,
    parts,
    byId: new Map(parts.map(part => [part.id, part])),
  };
}
