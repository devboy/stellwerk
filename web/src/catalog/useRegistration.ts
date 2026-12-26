import { useState } from 'react';
import { HP_MM } from '../generated/contracts.ts';
import { makePanelImageMapping, type PanelImageRegistration, type RectMm } from '../hardware/panelImageMapping';
import { panelImageAffineTransform } from './panelImageNormalization';

const NO_SIZE = { width: 0, height: 0 },
  NO_CROP = { x: 0, y: 0, width: 0, height: 0 };

/** How a picture is fitted onto the panel: which part of it, which way up, and where on the panel that part lies. */
export function useRegistration(hp: number, panelHeightMm: number) {
  const [sourceSizePx, setSourceSizePx] = useState(NO_SIZE);
  const [cropPx, setCropPx] = useState<PanelImageRegistration['cropPx']>(NO_CROP);
  const [sourceOrientationDeg, setSourceOrientationDeg] = useState<PanelImageRegistration['sourceOrientationDeg']>(0);
  // Null is the whole panel, which follows its size.
  const [faceRect, setFaceRect] = useState<RectMm | null>(null);
  /** The fitting that was last made into a picture. */
  const [appliedKey, setAppliedKey] = useState('');
  const envelopeMm = { width: hp * HP_MM, height: panelHeightMm };
  const whole = (rect: RectMm) =>
    rect.x === 0 && rect.y === 0 && rect.width === envelopeMm.width && rect.height === envelopeMm.height;
  const faceRectMm = faceRect ?? { x: 0, y: 0, ...envelopeMm };
  const values: PanelImageRegistration = { sourceSizePx, cropPx, sourceOrientationDeg, envelopeMm, faceRectMm };
  const mapping = makePanelImageMapping(values);
  const key = mapping ? JSON.stringify(mapping.registration) : '';
  return {
    ...values,
    setSourceSizePx,
    setCropPx,
    setSourceOrientationDeg,
    setFaceRectMm: (next: RectMm) => setFaceRect(whole(next) ? null : next),
    mapping,
    transform: mapping && panelImageAffineTransform(mapping),
    started:
      [
        sourceSizePx.width,
        sourceSizePx.height,
        cropPx.x,
        cropPx.y,
        cropPx.width,
        cropPx.height,
        sourceOrientationDeg,
      ].some(value => value !== 0) || !whole(faceRectMm),
    /** Whether the fitting as it is now is the one in the picture. */
    applied: appliedKey === key,
    markApplied() {
      setAppliedKey(key);
    },
    forgetApplied() {
      setAppliedKey('');
    },
    clear() {
      setSourceSizePx(NO_SIZE);
      setCropPx(NO_CROP);
      setSourceOrientationDeg(0);
      setFaceRect(null);
      setAppliedKey('');
    },
  };
}
export type Registration = ReturnType<typeof useRegistration>;
