import type { Control, Instance } from '../generated/contracts.ts';
import { isRound, resolveControlPhysicalType, rotarySelectorDetentCount } from './controlPhysicalType.ts';

export type WrittenValue = Instance['values'][string] | undefined;
type Range = { low: number; high: number; /** Known for this control, and not only assumed. */ known: boolean };

/** How a knob or fader without a known range is drawn: numbered like the dials on a patch sheet. */
const DIAL: Range = { low: 0, high: 10, known: false };
/** A knob or selector whose angles aren't given turns from 7 to 5 o'clock. Degrees clockwise from 12. */
const SWEEP = { startDeg: -150, endDeg: 150 };

export function rangeOf({ kind, min, max }: Control): Range | null {
  if (min !== undefined && max !== undefined) return max > min ? { low: min, high: max, known: true } : null;
  return min === undefined && max === undefined && (kind === 'knob' || kind === 'fader') ? DIAL : null;
}

/** How far this value is from the low (0) to the high (1) end, or null where nobody can say. */
export function wayTo(control: Control, value: WrittenValue): number | null {
  if (value === undefined || value === null || value === '') return null;
  const options = control.options ?? [],
    index = options.indexOf(String(value));
  if (index >= 0) return options.length > 1 ? index / (options.length - 1) : null;
  if (typeof value === 'boolean') return control.kind === 'switch' ? Number(value) : null;
  const range = rangeOf(control),
    number = Number(value);
  return range && number >= range.low && number <= range.high ? (number - range.low) / (range.high - range.low) : null;
}

/** The clock angles of the ends of the turn, in degrees clockwise from 12. */
export const sweepOf = ({ startDeg = SWEEP.startDeg, endDeg = SWEEP.endDeg }: Control) => ({ startDeg, endDeg });

/** Radians clockwise from straight up, this far from the low (0) to the high (1) end of the turn. */
function angleAt(control: Control, way: number): number {
  const { startDeg, endDeg } = sweepOf(control);
  return ((startDeg + way * (endDeg - startDeg)) * Math.PI) / 180;
}

/** Radians a pointer is turned clockwise from straight up at this value, or null if it stays as it is drawn. */
export function turnAt(control: Control, value: WrittenValue): number | null {
  const way = isRound(control) ? wayTo(control, value) : null;
  return way === null ? null : angleAt(control, way);
}

/** Where a pointer is drawn. With nothing to show a knob rests mid-turn, and a selector at its first position. */
export const pointerAt = (control: Control, value: WrittenValue): number =>
  turnAt(control, value) ?? angleAt(control, resolveControlPhysicalType(control) === 'rotary-selector' ? 0 : 0.5);

/** The angles of the marks of a selector's positions, one each. Empty for everything else. */
export function detentAngles(control: Control): number[] {
  const count = rotarySelectorDetentCount(control);
  return count === null ? [] : Array.from({ length: count }, (_, index) => angleAt(control, index / (count - 1)));
}

/**
 * Where the lever of a switch stands at this value, from its low end (-1) to its high end (1), or null if it stays as it
 * is drawn. Low is down, or left on a horizontal switch.
 */
export function leanAt(control: Control, value: WrittenValue): number | null {
  const way = resolveControlPhysicalType(control) === 'toggle' ? wayTo(control, value) : null;
  return way === null ? null : way * 2 - 1;
}

/** Whether the control on the panel shows this value. */
export const showsValue = (control: Control, value: WrittenValue) =>
  turnAt(control, value) !== null ||
  leanAt(control, value) !== null ||
  ((control.kind === 'fader' || control.physicalType === 'slide') && wayTo(control, value) !== null);

/**
 * How a drawn faceplate shows a control that stands in it: as it is seen with nothing noted. A slider or fader stands
 * where the library says it does, everything else as in 3D, with knobs up and levers at their low end.
 */
export const asDrawn = (control: Control) => ({
  turn: pointerAt(control, undefined),
  lean: -1,
  travel: wayTo(control, control.default) ?? 0,
});
