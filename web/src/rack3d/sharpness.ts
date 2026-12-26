/** How many pixels the 3D picture gets. Only the user changes it: the picture never becomes coarser by itself, however slow a computer is. */
export type Sharpness = 'full' | 'lighter';

/** More than this many pixels per CSS pixel can't be told apart, but would have to be drawn. */
const MOST = 2;
/** With fewer pixels than this, text on the panels falls apart. */
const LIGHTER = 0.8;

export const pixelRatioFor = (sharpness: Sharpness, screen: number) =>
  Math.min(screen || 1, MOST) * (sharpness === 'full' ? 1 : LIGHTER);
