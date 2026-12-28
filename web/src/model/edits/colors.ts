import type { Refusal } from './list.ts';
import { refuse } from './words.ts';

/** Why this is no colour of a cable, or null. None at all is fine where one is optional. */
export const colorRefusal = (color: string | undefined): Refusal | null =>
  color === undefined || /^#[0-9a-fA-F]{6}$/.test(color) ? null : refuse('A colour is written as #rrggbb');
