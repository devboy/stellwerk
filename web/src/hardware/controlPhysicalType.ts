import type { Control } from '../generated/contracts.ts';

export type ControlPhysicalType = NonNullable<Control['physicalType']>;
export type ControlPhysicalDescriptor = Pick<Control, 'kind' | 'physicalType'>;

/** Resolves presentation-only hardware shape while preserving the canonical control kind. */
export function resolveControlPhysicalType(control: ControlPhysicalDescriptor): ControlPhysicalType | null {
  if (control.physicalType) return control.physicalType;
  if (control.kind === 'button') return 'pushbutton';
  if (control.kind === 'switch') return 'toggle';
  return null;
}

/** It can be turned or pressed to a position, which can be written down. A touch point is only there to be touched. */
export const hasSetting = (control: Pick<Control, 'kind'>): boolean => control.kind !== 'touchpoint';

/** What it is called in words. */
export const controlKindName = ({ kind }: Pick<Control, 'kind'>): string =>
  kind === 'touchpoint' ? 'touch point' : kind;

/** It is built as a knob that turns, with a cap on a body. */
export const isRound = (control: ControlPhysicalDescriptor): boolean =>
  control.kind === 'knob' || control.kind === 'encoder' || resolveControlPhysicalType(control) === 'rotary-selector';

/** It moves along a straight line, so it can be said which way: a lever or the cap of a slot. */
export function takesAxis(control: ControlPhysicalDescriptor): boolean {
  const shape = resolveControlPhysicalType(control);
  return control.kind === 'fader' || shape === 'toggle' || shape === 'slide';
}

/** Its cap runs in a slot. */
export const takesSlot = (control: ControlPhysicalDescriptor): boolean =>
  control.kind === 'fader' || resolveControlPhysicalType(control) === 'slide';

/** Its moving part is a lever or a cap, which can be made in a colour. */
export const takesColor = (control: ControlPhysicalDescriptor): boolean => takesAxis(control) || isRound(control);

/** Its dial or positions are printed round it, so the angles of both ends of its turn can be given. */
export const takesSweep = (control: ControlPhysicalDescriptor): boolean =>
  control.kind === 'knob' || resolveControlPhysicalType(control) === 'rotary-selector';

const MAX_RENDERED_ROTARY_DETENTS = 12;

/** Returns a bounded detent count for explicitly rotary selectors with an integral numeric range. */
export function rotarySelectorDetentCount(
  control: Pick<Control, 'kind' | 'physicalType' | 'min' | 'max' | 'step'>,
): number | null {
  if (
    resolveControlPhysicalType(control) !== 'rotary-selector' ||
    control.min === undefined ||
    control.max === undefined ||
    control.step === undefined ||
    !Number.isFinite(control.min) ||
    !Number.isFinite(control.max) ||
    !Number.isFinite(control.step) ||
    control.step <= 0 ||
    control.max <= control.min
  )
    return null;
  const intervalCount = (control.max - control.min) / control.step;
  const roundedIntervals = Math.round(intervalCount);
  if (
    !Number.isFinite(intervalCount) ||
    roundedIntervals < 1 ||
    Math.abs(intervalCount - roundedIntervals) > 1e-8 * Math.max(1, Math.abs(intervalCount))
  )
    return null;
  const count = roundedIntervals + 1;
  return count <= MAX_RENDERED_ROTARY_DETENTS ? count : null;
}
