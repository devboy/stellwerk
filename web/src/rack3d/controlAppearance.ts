import type { Control } from '../generated/contracts.ts';
import { CLEAR_CAP, colorValue, hexColor, markOn } from '../hardware/hardwareColor.ts';

export type KnobFinish = NonNullable<Control['capFinish']>;
export type ControlAppearance = {
  body: number;
  bodyFinish: KnobFinish;
  cap: number;
  capFinish: KnobFinish;
  pointer: number;
};

export const DEFAULT_APPEARANCE: ControlAppearance = {
  body: 0x17191b,
  bodyFinish: 'plastic',
  cap: 0x1d2022,
  capFinish: 'plastic',
  pointer: 0xe9e9e4,
};
/** The tint of bare aluminium. */
const SILVER = 0xb2b5b8;

/** What the definition says about a knob counts before the plain look. */
export function statedAppearance(
  { color, capFinish, bodyColor, bodyFinish }: Control,
  plain: ControlAppearance,
): ControlAppearance {
  const surface = (
    stated: string | undefined,
    finish: KnobFinish | undefined,
    tint: number,
    plainFinish: KnobFinish,
  ) => ({
    tint: stated ? colorValue(stated) : finish === 'metal' ? SILVER : finish === 'clear' ? colorValue(CLEAR_CAP) : tint,
    finish: finish ?? (stated ? 'plastic' : plainFinish),
  });
  const cap = surface(color, capFinish, plain.cap, plain.capFinish),
    body = surface(bodyColor, bodyFinish, plain.body, plain.bodyFinish);
  const pointer = color || capFinish === 'metal' ? colorValue(markOn(hexColor(cap.tint))) : plain.pointer;
  return { cap: cap.tint, capFinish: cap.finish, body: body.tint, bodyFinish: body.finish, pointer };
}
