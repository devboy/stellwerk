import { fitSourceContainRectMm, mapEnvelopeRectToCanvasPx, type SizeMm } from '../hardware/panelImageMapping.ts';

export type PanelTextureFit = {
  canvasWidth: number;
  canvasHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

/** How large a panel texture may get. Only the shape of the panel and these bounds decide its size. */
export type TextureLimits = { maxHeight: number; maxEdge: number; maxPixels: number };

/** Sharp at normal distances, 8 pixels per millimetre on a 3U panel. The server's reduced copies have the same height. */
export const DISPLAY_LIMITS: TextureLimits = { maxHeight: 1024, maxEdge: 4096, maxPixels: 4 * 1024 * 1024 };
/** For a module seen from up close: 16 pixels per millimetre, about as many as a screen shows of one at the closest zoom. */
export const CLOSE_LIMITS: TextureLimits = { maxHeight: 2048, maxEdge: 4096, maxPixels: 5 * 1024 * 1024 };

/** Computes the physical contain rectangle first, then maps it to bounded integer canvas axes. */
export function fitPanelTexture(
  imageWidth: number,
  imageHeight: number,
  envelopeMm: SizeMm,
  limits: TextureLimits,
): PanelTextureFit | null {
  if (
    ![imageWidth, imageHeight, envelopeMm.width, envelopeMm.height].every(Number.isFinite) ||
    imageWidth <= 0 ||
    imageHeight <= 0 ||
    envelopeMm.width <= 0 ||
    envelopeMm.height <= 0
  )
    return null;
  const panelAspect = envelopeMm.width / envelopeMm.height;
  if (!Number.isFinite(panelAspect) || panelAspect <= 0) return null;
  const scale = Math.min(
    limits.maxHeight,
    limits.maxEdge / Math.max(panelAspect, 1),
    Math.sqrt(limits.maxPixels / panelAspect),
  );
  const canvasHeight = Math.max(1, Math.floor(scale));
  const canvasWidth = Math.max(1, Math.min(limits.maxEdge, Math.floor(canvasHeight * panelAspect)));
  const worldRect = fitSourceContainRectMm({ width: imageWidth, height: imageHeight }, envelopeMm);
  if (!worldRect) return null;
  const rect = mapEnvelopeRectToCanvasPx(worldRect, envelopeMm, { width: canvasWidth, height: canvasHeight });
  if (!rect) return null;
  return { canvasWidth, canvasHeight, x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}
