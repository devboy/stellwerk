import type { Size } from '../studio/formats.ts';

export type PictureType = 'image/png' | 'image/jpeg';
export const EXTENSIONS: Record<PictureType, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };
/** High enough that networks, which compress every picture again, start from a clean one. */
const JPEG_QUALITY = 0.94;

/** Packs finished pixels into a file. It holds the picture and nothing about where or how it was made. */
export async function pictureFile(
  pixels: Uint8Array<ArrayBuffer>,
  { width, height }: Size,
  type: PictureType,
  quality = JPEG_QUALITY,
): Promise<Blob> {
  const canvas = document.createElement('canvas'),
    context = canvas.getContext('2d')!;
  canvas.width = width;
  canvas.height = height;
  context.putImageData(
    new ImageData(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength), width, height),
    0,
    0,
  );
  const blob = await new Promise<Blob | null>(resolve => {
    canvas.toBlob(resolve, type, quality);
  });
  // Browsers keep the memory of a canvas for a while unless it is made small.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('The browser could not save this picture. Try a smaller size.');
  return blob;
}
