import type { Control, Definition, Keycap, Port } from '../generated/contracts.ts';
import {
  capSize,
  DEFAULT_KNOB_DIAMETER_MM,
  DEFAULT_PORT_DIAMETER_MM,
  faderLength,
  hardwareRadius,
  separatedRadius,
  slotFootprint,
  travelDeg,
  turnedBy,
  type Slot,
} from './controlFootprint.ts';
import { concentricControlRings, type ConcentricControlRing } from './concentricControls.ts';
import { resolveControlPhysicalType } from './controlPhysicalType.ts';
import { isIndependentPhysicalControl } from './physicalControlBinding.ts';
import { HP_MM } from '../generated/contracts.ts';

export type Outline =
  /** An inner radius makes it the outer ring of a concentric pair. */
  | { shape: 'circle'; radiusMm: number; innerRadiusMm: number }
  /** Sizes are its own, turned clockwise by `angleDeg`; a slot's height runs along its travel. */
  | { shape: 'rect'; halfWidthMm: number; halfHeightMm: number; cornerMm: number; angleDeg: number };

/** Half the width and height of the upright box around an outline that is turned by this much more than it says. */
export function halfExtents(outline: Outline, turnDeg = 0): [halfWidthMm: number, halfHeightMm: number] {
  if (outline.shape === 'circle') return [outline.radiusMm, outline.radiusMm];
  const { halfWidthMm: x, halfHeightMm: y } = outline,
    angle = outline.angleDeg + turnDeg;
  const [a, b] = turnedBy(angle, x, 0).map(Math.abs) as [number, number],
    [c, d] = turnedBy(angle, 0, y).map(Math.abs) as [number, number];
  return [a + c, b + d];
}

/** Whether a point, this far right of and below the middle of an outline, is inside it. */
export function outlineContains(outline: Outline, rightMm: number, downMm: number): boolean {
  if (outline.shape === 'circle') {
    const away = Math.hypot(rightMm, downMm);
    return away <= outline.radiusMm && away >= outline.innerRadiusMm;
  }
  const { halfWidthMm, halfHeightMm, cornerMm, angleDeg } = outline;
  const [across, along] = turnedBy(angleDeg, rightMm, downMm).map(Math.abs) as [number, number];
  return (
    across <= halfWidthMm &&
    along <= halfHeightMm &&
    Math.hypot(Math.max(0, across - halfWidthMm + cornerMm), Math.max(0, along - halfHeightMm + cornerMm)) <=
      cornerMm + 1e-9
  );
}

/** The corners of a key; an oval one has fully rounded ends. */
export function keycapCornerMm({ widthMm, heightMm, oval }: Keycap): number {
  return Math.min(oval ? Infinity : SLOT_CORNER_MM, widthMm / 2, heightMm / 2);
}

/** Keeps the order, except that parts sharing a centre go largest first: drawn so, the smaller one stays on top. */
export function smallerOnTop(controls: readonly Control[], outlines: ReadonlyMap<string, AnchorOutline>): Control[] {
  const centre = ({ xMm, yMm }: Control) => `${xMm}:${yMm}`;
  const size = ({ id }: Control) => {
    const [halfWidth, halfHeight] = halfExtents(outlines.get(id)!.body);
    return halfWidth * halfHeight;
  };
  const places = new Map(controls.map((control, index) => [centre(control), index]));
  return [...controls].sort((a, b) => places.get(centre(a))! - places.get(centre(b))! || size(b) - size(a));
}

export type AnchorOutline = {
  xMm: number;
  yMm: number;
  /** The outline of the part itself. */
  body: Outline;
  /** Runs a small distance outside the body, less where a neighbour is close. It is also the click area. */
  highlight: Outline;
  /** The size and resting place of the cap that runs in a slot. It is turned like the slot. */
  cap?: { xMm: number; yMm: number; halfWidthMm: number; halfHeightMm: number };
};

