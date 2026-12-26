/** Colours of hardware that a definition can give as "#rrggbb", and what goes with them. */

/** A cap or grip that no colour is given for. */
export const BLACK_CAP = '#141517';
const LIGHT_MARK = '#f0efe9';
/** A clear cap without a colour. */
export const CLEAR_CAP = '#d6dade';

/** The share of a coloured jack's diameter that its metal nut takes; the collar is the rest. */
export const JACK_NUT_SHARE = 0.68;

export const colorValue = (color: string): number => Number.parseInt(color.slice(1), 16);
export const hexColor = (value: number): string => `#${value.toString(16).padStart(6, '0')}`;

/** The line that marks a cap: dark on a light one. */
export function markOn(cap: string): string {
  const value = colorValue(cap);
  return 0.299 * (value >> 16) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255) > 140 ? BLACK_CAP : LIGHT_MARK;
}
