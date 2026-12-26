// The two sizes the app asks for, in pixels per millimetre: as large as its texture limits let a print of this shape be.
import { CLOSE_LIMITS, DISPLAY_LIMITS } from '../../web/src/rack3d/panelTexture.ts';

function across(width, height, { maxHeight, maxEdge, maxPixels }) {
  const aspect = width / height;
  return Math.floor(Math.min(maxHeight, maxEdge / Math.max(aspect, 1), Math.sqrt(maxPixels / aspect))) / height;
}

/** `display` for whole modules in view, `close` for one seen from up close. */
export const pictureSizes = (width, height) => ({
  display: across(width, height, DISPLAY_LIMITS),
  close: across(width, height, CLOSE_LIMITS),
});

const ENDINGS = { full: '', display: '.display', bareFull: '.bare', bareDisplay: '.bare.display' };

/** The names the pictures of one drawing are kept under. */
export const keptNames = (stem, stamp) =>
  Object.fromEntries(Object.entries(ENDINGS).map(([size, ending]) => [size, `${stem}-${stamp}${ending}.webp`]));
/** The names they go by in the output. */
export const writtenNames = stem =>
  Object.fromEntries(Object.entries(ENDINGS).map(([size, ending]) => [size, `${stem}${ending}.webp`]));
