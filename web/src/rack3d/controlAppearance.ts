import type { Control } from '../generated/contracts.ts';
import { colorValue, hexColor, markOn } from '../hardware/hardwareColor.ts';

export type BodyFinish = 'plastic' | 'metal';
export type ControlAppearance = {
  body: number;
  bodyFinish: BodyFinish;
  cap: number;
  capFinish: BodyFinish;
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
    finish: BodyFinish | undefined,
    tint: number,
    plainFinish: BodyFinish,
  ) => ({
    tint: stated ? colorValue(stated) : finish === 'metal' ? SILVER : tint,
    finish: finish ?? (stated ? 'plastic' : plainFinish),
  });
  const cap = surface(color, capFinish, plain.cap, plain.capFinish),
    body = surface(bodyColor, bodyFinish, plain.body, plain.bodyFinish);
  const pointer = color || capFinish === 'metal' ? colorValue(markOn(hexColor(cap.tint))) : plain.pointer;
  return { cap: cap.tint, capFinish: cap.finish, body: body.tint, bodyFinish: body.finish, pointer };
}
