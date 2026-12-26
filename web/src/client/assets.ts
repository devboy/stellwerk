import { backend } from '../backend/index.ts';
import type { Definition, PictureAddress } from '../generated/contracts.ts';

/** Where a module's picture is, or undefined when there is none to show and the panel has to be drawn. */
export function panelPicture(definition: Definition): PictureAddress | undefined {
  return backend().picture(definition);
}

/** The address of the picture as it was stored. */
export function panelAssetURL(definition: Definition): string | undefined {
  return panelPicture(definition)?.full;
}

/** True only when artwork provenance explicitly establishes anchor-to-image registration. */
export function isMappedPanelAsset(definition: Definition): boolean {
  return definition.panelAsset?.registration === 'mapped';
}

const DRAWING_SOURCE = /\.(?:ai|svg|eps|pdf|dxf)(?:$|[?#])/i;

/** True when the artwork comes from the maker's drawing of the bare panel, so it shows no knobs, jacks or switches. */
export function isPanelDrawing(definition: Definition): boolean {
  return DRAWING_SOURCE.test(definition.panelAsset?.source?.url ?? '');
}
