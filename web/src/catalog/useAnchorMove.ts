import { useState } from 'react';
import { HP_MM, type Definition } from '../generated/contracts.ts';
import type { CatalogDraft } from './draftMerge';
import { rebasePanelAnchors, registrationChoiceIsValid, type RebaseFrame } from './panelAssetRebase';
import type { Registration } from './useRegistration';

export type PanelAsset = NonNullable<Definition['panelAsset']>;
export type FramedAsset = PanelAsset & { originalFrame?: RebaseFrame };

/**
 * Whether jacks and controls stay where they are when the picture is fitted anew, or move along with it. Moving along is
 * only offered for the very file the current picture was made from, as only then it is known where each of them was on it.
 */
export function useAnchorMove(
  draft: CatalogDraft,
  registration: Registration,
  pickedSha256: string,
  anchorsFit: boolean,
) {
  const [choice, setChoice] = useState<'keep' | 'rebase'>('keep');
  const [measured, setMeasured] = useState({ path: '', width: 0, height: 0 });
  const canonicalSizePx =
    measured.path === draft.panelAsset?.path
      ? { width: measured.width, height: measured.height }
      : { width: 0, height: 0 };
  const currentFrame = (draft.panelAsset as FramedAsset | undefined)?.originalFrame;
  const sameFile = Boolean(pickedSha256 && currentFrame && pickedSha256 === currentFrame.sourceSha256);
  const { mapping, sourceSizePx, cropPx, sourceOrientationDeg, faceRectMm } = registration;
  const envelopeMm = { width: draft.hp * HP_MM, height: draft.panelHeightMm };
  const preview =
    sameFile && canonicalSizePx.width > 0
      ? rebasePanelAnchors({
          sourceSha256: pickedSha256,
          frame: currentFrame,
          currentEnvelopeMm: envelopeMm,
          canonicalSizePx,
          nextRegistration: mapping?.registration ?? {
            sourceSizePx,
            cropPx,
            sourceOrientationDeg,
            envelopeMm,
            faceRectMm,
          },
          ports: draft.ports,
          controls: draft.controls,
        })
      : null;
  return {
    choice,
    setChoice,
    currentFrame,
    sameFile,
    preview,
    /** Told the size of the current picture once it has loaded. */
    measured: setMeasured,
    valid: registrationChoiceIsValid(choice, anchorsFit, preview),
  };
}
export type AnchorMove = ReturnType<typeof useAnchorMove>;