export type AnchorOutlines = {
  ports: ReadonlyMap<string, AnchorOutline>;
  controls: ReadonlyMap<string, AnchorOutline>;
};

const HIGHLIGHT_DISTANCE_MM = 1.2;
const NUT_DIAMETER_MM = 7.8;
const DEFAULT_JOYSTICK_DIAMETER_MM = 16;
const MAX_TOGGLE_RADIUS_MM = 3.5;
/** How far the corners of a slot or a key are rounded. */
const SLOT_CORNER_MM = 1;

type Rings = ReadonlyMap<string, ConcentricControlRing>;
type Placed = Omit<AnchorOutline, 'highlight'>;

const circle = (radiusMm: number, innerRadiusMm = 0): Outline => ({ shape: 'circle', radiusMm, innerRadiusMm });

/** The jack's nut. A jack without a measured size gets a real nut's, as far as there is room. */
export function portRadius(definition: Definition, port: Port, rings: Rings): number {
  const { xMm: x, yMm: y, diameterMm } = port;
  const radius = hardwareRadius(definition, x, y, (diameterMm ?? DEFAULT_PORT_DIAMETER_MM) / 2);
  if (radius <= 0 || diameterMm !== undefined) return radius;
  return Math.max(radius, separatedRadius(definition, x, y, NUT_DIAMETER_MM / 2, { kind: 'port', id: port.id }, rings));
}

/** The radius of a round control. */
export function roundControlRadius(definition: Definition, control: Control): number {
  const type = resolveControlPhysicalType(control),
    { xMm: x, yMm: y, diameterMm } = control;
  const fallback =
    control.kind === 'button' || control.kind === 'touchpoint'
      ? 8
      : control.kind === 'joystick'
        ? DEFAULT_JOYSTICK_DIAMETER_MM
        : type === 'rotary-selector' && control.kind === 'switch'
          ? 7
          : DEFAULT_KNOB_DIAMETER_MM;
  return hardwareRadius(
    definition,
    x,
    y,
    Math.min(type === 'toggle' ? MAX_TOGGLE_RADIUS_MM : Infinity, (diameterMm ?? fallback) / 2),
  );
}

/** The slot of a fader or slide, measured or estimated, or null for a control without one. */
export function slotBody(definition: Definition, control: Control, rings: Rings): Slot | null {
  const measured = slotFootprint(definition, control, rings);
  if (measured || control.kind !== 'fader') return measured;
  const { xMm: x, yMm: y } = control,
    angleDeg = travelDeg(control);
  const room = separatedRadius(definition, x, y, 2.5, { kind: 'control', id: control.id }, rings) * 2;
  const length = faderLength(definition, control.id, x, y, rings, angleDeg);
  return {
    angleDeg,
    width: Math.min(1.5, room),
    length,
    ...capSize(control, length, Math.max(room, Math.min(4.4, room * 1.2)), 6),
  };
}

function controlBody(definition: Definition, control: Control, rings: Rings, builtDiameterMm?: number): Placed {
  const { xMm, yMm } = control,
    slot = slotBody(definition, control, rings);
  const key = control.keycap;
  if (key)
    return {
      xMm,
      yMm,
      body: {
        shape: 'rect',
        halfWidthMm: key.widthMm / 2,
        halfHeightMm: key.heightMm / 2,
        cornerMm: keycapCornerMm(key),
        angleDeg: 0,
      },
    };
  if (!slot)
    return {
      xMm,
      yMm,
      body: circle(
        builtDiameterMm ? builtDiameterMm / 2 : roundControlRadius(definition, control),
        rings.get(control.id)?.innerRadiusMm,
      ),
    };
  const across = Math.max(slot.width, slot.capWidth);
  return {
    xMm,
    yMm,
    body: {
      shape: 'rect',
      halfWidthMm: across / 2,
      halfHeightMm: slot.length / 2,
      cornerMm: Math.min(SLOT_CORNER_MM, across / 2, slot.length / 2),
      angleDeg: slot.angleDeg,
    },
    cap: { xMm, yMm, halfWidthMm: slot.capWidth / 2, halfHeightMm: slot.capLength / 2 },
  };
}

