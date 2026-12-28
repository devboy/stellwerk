/** How many pixels a picture has, and how large the app's interface is drawn in it. */
export type Format = { width: number; height: number; scale: number };

export const FRAMES_PER_SECOND = 60;

/** The interface is drawn at one and a half times its size, so that it can be read in a small player. */
export const WIDE: Format = { width: 1920, height: 1080, scale: 1.5 };
