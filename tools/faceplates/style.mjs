/** What every drawing starts from; a description changes what its maker does differently. */

/** Lettering in the app's open font. `cap` is the height of a capital in millimetres, `width` and `weight` are font axes. */
export const TYPE = {
  title: { cap: 5.2, weight: 800, width: 92, track: 0.02 },
  heading: { cap: 3.1, weight: 760, width: 90, track: 0.02 },
  label: { cap: 2.35, weight: 700, width: 84, track: 0.01 },
  small: { cap: 1.9, weight: 700, width: 82, track: 0.01 },
  // Every maker's name is set in this one plain style of ours, never after its own lettering.
  maker: { cap: 2, weight: 560, width: 100, track: 0.05 },
};

/** Line weights in millimetres, as silk screen prints them. */
export const STROKE = { hair: 0.24, rule: 0.34, frame: 0.52, heavy: 1 };

/** How far a label stands from the part it names. */
export const LABEL_GAP = 1.3;

/** A panel colour and the ink that reads on it, for a module whose description gives none. */
export const PLAIN_PANEL = { color: '#cfd0ce', ink: '#1c1e20', finish: 'brushed' };

export const METAL = { light: '#f3f2ee', mid: '#c3c4c2', dark: '#7d8082', edge: '#55585b' };
export const BRASS = { light: '#fbe9a8', mid: '#d0a54c', dark: '#8a6422' };
export const BORE = '#08090a';

/** What parts are made of when neither description nor library says. */
export const HARDWARE = {
  knob: { body: '#1b1d20' },
  button: { cap: '#1d2022' },
  rocker: { cap: '#1d1f22' },
  fader: { cap: '#141517' },
};
