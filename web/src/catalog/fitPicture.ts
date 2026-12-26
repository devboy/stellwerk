import type { Definition, Source } from '../generated/contracts.ts';
import type { CatalogDraft } from './draftMerge';
import { applyRebase } from './panelAssetRebase';
import { normalizePanelImage } from './panelImageNormalization';
import { checkedSource, uploadFitted, type Permission } from './panelImageUpload';
import type { AnchorMove, FramedAsset } from './useAnchorMove';
import type { Registration } from './useRegistration';

type Options = {
  definition: Definition;
  draft: CatalogDraft;
  file: File;
  /** The fingerprint of the file, empty while it cannot be read. */
  sha256: string;
  registration: Registration;
  move: AnchorMove;
  source: Source;
  permission: Permission | '';
};

/** Fits a picked file to the panel and stores it. Returns what of the draft changes, with the jacks and controls moved if chosen. */
export async function fitPicture({
  definition,
  draft,
  file,
  sha256,
  registration: { mapping, transform },
  move,
  source,
  permission,
}: Options) {
  if (!mapping || !transform || !move.valid)
    throw new Error(
      move.choice === 'keep'
        ? 'Correct the fitting, so that every jack and control lies on the picture.'
        : 'Not every jack and control can be moved along with this fitting.',
    );
  if (!sha256) throw new Error('The file could not be read. Nothing was changed.');
  const checked = checkedSource(source);
  const stored = await uploadFitted(
    definition,
    await normalizePanelImage(file, mapping, transform),
    checked,
    permission,
  );
  const panelAsset: FramedAsset = { ...stored, originalFrame: { ...mapping.registration, sourceSha256: sha256 } };
  const moved = move.choice === 'rebase' && move.preview?.eligible ? move.preview.sites : null;
  return {
    panelAsset,
    panelSource: stored.source,
    ports: moved ? applyRebase(draft.ports, moved, 'port') : draft.ports,
    controls: moved ? applyRebase(draft.controls, moved, 'control') : draft.controls,
  };
}
