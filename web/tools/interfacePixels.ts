import type { Declaration, Plugin } from 'postcss';

/** Whole lengths this short are lines. They stay whole pixels of the screen, or they would blur. */
const THICKEST_LINE_PX = 3;
const LENGTH = /(?<![\w.#-])(-?\d*\.?\d+)px\b/g;
/** Drawn in units of their own, or made for paper. */
const OTHER_UNITS = /\/rack2d\.css$|\/print\.css$/;

function following(px: number): string {
  const rem = `${+(px / 16).toFixed(5)}rem`;
  if (px === 0) return '0px';
  if (!Number.isInteger(px) || Math.abs(px) > THICKEST_LINE_PX) return rem;
  return px > 0 ? `max(1px, round(${rem}, 1px))` : `min(-1px, round(${rem}, 1px))`;
}

/**
 * Styles are written in the pixels of a 1600 x 1000 window. This turns each of them into a length that follows the size of
 * the root element, which the design kit sets for the window and the user's choice (see `design/scale.ts`).
 */
export function interfacePixels(): Plugin {
  const done = new WeakSet<Declaration>();
  return {
    postcssPlugin: 'interface-pixels',
    Declaration(declaration) {
      const file = declaration.source?.input.file ?? '';
      if (!file.includes('/src/') || OTHER_UNITS.test(file) || declaration.value.includes('url(')) return;
      const value = declaration.value.replace(LENGTH, (_, px: string) => following(Number(px)));
      // Setting a value lets every plugin look at it again, so only what changes is set, and what is done has no pixels left but those of a line.
      if (value !== declaration.value && !done.has(declaration)) {
        done.add(declaration);
        declaration.value = value;
      }
    },
  };
}
