import { Button, Slider, Toggle } from '../design';
import { hasPanelAssetProvenance, panelAssetSourceIsValid } from '../model/libraryDraft';
import { AnchorMoveChoice } from './AnchorMoveChoice';
import type { CatalogDraft } from './draftMerge';
import { SOURCE_PROBLEM } from './panelImageProblem';
import { PictureFitting } from './PictureFitting';
import type { PanelImage } from './usePanelImage';

/** The picture as it is, how it is fitted, and what can be done with it. */
export function PicturePreview({ image, draft, locked }: { image: PanelImage; draft: CatalogDraft; locked: boolean }) {
  const { pendingPicture, registration, move, source, assetUrl, previewURL, loadFailed, setLoadFailed } = image;
  const picked = pendingPicture.file,
    valid = panelAssetSourceIsValid(source);
  const sameFileWithSource =
    picked && draft.panelAsset && hasPanelAssetProvenance(draft.panelAsset.source) && move.sameFile;
  const bounds = `${draft.hp} HP × ${draft.panelHeightMm} mm`;
  return (
    <div className="catalog-faceplate-preview">
      {!valid && (
        <p className="library-blocker" role="alert">
          {SOURCE_PROBLEM}
        </p>
      )}
      {sameFileWithSource && (
        <Toggle
          label="This is the same file as before"
          detail="Keep its link and licence"
          on={pendingPicture.reusesSource}
          disabled={locked}
          onChange={pendingPicture.setReusesSource}
        />
      )}
      {draft.panelAsset && assetUrl && (
        <img
          className="catalog-canonical-measure"
          src={assetUrl}
          alt=""
          aria-hidden="true"
          onLoad={event =>
            move.measured({
              path: draft.panelAsset?.path ?? '',
              width: event.currentTarget.naturalWidth,
              height: event.currentTarget.naturalHeight,
            })
          }
        />
      )}
      {picked && registration.mapping && <AnchorMoveChoice move={move} locked={locked} />}
      <div className="catalog-faceplate-preview-image" aria-label="The picture">
        {previewURL && !loadFailed ? (
          <img
            src={previewURL}
            alt={pendingPicture.url ? 'The picture you chose' : 'The faceplate’s picture'}
            onError={() => setLoadFailed(true)}
          />
        ) : (
          <div className="catalog-asset-fallback" role="status">
            <strong>{loadFailed ? 'The picture cannot be shown' : 'No picture chosen'}</strong>
            <span>
              {loadFailed
                ? 'Choose it again, or go back to the drawn faceplate.'
                : 'Choose a picture to fit it to the panel.'}
            </span>
          </div>
        )}
        <span className="catalog-faceplate-bounds">Panel, {bounds}</span>
      </div>
      <Slider
        label="Picture strength on the panel drawing"
        shown={`${image.opacity}%`}
        min={0}
        max={100}
        value={image.opacity}
        onChange={image.setOpacity}
      />
      <PictureFitting registration={registration} locked={locked} />
      <div className="form-actions">
        {picked && registration.mapping && (
          <Button
            look="main"
            disabled={locked || !pendingPicture.sha256 || !move.valid || !valid}
            onClick={() => void image.useFitted()}
          >
            Use this picture
          </Button>
        )}
        {picked && !registration.started && (
          <Button disabled={locked || !valid} onClick={() => void image.useAsItIs()}>
            Use it as it is
          </Button>
        )}
        {picked && (
          <Button disabled={locked} onClick={image.cancel}>
            Cancel the new picture
          </Button>
        )}
        {registration.started && (
          <Button disabled={locked} onClick={registration.clear}>
            Clear the fitting
          </Button>
        )}
        {draft.panelAsset && (
          <Button look="remove" disabled={locked} onClick={image.restoreDrawn}>
            Back to the drawn faceplate…
          </Button>
        )}
      </div>
    </div>
  );
}
