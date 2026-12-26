import type { SizeMm } from '../hardware/panelImageMapping.ts';
import { paintFinish, type PanelFinish } from './paintFinish.ts';
import { fitPanelTexture, type TextureLimits } from './panelTexture.ts';

export type TexelRequest = {
  id: number;
  /** Where the image is, or the image file itself. */
  image: string | Blob;
  /** Models expect their images this way up; everything else starts with the bottom row, as WebGL does. */
  topRowFirst?: boolean;
  /** For a panel: the physical size it is fitted to, and how large the result may get. Other images are taken as they are. */
  panel?: { envelope: SizeMm; limits: TextureLimits; finish: PanelFinish };
  /** Longer than this, in pixels, an image is made smaller. */
  longest?: number;
};
/** Texture data for WebGL, with straight alpha. */
export type Texels = { width: number; height: number; data: Uint8Array };
export type TexelReply = { id: number } & ({ texels: Texels } | { error: string });

async function download(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.blob();
}

/** Images are downloaded side by side, but decoded one after the other: each takes several times its final size meanwhile. */
let decoding: Promise<unknown> = Promise.resolve();

/** Decodes an image. The result needs no further work before it goes to the GPU. */
async function decode({ topRowFirst, panel, longest }: TexelRequest, file: Blob): Promise<Texels> {
  const source = await createImageBitmap(file);
  const shrink = longest ? Math.min(1, longest / Math.max(source.width, source.height)) : 1,
    whole = { width: Math.round(source.width * shrink), height: Math.round(source.height * shrink) };
  const placed = panel
    ? fitPanelTexture(source.width, source.height, panel.envelope, panel.limits)
    : { canvasWidth: whole.width, canvasHeight: whole.height, x: 0, y: 0, ...whole };
  if (!placed) throw new Error('unusable image size');
  const { canvasWidth: width, canvasHeight: height } = placed;
  const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('no 2D canvas');
  context.imageSmoothingQuality = 'high';
  if (!topRowFirst) {
    context.translate(0, height);
    context.scale(1, -1);
  }
  context.drawImage(source, placed.x, placed.y, placed.width, placed.height);
  source.close();
  if (panel) paintFinish(context, panel.finish, width / panel.envelope.width, !topRowFirst);
  return { width, height, data: new Uint8Array(context.getImageData(0, 0, width, height).data.buffer) };
}

async function read(request: TexelRequest): Promise<Texels> {
  const file = typeof request.image === 'string' ? await download(request.image) : request.image;
  const texels = decoding.then(() => decode(request, file));
  decoding = texels.catch(() => {});
  return texels;
}

self.onmessage = async ({ data: request }: MessageEvent<TexelRequest>) => {
  const { id } = request;
  try {
    const texels = await read(request);
    self.postMessage({ id, texels } satisfies TexelReply, { transfer: [texels.data.buffer] });
  } catch (error) {
    self.postMessage({ id, error: String(error) } satisfies TexelReply);
  }
};
