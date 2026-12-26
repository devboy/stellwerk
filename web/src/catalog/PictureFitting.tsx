import { SelectField } from '../design';
import type { PanelImageRegistration } from '../hardware/panelImageMapping';
import { NumberField } from '../views/ui/NumberField';
import type { Registration } from './useRegistration';

const SIDES = ['x', 'y', 'width', 'height'] as const;
const CUT = {
  x: 'Cut from the left (px)',
  y: 'Cut from the top (px)',
  width: 'Cut width (px)',
  height: 'Cut height (px)',
};
const PLACE = {
  x: 'On the panel: left (mm)',
  y: 'On the panel: top (mm)',
  width: 'On the panel: width (mm)',
  height: 'On the panel: height (mm)',
};

/** For a picture that shows more than the panel, or stands sideways: which part of it is the panel, and where. */
export function PictureFitting({ registration, locked }: { registration: Registration; locked: boolean }) {
  const {
    sourceSizePx,
    setSourceSizePx,
    cropPx,
    setCropPx,
    sourceOrientationDeg,
    setSourceOrientationDeg,
    faceRectMm,
    setFaceRectMm,
    mapping,
  } = registration;
  return (
    <details className="catalog-fitting">
      <summary>Fit the picture to the panel</summary>
      <div className="form-group">
        <p className="k-small">
          Give the picture’s size in pixels, the part of it to cut out, and where on the panel that part lies, from the
          top left corner.
        </p>
        <div className="form-fields">
          <NumberField
            label="Picture width (px)"
            optional
            min="1"
            step="1"
            value={sourceSizePx.width || undefined}
            onValue={(width = 0) => setSourceSizePx(current => ({ ...current, width }))}
            disabled={locked}
          />
          <NumberField
            label="Picture height (px)"
            optional
            min="1"
            step="1"
            value={sourceSizePx.height || undefined}
            onValue={(height = 0) => setSourceSizePx(current => ({ ...current, height }))}
            disabled={locked}
          />
          <SelectField
            label="Turn"
            value={String(sourceOrientationDeg)}
            onChange={turn => setSourceOrientationDeg(Number(turn) as PanelImageRegistration['sourceOrientationDeg'])}
            disabled={locked}
          >
            <option value="0">Not turned</option>
            <option value="90">90° clockwise</option>
            <option value="180">Upside down</option>
            <option value="270">90° anticlockwise</option>
          </SelectField>
        </div>
        <div className="form-fields form-fields--pairs">
          {SIDES.map(side => (
            <NumberField
              key={side}
              label={CUT[side]}
              min="0"
              step="any"
              value={cropPx[side]}
              onValue={value => setCropPx(current => ({ ...current, [side]: value }))}
              disabled={locked}
            />
          ))}
        </div>
        <div className="form-fields form-fields--pairs">
          {SIDES.map(side => (
            <NumberField
              key={side}
              label={PLACE[side]}
              min="0"
              step="any"
              value={faceRectMm[side]}
              onValue={value => setFaceRectMm({ ...faceRectMm, [side]: value ?? 0 })}
              disabled={locked}
            />
          ))}
        </div>
        {!mapping && (
          <p className="k-small" role="status">
            Fill in the sizes to see how the picture lands on the panel.
          </p>
        )}
      </div>
    </details>
  );
}
