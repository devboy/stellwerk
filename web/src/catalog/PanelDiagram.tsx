import { useId } from 'react';
import { HP_MM, type Control, type Port } from '../generated/contracts.ts';
import { isIndependentPhysicalControl } from '../hardware/physicalControlBinding.ts';
import { physicalSites, type AnchorSelection } from './anchors';
import type { CatalogDraft } from './draftMerge';
import { controlDisplayLabel } from '../model/libraryDraft';
import type { PanelImage } from './usePanelImage';

type Props = {
  draft: CatalogDraft;
  image: PanelImage;
  selection: AnchorSelection | null;
  selected: Port | Control | undefined;
  onMove(xMm: number, yMm: number): void;
  onMessage(message: string): void;
  locked: boolean;
};

/** The panel with its anchors, and the picture under them. A click puts the selected anchor there. */
export function PanelDiagram({ draft, image, selection, selected, onMove, onMessage, locked }: Props) {
  const faceClipId = useId().replace(/:/g, '');
  const {
    previewURL: previewImageURL,
    loadFailed: assetLoadFailed,
    setLoadFailed: setAssetLoadFailed,
    opacity: faceplateOpacity,
  } = image;
  const { mapping: imageMapping, transform: imageTransform, faceRectMm, sourceSizePx } = image.registration;
  const pendingSourceURL = image.pendingPicture.url;
  const sites = physicalSites(draft.controls),
    selectedSite = selection?.kind === 'control' ? sites.get(selection.id) : undefined;
  return (
    <div className="catalog-diagram-wrap">
      <p className="k-small">
        Panel, {draft.hp} HP × {draft.panelHeightMm} mm
      </p>
      <svg
        className="catalog-diagram"
        viewBox={`0 0 ${Math.max(1, draft.hp * HP_MM)} ${Math.max(1, draft.panelHeightMm)}`}
        role="img"
        aria-label="Panel. Click to put the chosen jack or control there."
        onClick={e => {
          if (!selection || locked) return;
          if (selection.kind === 'control') {
            const selectedControl = draft.controls.find(control => control.id === selection.id);
            if (selectedControl?.physicalBinding) {
              const site = sites.get(selectedControl.id);
              onMessage(
                site
                  ? `${controlDisplayLabel(draft.controls, selectedControl)} sits on the same spot as ${site.label}. Choose ${site.label} to move it.`
                  : 'The spot of this control is missing, so it cannot be placed.',
              );
              return;
            }
          }
          const matrix = e.currentTarget.getScreenCTM();
          if (!matrix) return;
          const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
          if (point.x >= 0 && point.x <= draft.hp * HP_MM && point.y >= 0 && point.y <= draft.panelHeightMm) {
            const pixel = imageMapping?.envelopeMmToSourcePixel({ x: point.x, y: point.y });
            const mapped = imageMapping
              ? pixel && imageMapping.sourcePixelToEnvelopeMm(pixel)
              : { x: point.x, y: point.y };
            if (mapped) onMove(Math.round(mapped.x * 10) / 10, Math.round(mapped.y * 10) / 10);
            else onMessage('That spot lies outside the picture’s place on the panel.');
          }
        }}
      >
        <rect
          x="0"
          y="0"
          width={Math.max(1, draft.hp * HP_MM)}
          height={Math.max(1, draft.panelHeightMm)}
          rx="2"
          className="catalog-panel"
        />
        {(draft.panelAsset || pendingSourceURL) &&
          previewImageURL &&
          !assetLoadFailed &&
          imageMapping &&
          imageTransform && (
            <g opacity={faceplateOpacity / 100} pointerEvents="none">
              <defs>
                <clipPath id={faceClipId}>
                  <rect x={faceRectMm.x} y={faceRectMm.y} width={faceRectMm.width} height={faceRectMm.height} />
                </clipPath>
              </defs>
              <image
                href={previewImageURL}
                x="0"
                y="0"
                width={sourceSizePx.width}
                height={sourceSizePx.height}
                preserveAspectRatio="none"
                transform={`matrix(${imageTransform.a} ${imageTransform.b} ${imageTransform.c} ${imageTransform.d} ${imageTransform.e} ${imageTransform.f})`}
                clipPath={`url(#${faceClipId})`}
                onError={() => setAssetLoadFailed(true)}
              />
            </g>
          )}
        {(draft.panelAsset || pendingSourceURL) && previewImageURL && !assetLoadFailed && !imageMapping && (
          <image
            href={previewImageURL}
            x="0"
            y="0"
            width={draft.hp * HP_MM}
            height={draft.panelHeightMm}
            opacity={faceplateOpacity / 100}
            preserveAspectRatio="xMidYMid meet"
            pointerEvents="none"
            onError={() => setAssetLoadFailed(true)}
          />
        )}
        {[
          ...draft.ports.map(anchor => ({ ...anchor, anchorKind: 'port' as const })),
          ...draft.controls
            .filter(isIndependentPhysicalControl)
            .map(anchor => ({ ...anchor, anchorKind: 'control' as const })),
        ].map(anchor => {
          const active =
            (selection?.kind === anchor.anchorKind && selection.id === anchor.id) ||
            (anchor.anchorKind === 'control' && selectedSite?.id === anchor.id);
          const invalid = imageMapping && !imageMapping.envelopeMmToSourcePixel({ x: anchor.xMm, y: anchor.yMm });
          return (
            <g
              key={`${anchor.anchorKind}:${anchor.id}`}
              className="catalog-marker"
              transform={`translate(${anchor.xMm} ${anchor.yMm})`}
            >
              <circle
                r={anchor.anchorKind === 'port' ? 2.4 : 2}
                className={`${anchor.anchorKind} ${active ? 'active' : ''}${invalid ? ' registration-invalid' : ''}`}
              />
              <text x="3" y="1">
                {anchor.label}
              </text>
              <title>{anchor.label}</title>
            </g>
          );
        })}
      </svg>
      <p className="k-small" aria-live="polite">
        {selected
          ? `Click the panel to place ${selection?.kind === 'control' ? controlDisplayLabel(draft.controls, selected as Control) : selected.label}.`
          : 'Choose a jack or control to place it.'}
      </p>
    </div>
  );
}
