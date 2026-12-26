/**
 * Remembers whether this browser has drawn with this build's shaders before. The driver keeps finished shaders, so only
 * the first visit needs the careful warm-up. Without storage every visit counts as the first.
 */
export const SHADERS_KEY = 'stellwerk.shadersFinished';
/** The file name of the bundle carries a hash of its contents. */
const BUILD = import.meta.url;

export function shadersFinished() {
  try {
    return window.localStorage.getItem(SHADERS_KEY) === BUILD;
  } catch {
    return false;
  }
}

export function rememberShaders() {
  try {
    window.localStorage.setItem(SHADERS_KEY, BUILD);
  } catch {
    /* storage is optional */
  }
}
