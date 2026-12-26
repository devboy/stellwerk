import type { Control, Definition, Instance } from '../generated/contracts.ts';
import type { ConcentricControlRing } from './concentricControls.ts';
import { wayTo } from './controlPose.ts';
import { isIndependentPhysicalControl } from './physicalControlBinding.ts';
import { HP_MM } from '../generated/contracts.ts';

export const DEFAULT_PORT_DIAMETER_MM = 6;
export const DEFAULT_KNOB_DIAMETER_MM = 9;
const NEIGHBOUR_GAP_MM = 0.12;

export type SiteIdentity = { kind: 'port' | 'control'; id: string };

function onPanel(definition: Definition, x: number, y: number) {
  return x >= 0 && x <= definition.hp * HP_MM && y >= 0 && y <= definition.panelHeightMm;
}

/** Largest radius up to the request that stays on the panel. */
export function hardwareRadius(definition: Definition, x: number, y: number, requested: number): number {
  if (!onPanel(definition, x, y)) return 0;
  return Math.max(0, Math.min(requested, x, definition.hp * HP_MM - x, y, definition.panelHeightMm - y));
}

/** Panel-bounded radius that also leaves every neighbouring site its half of the space between them. */
export function separatedRadius(
  definition: Definition,
  x: number,
  y: number,
  requested: number,
  own: SiteIdentity,
  concentric: ReadonlyMap<string, ConcentricControlRing>,
): number {
  let radius = hardwareRadius(definition, x, y, requested);
  if (radius <= 0) return 0;
  for (const port of definition.ports) {
    if (own.kind === 'port' && own.id === port.id) continue;
    radius = Math.min(radius, Math.hypot(x - port.xMm, y - port.yMm) / 2 - NEIGHBOUR_GAP_MM);
  }
  for (const control of definition.controls) {
    if (!isIndependentPhysicalControl(control)) continue;
    if (own.kind === 'control' && own.id === control.id) continue;
    if (
      own.kind === 'control' &&
      concentric.has(own.id) &&
      concentric.has(control.id) &&
      x === control.xMm &&
      y === control.yMm
    )
      continue;
    radius = Math.min(radius, Math.hypot(x - control.xMm, y - control.yMm) / 2 - NEIGHBOUR_GAP_MM);
  }
  return Math.max(0, radius);
}

/** Which way a lever or cap travels from its low to its high end, in degrees clockwise from upright. */
export const travelDeg = ({ angleDeg, axis }: Pick<Control, 'angleDeg' | 'axis'>): number =>
  angleDeg ?? (axis === 'horizontal' ? 90 : 0);

/**
 * Turns an offset clockwise by this angle where Y points up, as in 3D. Where Y points down, as on the panel, this gives
 * the offset in the axes of a shape that is turned clockwise by the angle: across it and along it.
 */
export function turnedBy(angleDeg: number, x: number, y: number): [across: number, along: number] {
  const turn = (angleDeg * Math.PI) / 180,
    cos = Math.cos(turn),
    sin = Math.sin(turn);
  return [x * cos + y * sin, y * cos - x * sin];
}

/** How far a line through this spot, leaning by this angle, runs either way before it leaves the panel. */
function reachOnPanel(definition: Definition, x: number, y: number, angleDeg: number): number {
  const [across, along] = turnedBy(angleDeg, 0, 1).map(Math.abs);
  const sideways = across! > 1e-9 ? Math.min(x, definition.hp * HP_MM - x) / across! : Infinity;
  return Math.min(sideways, along! > 1e-9 ? Math.min(y, definition.panelHeightMm - y) / along! : Infinity);
}

/** Travel of an unmeasured fader, shortened where a jack or another control sits in line with it. */
export function faderLength(
  definition: Definition,
  controlId: string,
  x: number,
  y: number,
  concentric: ReadonlyMap<string, ConcentricControlRing>,
  angleDeg = 0,
): number {
  if (!onPanel(definition, x, y)) return 0;
  let halfLength = Math.min(9.5, reachOnPanel(definition, x, y, angleDeg));
  const halfWidth = separatedRadius(definition, x, y, 2.5, { kind: 'control', id: controlId }, concentric);
  const keepClear = (dx: number, dy: number, clearance: number) => {
    const [across, along] = turnedBy(angleDeg, dx, dy).map(Math.abs) as [number, number];
    if (across < clearance)
      halfLength = Math.min(halfLength, Math.max(0.35, along - Math.sqrt(clearance * clearance - across * across)));
  };
  for (const port of definition.ports) {
    keepClear(port.xMm - x, port.yMm - y, (port.diameterMm ?? DEFAULT_PORT_DIAMETER_MM) / 2 + 0.65);
  }
  for (const control of definition.controls) {
    if (!isIndependentPhysicalControl(control) || control.id === controlId) continue;
    const dx = control.xMm - x,
      dy = control.yMm - y;
    if (dx === 0 && dy === 0 && concentric.has(controlId) && concentric.has(control.id)) continue;
    keepClear(
      dx,
      dy,
      (control.kind === 'fader' ? 2.5 : (control.diameterMm ?? DEFAULT_KNOB_DIAMETER_MM) / 2) + halfWidth,
    );
  }
  return Math.max(0.7, halfLength * 2);
}

/** A printed slot and the cap that runs in it, in mm; `length` runs along the travel, which leans by `angleDeg`. */
export type Slot = { angleDeg: number; width: number; length: number; capWidth: number; capLength: number };

/** Slides and measured faders run in a slot; other controls have none. Neighbours never shorten it. */
export function slotFootprint(
  definition: Definition,
  control: Control,
  concentric: ReadonlyMap<string, ConcentricControlRing>,
): Slot | null {
  const slide = control.physicalType === 'slide';
  if (!slide && !(control.kind === 'fader' && control.travelMm)) return null;
  const { xMm: x, yMm: y } = control;
  const angleDeg = travelDeg(control);
  // A measured slot states its width as the diameter.
  const width =
    2 *
    (control.travelMm && control.diameterMm !== undefined
      ? hardwareRadius(definition, x, y, control.diameterMm / 2)
      : separatedRadius(definition, x, y, 2.3, { kind: 'control', id: control.id }, concentric));
  const length = onPanel(definition, x, y)
    ? Math.min(control.travelMm || 8, reachOnPanel(definition, x, y, angleDeg) * 2)
    : 0;
  return {
    angleDeg,
    width,
    length,
    ...capSize(control, length, Math.max(3.4, width * 0.85), slide ? Math.min(5.5, length * 0.6) : 6),
  };
}

/** The cap as measured, or else the one that suits its slot. It is never longer than the slot's travel. */
export function capSize(
  { capWidthMm, capLengthMm }: Control,
  length: number,
  usualWidth: number,
  usualLength: number,
): Pick<Slot, 'capWidth' | 'capLength'> {
  return { capWidth: capWidthMm ?? usualWidth, capLength: Math.min(length, capLengthMm ?? usualLength) };
}

/** Where the cap of a fader or slide is on its way, from the low (0) to the high (1) end of the slot. It rests at the low end. */
export const slotTravel = (control: Control, instance: Pick<Instance, 'values'>): number =>
  wayTo(control, instance.values[control.id]) ?? wayTo(control, control.default) ?? 0;
