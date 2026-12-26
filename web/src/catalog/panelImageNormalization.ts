import type { PanelImageMapping } from '../hardware/panelImageMapping';

type AffineTransform = { a: number; b: number; c: number; d: number; e: number; f: number };

export function panelImageAffineTransform(mapping: PanelImageMapping): AffineTransform | null {
  const { cropPx } = mapping.registration;
  const p00 = mapping.sourcePixelToEnvelopeMm({ x: cropPx.x, y: cropPx.y });
  const p10 = mapping.sourcePixelToEnvelopeMm({ x: cropPx.x + cropPx.width, y: cropPx.y });
  const p01 = mapping.sourcePixelToEnvelopeMm({ x: cropPx.x, y: cropPx.y + cropPx.height });
  if (!p00 || !p10 || !p01) return null;
  const a = (p10.x - p00.x) / cropPx.width,
    b = (p10.y - p00.y) / cropPx.width;
  const c = (p01.x - p00.x) / cropPx.height,
    d = (p01.y - p00.y) / cropPx.height;
  return { a, b, c, d, e: p00.x - a * cropPx.x - c * cropPx.y, f: p00.y - b * cropPx.x - d * cropPx.y };
}

export async function normalizePanelImage(
  file: File,
  mapping: PanelImageMapping,
  transform: AffineTransform,
): Promise<Blob> {
  const objectURL = URL.createObjectURL(file);
  const image = new Image();
  try {
    const loaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The selected source image could not be decoded.'));
    });
    image.src = objectURL;
    await loaded;
    const { sourceSizePx, envelopeMm, faceRectMm } = mapping.registration;
    if (image.naturalWidth !== sourceSizePx.width || image.naturalHeight !== sourceSizePx.height) {
      throw new Error(
        `Source dimensions must match the selected image (${image.naturalWidth} × ${image.naturalHeight} px).`,
      );
    }
    const maxPixels = 16_000_000,
      maxBytes = 32 * 1024 * 1024;
    let scale =
      Math.min(
        10,
        4096 / envelopeMm.width,
        4096 / envelopeMm.height,
        Math.sqrt(maxPixels / (envelopeMm.width * envelopeMm.height)),
      ) * 0.999;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('A 2D image surface is unavailable.');
    for (let attempt = 0; attempt < 7; attempt += 1, scale *= 0.5) {
      const width = Math.max(1, Math.round(envelopeMm.width * scale));
      const height = Math.max(1, Math.round(envelopeMm.height * scale));
      const scaleX = width / envelopeMm.width,
        scaleY = height / envelopeMm.height;
      canvas.width = width;
      canvas.height = height;
      context.beginPath();
      context.rect(faceRectMm.x * scaleX, faceRectMm.y * scaleY, faceRectMm.width * scaleX, faceRectMm.height * scaleY);
      context.clip();
      context.setTransform(
        transform.a * scaleX,
        transform.b * scaleY,
        transform.c * scaleX,
        transform.d * scaleY,
        transform.e * scaleX,
        transform.f * scaleY,
      );
      context.drawImage(image, 0, 0);
      const png = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          blob => (blob ? resolve(blob) : reject(new Error('The full-envelope PNG could not be encoded.'))),
          'image/png',
        ),
      );
      if (png.size <= maxBytes) return png;
    }
    throw new Error('The normalized PNG remains larger than the 8 MiB panel-image limit after downscaling.');
  } finally {
    URL.revokeObjectURL(objectURL);
  }
}