/** Free space between two bodies; negative when they overlap. */
function spaceBetween(a: Placed, b: Placed): number {
  // Measured as the slot sees it, where one of them is one.
  const [first, second] = a.body.shape === 'rect' ? [a, b] : [b, a];
  const angleDeg = first.body.shape === 'rect' ? first.body.angleDeg : 0;
  const core = ({ body }: Placed) => {
    const [x, y] = halfExtents(body, -angleDeg);
    return body.shape === 'circle' ? { x: 0, y: 0, radius: body.radiusMm } : { x, y, radius: 0 };
  };
  const from = core(first),
    to = core(second);
  const [across, along] = turnedBy(angleDeg, second.xMm - first.xMm, second.yMm - first.yMm);
  const x = Math.abs(across) - from.x - to.x,
    y = Math.abs(along) - from.y - to.y;
  return (x < 0 && y < 0 ? Math.max(x, y) : Math.hypot(Math.max(0, x), Math.max(0, y))) - from.radius - to.radius;
}

function spaceToEdge({ xMm: x, yMm: y, body }: Placed, definition: Definition): number {
  const [halfWidth, halfHeight] = halfExtents(body);
  return Math.min(
    x - halfWidth,
    definition.hp * HP_MM - x - halfWidth,
    y - halfHeight,
    definition.panelHeightMm - y - halfHeight,
  );
}

function widen(body: Outline, distance: number): Outline {
  return body.shape === 'circle'
    ? { ...body, radiusMm: body.radiusMm + distance }
    : {
        ...body,
        halfWidthMm: body.halfWidthMm + distance,
        halfHeightMm: body.halfHeightMm + distance,
        cornerMm: body.cornerMm + distance,
      };
}

/**
 * The outlines of all jacks and controls on a module, on the unrotated panel. Everything that marks or hits one of them
 * uses these, in 2D and in 3D. `builtDiameters` are those of round controls as 3D built them, by control ID, where
 * that differs from the module data.
 */
export function anchorOutlines(definition: Definition, builtDiameters?: ReadonlyMap<string, number>): AnchorOutlines {
  const rings = concentricControlRings(definition.controls);
  const ports = new Map<string, Placed>(
    definition.ports.map(port => [
      port.id,
      { xMm: port.xMm, yMm: port.yMm, body: circle(portRadius(definition, port, rings)) },
    ]),
  );
  const controls = new Map<string, Placed>(
    definition.controls
      .filter(isIndependentPhysicalControl)
      .map(control => [control.id, controlBody(definition, control, rings, builtDiameters?.get(control.id))]),
  );
  const everything = [...ports.values(), ...controls.values()];
  const outline = (own: Placed): AnchorOutline => {
    let distance = Math.min(HIGHLIGHT_DISTANCE_MM, spaceToEdge(own, definition));
    for (const other of everything) {
      // A ring around this control touches it all the way round, but the ring itself is free to widen outwards.
      const encircled =
        own.body.shape === 'circle' &&
        own.body.innerRadiusMm > 0 &&
        other.xMm === own.xMm &&
        other.yMm === own.yMm &&
        other.body.shape === 'circle' &&
        other.body.radiusMm <= own.body.innerRadiusMm;
      if (other !== own && !encircled) distance = Math.min(distance, spaceBetween(own, other) / 2);
    }
    return { ...own, highlight: widen(own.body, Math.max(0, distance)) };
  };
  const all = (placed: ReadonlyMap<string, Placed>) => new Map([...placed].map(([id, own]) => [id, outline(own)]));
  return { ports: all(ports), controls: all(controls) };
}
