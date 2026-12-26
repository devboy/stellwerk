import type { Control, Definition } from '../generated/contracts';
import { physicalSites } from './anchors';
import type { CatalogDraft } from './draftMerge';
import { panelsToSave } from './panelsDraft';

/** A control that shares the spot of another is saved where that one is. */
export function controlsInPlace(controls: readonly Control[]): Control[] {
  const sites = physicalSites(controls);
  return controls.map(control => {
    const site = sites.get(control.id);
    return control.physicalBinding && site ? { ...control, xMm: site.xMm, yMm: site.yMm } : control;
  });
}

/** The module with what was edited in the form. */
export function definitionToSave(definition: Definition, draft: CatalogDraft, controls: Control[]): Definition {
  const { panelSource, ...edited } = draft;
  const panelAsset =
    edited.panelAsset &&
    (JSON.stringify(edited.panelAsset.source) === JSON.stringify(panelSource)
      ? edited.panelAsset
      : { ...edited.panelAsset, source: panelSource });
  return {
    ...definition,
    ...edited,
    controls,
    panelAsset,
    ...panelsToSave(draft, draft),
    manufacturer: draft.manufacturer.trim(),
    model: draft.model.trim(),
    variant: draft.variant.trim(),
    depthMm: draft.depthMm === '' ? undefined : draft.depthMm,
    passive: draft.passive || undefined,
    annotationStatus: draft.annotationStatus.trim(),
  };
}
