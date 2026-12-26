import { useEffect, useState, type ChangeEvent, type Dispatch, type SetStateAction } from 'react';
import { panelAssetURL } from '../client/assets';
import type { Definition, Source } from '../generated/contracts.ts';
import { panelSites, unresolvedBindings } from './anchors';
import type { CatalogDraft } from './draftMerge';
import { panelImageProblem } from './panelImageProblem';
import { fitPicture } from './fitPicture';
import { checkedSource, uploadAsIs, type Permission } from './panelImageUpload';
import { useAnchorMove } from './useAnchorMove';
import { usePendingPicture } from './usePendingPicture';
import { useRegistration } from './useRegistration';

export type { Permission };

const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

type Options = {
  definition: Definition;
  draft: CatalogDraft;
  setDraft: Dispatch<SetStateAction<CatalogDraft>>;
  /** The draft as the module has it saved, to go back to. */
  saved: CatalogDraft;
};

/**
 * The picture of the faceplate while it is edited: the file that was picked but not yet taken over, how it is fitted
 * onto the panel, and the uploads that put it into the draft.
 */
export function usePanelImage({ definition, draft, setDraft, saved }: Options) {
  const update = <K extends keyof CatalogDraft>(key: K, value: CatalogDraft[K]) =>
    setDraft(prev => ({ ...prev, [key]: value }));
  const [message, setMessage] = useState('');
  const [permission, setPermission] = useState<Permission | ''>(definition.panelAsset?.permission ?? '');
  const [uploading, setUploading] = useState(false);
  const [opacity, setOpacity] = useState(40);
  const [loadFailed, setLoadFailed] = useState(false);
  const pending = usePendingPicture();
  const registration = useRegistration(draft.hp, draft.panelHeightMm);
  const { mapping } = registration;
  const outside = mapping
    ? panelSites(draft).filter(anchor => !mapping.envelopeMmToSourcePixel({ x: anchor.xMm, y: anchor.yMm }))
    : [];
  const anchorsFit = unresolvedBindings(draft.controls).length === 0 && outside.length === 0;
  const move = useAnchorMove(draft, registration, pending.sha256, anchorsFit);
  const assetUrl = panelAssetURL({ ...definition, panelAsset: draft.panelAsset });
  const source = pending.file && !pending.reusesSource ? pending.source : draft.panelSource;
  useEffect(() => {
    setLoadFailed(false);
  }, [draft.panelAsset?.path, pending.url]);

  /** Runs one upload at a time and says what went wrong with it. */
  const uploadingDo = async (work: () => Promise<void>) => {
    setUploading(true);
    try {
      await work();
    } catch (cause) {
      setMessage(messageOf(cause));
    } finally {
      setUploading(false);
    }
  };
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setMessage('Choose a PNG or JPEG picture.');
      return;
    }
    if (!permission) {
      setMessage('Say whose the picture is first.');
      return;
    }
    pending.pick(file);
    move.setChoice('keep');
    setLoadFailed(false);
    registration.forgetApplied();
    setMessage(`${file.name} is shown here and not yet taken over. Fit it to the panel, or use it as it is.`);
  };
  /** Takes over a picture that was stored, with what comes with it into the draft. */
  const takeOver = (
    fields: Pick<CatalogDraft, 'panelAsset' | 'panelSource'> & Partial<Pick<CatalogDraft, 'ports' | 'controls'>>,
    said: string,
  ) => {
    setDraft(previous => ({ ...previous, ...fields }));
    pending.markApplied();
    setMessage(said);
  };
  const useFitted = () =>
    uploadingDo(async () => {
      const { file, sha256 } = pending;
      if (!file) return;
      const fields = await fitPicture({ definition, draft, file, sha256, registration, move, source, permission });
      registration.markApplied();
      takeOver(
        fields,
        move.choice === 'rebase'
          ? 'The picture is in, and the jacks and controls moved with it. Save to keep it.'
          : 'The picture is in. Jacks and controls stayed where they were. Save to keep it.',
      );
    });
  const useAsItIs = () =>
    uploadingDo(async () => {
      if (!pending.file || registration.started) return;
      const panelAsset = await uploadAsIs(definition, pending.file, checkedSource(source), permission);
      setLoadFailed(false);
      registration.forgetApplied();
      takeOver(
        { panelAsset, panelSource: panelAsset.source },
        'The picture is in as it is. To fit it later, choose the file again. Save to keep it.',
      );
    });
  const cancel = () => {
    pending.drop();
    registration.clear();
    update('panelAsset', saved.panelAsset);
    update('panelSource', saved.panelSource);
    setMessage('Cancelled. The module has the picture it had.');
  };
  const restoreDrawn = () => {
    if (!window.confirm('Go back to the drawn faceplate? The picture is removed when you save.')) return;
    update('panelAsset', undefined);
    update('panelSource', { url: '', label: '' });
    registration.clear();
    pending.drop();
    setMessage('The drawn faceplate is back when you save.');
  };
  const choosePermission = (next: Permission) => {
    setPermission(next);
    if (draft.panelAsset && (!pending.file || pending.applied))
      update('panelAsset', { ...draft.panelAsset, permission: next });
  };
  const typeSource = (next: Source) => {
    if (pending.file) pending.typeSource(next);
    if (!pending.file || pending.applied) update('panelSource', next);
  };
  const waiting = Boolean(pending.file && !pending.applied);
  return {
    pendingPicture: pending,
    registration,
    move,
    permission,
    choosePermission,
    uploading,
    message,
    assetUrl,
    source,
    typeSource,
    previewURL: pending.url || assetUrl,
    loadFailed,
    setLoadFailed,
    opacity,
    setOpacity,
    outside,
    pick,
    useFitted,
    useAsItIs,
    cancel,
    restoreDrawn,
    /** A picked file that has not been taken over counts as a change. */
    pending: waiting,
    problem: () =>
      panelImageProblem({
        waiting,
        picture: Boolean(draft.panelAsset || pending.file),
        source: draft.panelAsset ? draft.panelSource : null,
        fitting: registration.started,
        fits: !!mapping,
        anchorsFit,
        applied: registration.applied,
      }),
  };
}

export type PanelImage = ReturnType<typeof usePanelImage>;
