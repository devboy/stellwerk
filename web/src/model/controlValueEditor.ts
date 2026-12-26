import type { Control } from '../generated/contracts';
import { resolveControlPhysicalType } from '../hardware/controlPhysicalType.ts';
import { validateControlValue } from './controlValueValidation.ts';

export type ControlValue = string | number | boolean;
export type ControlInputMode = 'boolean' | 'options' | 'number' | 'text';
export type ControlInputState = { mode: ControlInputMode; value: ControlValue; valid: boolean; error?: string };

function outOfRange({ min = -Infinity, max = Infinity }: Control, value: number): string | null {
  if (value >= min && value <= max) return null;
  return max === Infinity
    ? `Enter at least ${min}.`
    : min === -Infinity
      ? `Enter at most ${max}.`
      : `Enter a value from ${min} to ${max}.`;
}

export function controlInputState(
  control: Control,
  effective: ControlValue | undefined,
  draft: string,
): ControlInputState {
  const rotarySelector = resolveControlPhysicalType(control) === 'rotary-selector';
  const boolean =
    !rotarySelector && (typeof effective === 'boolean' || (control.kind === 'button' && !control.options?.length));
  const enumerated = !rotarySelector && Boolean(control.options?.length);
  if (boolean) return { mode: 'boolean', value: draft === 'true', valid: draft.length > 0 };
  if (enumerated) return { mode: 'options', value: draft, valid: draft.length > 0 };
  // Where a stick with two axes stands is written in words.
  if (control.kind === 'joystick') return { mode: 'text', value: draft, valid: draft.length > 0 };
  if (!draft.length) return { mode: 'number', value: 0, valid: false };

  const value = Number(draft);
  const incompatibleStoredRotaryValue =
    rotarySelector && effective !== undefined && typeof effective !== 'number' && draft === String(effective);
  if (incompatibleStoredRotaryValue) {
    return {
      mode: 'number',
      value,
      valid: false,
      error: 'The stored rotary-selector value is not numeric. Enter a valid detent to replace it.',
    };
  }
  const error = Number.isFinite(value)
    ? rotarySelector
      ? validateControlValue(control, value)
      : outOfRange(control, value)
    : 'Enter a number.';
  return { mode: 'number', value, valid: error === null, ...(error ? { error } : {}) };
}
