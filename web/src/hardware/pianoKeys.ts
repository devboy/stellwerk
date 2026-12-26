import type { Keyboard } from '../generated/contracts.ts';

/** One key on its side, in millimetres from the top left corner of that: its middle across, and where it begins. */
export type PianoKey = { black: boolean; x: number; y: number; width: number; length: number };

/** The white notes in the order they come. */
const WHITES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
/**
 * The black key that follows a white one, by how far its middle lies right of the gap it sits over, in widths of a white
 * key: so all white keys of a group are equally wide between the black ones.
 */
const BLACK_AFTER: Partial<Record<(typeof WHITES)[number], number>> = { C: -0.1, D: 0.1, F: -0.145, G: 0, A: 0.145 };

/** As shares of the width that a white key and its gap take. */
const GAP = 0.04,
  BLACK_WIDTH = 0.58,
  BLACK_RISE = 0.5;

export const IVORY = '#f1efe6',
  EBONY = '#17181a';
/** How far white keys stand above their side where nothing says it. */
const WHITE_RISE_MM = 8;

/** Every note from the first on, and whether its key is black. */
const notes = ({ first, keys }: Keyboard) => {
  const found: { white: (typeof WHITES)[number]; black: boolean }[] = [];
  for (let at = WHITES.indexOf(first); found.length < keys; at += 1) {
    const white = WHITES[at % WHITES.length]!;
    found.push({ white, black: false });
    if (white in BLACK_AFTER && found.length < keys) found.push({ white, black: true });
  }
  return found;
};

/** How wide a white key is with its gap. */
export const pitchOf = (keyboard: Keyboard) => keyboard.widthMm / notes(keyboard).filter(({ black }) => !black).length;

/** How far the white and the black keys stand above the side. */
export function keyRises(keyboard: Keyboard) {
  const white = keyboard.riseMm ?? WHITE_RISE_MM;
  return { white, black: white + pitchOf(keyboard) * BLACK_RISE };
}

/** The keys of a keyboard, the white ones first, for black ones lie over them. */
export function pianoKeys(keyboard: Keyboard): PianoKey[] {
  const { x, y, whiteMm, blackMm } = keyboard,
    pitch = pitchOf(keyboard);
  let whites = 0;
  const all = notes(keyboard).map(({ white, black }): PianoKey => {
    if (black)
      return {
        black,
        x: x + pitch * (whites + BLACK_AFTER[white]!),
        y,
        width: pitch * BLACK_WIDTH,
        length: blackMm,
      };
    whites += 1;
    return { black, x: x + pitch * (whites - 0.5), y, width: pitch * (1 - GAP), length: whiteMm };
  });
  return [...all.filter(({ black }) => !black), ...all.filter(({ black }) => black)];
}
