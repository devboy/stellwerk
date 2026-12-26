import type { PanelAssetOriginalFrame, RectMm, RectPx, SizeMm, SizePx } from '../generated/contracts';
export type { RectMm, RectPx, SizeMm, SizePx };
export type PointMm = { x: number; y: number };
export type PointPx = { x: number; y: number };
export type PanelImageRegistration = Omit<PanelAssetOriginalFrame, 'sourceSha256'>;

export type PanelImageMapping = {
  registration: PanelImageRegistration;
  sourcePixelToEnvelopeMm(point: PointPx): PointMm | null;
  envelopeMmToSourcePixel(point: PointMm): PointPx | null;
};

function finitePositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

/** Builds a crop/orientation-to-face transform; pixel coordinates denote raster edges. */
export function makePanelImageMapping(registration: PanelImageRegistration): PanelImageMapping | null {
  const { sourceSizePx, cropPx, sourceOrientationDeg, envelopeMm, faceRectMm } = registration;
  if (
    !finitePositive(sourceSizePx.width) ||
    !finitePositive(sourceSizePx.height) ||
    !finitePositive(envelopeMm.width) ||
    !finitePositive(envelopeMm.height) ||
    ![cropPx.x, cropPx.y, cropPx.width, cropPx.height].every(Number.isFinite) ||
    cropPx.width <= 0 ||
    cropPx.height <= 0 ||
    cropPx.x < 0 ||
    cropPx.y < 0 ||
    cropPx.x + cropPx.width > sourceSizePx.width ||
    cropPx.y + cropPx.height > sourceSizePx.height ||
    ![0, 90, 180, 270].includes(sourceOrientationDeg) ||
    ![faceRectMm.x, faceRectMm.y, faceRectMm.width, faceRectMm.height].every(Number.isFinite) ||
    faceRectMm.width <= 0 ||
    faceRectMm.height <= 0 ||
    faceRectMm.x < 0 ||
    faceRectMm.y < 0 ||
    faceRectMm.x + faceRectMm.width > envelopeMm.width ||
    faceRectMm.y + faceRectMm.height > envelopeMm.height
  )
    return null;

  const { x: cx, y: cy, width: cw, height: ch } = cropPx;
  const { x: fx, y: fy, width: fw, height: fh } = faceRectMm;
  const sourceToOriented = (x: number, y: number): PointPx => {
    const u = x - cx,
      v = y - cy;
    switch (sourceOrientationDeg) {
      case 0:
        return { x: u, y: v };
      case 90:
        return { x: ch - v, y: u };
      case 180:
        return { x: cw - u, y: ch - v };
      case 270:
        return { x: v, y: cw - u };
    }
  };
  const orientedToSource = (x: number, y: number): PointPx => {
    switch (sourceOrientationDeg) {
      case 0:
        return { x: cx + x, y: cy + y };
      case 90:
        return { x: cx + y, y: cy + ch - x };
      case 180:
        return { x: cx + cw - x, y: cy + ch - y };
      case 270:
        return { x: cx + cw - y, y: cy + x };
    }
  };
  const rotated = sourceOrientationDeg === 90 || sourceOrientationDeg === 270;
  const ow = rotated ? ch : cw,
    oh = rotated ? cw : ch;
  return {
    registration,
    sourcePixelToEnvelopeMm(point) {
      if (
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        point.x < cx ||
        point.x > cx + cw ||
        point.y < cy ||
        point.y > cy + ch
      )
        return null;
      const p = sourceToOriented(point.x, point.y);
      return { x: fx + (p.x / ow) * fw, y: fy + (p.y / oh) * fh };
    },
    envelopeMmToSourcePixel(point) {
      if (
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        point.x < fx ||
        point.x > fx + fw ||
        point.y < fy ||
        point.y > fy + fh
      )
        return null;
      return orientedToSource(((point.x - fx) / fw) * ow, ((point.y - fy) / fh) * oh);
    },
  };
}

/** Physical whole-source contain fit; intentionally independent of integer canvas rounding. */
export function fitSourceContainRectMm(sourceSizePx: SizePx, envelopeMm: SizeMm): RectMm | null {
  if (
    !finitePositive(sourceSizePx.width) ||
    !finitePositive(sourceSizePx.height) ||
    !finitePositive(envelopeMm.width) ||
    !finitePositive(envelopeMm.height)
  )
    return null;
  const scale = Math.min(envelopeMm.width / sourceSizePx.width, envelopeMm.height / sourceSizePx.height);
  // Rounded, the side that fits may come out a trace larger than the envelope, and would then count as outside of it.
  const width = Math.min(envelopeMm.width, sourceSizePx.width * scale),
    height = Math.min(envelopeMm.height, sourceSizePx.height * scale);
  return { x: (envelopeMm.width - width) / 2, y: (envelopeMm.height - height) / 2, width, height };
}

/** Converts a world rectangle by independent canvas X/Y scales. */
export function mapEnvelopeRectToCanvasPx(rectMm: RectMm, envelopeMm: SizeMm, canvasSizePx: SizePx): RectPx | null {
  if (
    ![rectMm.x, rectMm.y, rectMm.width, rectMm.height].every(Number.isFinite) ||
    rectMm.width <= 0 ||
    rectMm.height <= 0 ||
    !finitePositive(envelopeMm.width) ||
    !finitePositive(envelopeMm.height) ||
    rectMm.x < 0 ||
    rectMm.y < 0 ||
    rectMm.x + rectMm.width > envelopeMm.width ||
    rectMm.y + rectMm.height > envelopeMm.height ||
    !finitePositive(canvasSizePx.width) ||
    !finitePositive(canvasSizePx.height)
  )
    return null;
  const sx = canvasSizePx.width / envelopeMm.width,
    sy = canvasSizePx.height / envelopeMm.height;
  return { x: rectMm.x * sx, y: rectMm.y * sy, width: rectMm.width * sx, height: rectMm.height * sy };
}
