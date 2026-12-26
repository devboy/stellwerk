import type { Definition } from '../generated/contracts.ts';
import { panelPicture } from './assets.ts';

/** Height in pixels of the reduced copy kept of every larger panel image. */
const DISPLAY_COPY_HEIGHT = 1024;

/** Whether a reduced copy still has at least one pixel for every pixel on screen. It spans the panel's height or less. */
function displayCopySuffices(panelHeightMm: number, devicePixelsPerMm: number) {
  return devicePixelsPerMm * panelHeightMm <= DISPLAY_COPY_HEIGHT;
}

/** The smallest image of a panel that is still fully sharp at this size on screen. */
export function panelImageURL(definition: Definition, devicePixelsPerMm: number): string | undefined {
  const picture = panelPicture(definition);
  if (!picture) return undefined;
  return displayCopySuffices(definition.panelHeightMm, devicePixelsPerMm) ? picture.display : picture.full;
}
