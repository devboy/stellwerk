import { MAX_TEXT_BYTES, type Control } from '../generated/contracts.ts';

/** Both angles of a knob or selector or neither, clockwise and less than a full circle apart. */
export function validSweep({ startDeg, endDeg }: Control): boolean {
  if (startDeg === undefined && endDeg === undefined) return true;
  return (
    startDeg !== undefined &&
    endDeg !== undefined &&
    startDeg >= -360 &&
    endDeg <= 360 &&
    startDeg < endDeg &&
    endDeg - startDeg < 360
  );
}

/** Why the server would refuse this value for the control, or null. The same rules as controlValueValid in Go. */
export function validateControlValue(control: Control, value: unknown): string | null {
  if (control.physicalType !== 'rotary-selector') return plainValueProblem(control, value);
  const { min, max, step, options } = control;
  if (
    typeof min !== 'number' ||
    !Number.isFinite(min) ||
    typeof max !== 'number' ||
    !Number.isFinite(max) ||
    min > max ||
    typeof step !== 'number' ||
    !Number.isFinite(step) ||
    step <= 0 ||
    (options?.some(option => option !== '') ?? false)
  ) {
    return 'Invalid rotary-selector descriptor';
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Rotary-selector value must be numeric';
  const rangeEpsilon = 1e-9 * Math.max(1, Math.abs(value), Math.abs(min), Math.abs(max));
  if (value < min - rangeEpsilon || value > max + rangeEpsilon) return 'Rotary-selector value is outside its range';
  const steps = (value - min) / step;
  if (Math.abs(steps - Math.round(steps)) > 1e-9 * Math.max(1, Math.abs(steps))) {
    return 'Rotary-selector value is off the step lattice';
  }
  return null;
}

function plainValueProblem({ kind, min = -Infinity, max = Infinity, options }: Control, value: unknown): string | null {
  if (typeof value === 'number')
    return Number.isFinite(value) && value >= min && value <= max ? null : 'Value is outside its range';
  if (typeof value === 'boolean') return kind === 'switch' || kind === 'button' ? null : 'Value must not be on or off';
  if (typeof value !== 'string' || new TextEncoder().encode(value).length > MAX_TEXT_BYTES)
    return 'Value cannot be saved';
  return !options?.length || options.includes(value) ? null : 'Value is not one of the options';
}
