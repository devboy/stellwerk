import type { Size } from '../studio/formats.ts';
import { writeMp4, type EncodedFrame } from './mp4.ts';

export const FRAMES_PER_SECOND = 60;

/** Takes finished pictures one after another and turns them into a film phones can play. */
export type VideoWriter = {
  /** Takes the pixels in the layout NV12. */
  add(pixels: Uint8Array<ArrayBuffer>): Promise<void>;
  finish(): Promise<Blob>;
  cancel(): void;
};

/** Bits for each pixel of each frame. Fine print and cables need more than ordinary film; Instagram takes up to 25 Mbit/s. */
const BITS_PER_PIXEL = 0.17;
/** What a film gets that is downloaded by everybody who opens a page. */
export const FOR_THE_WEB = 0.055;
const KEY_EVERY_S = 2;
const MOST_WAITING = 6;
/** H.264 High, up to 1920 x 1080 at 60 frames, which every current phone plays. */
const CODEC = 'avc1.64002a';

const configFor = ({ width, height }: Size, bitsPerPixel = BITS_PER_PIXEL): VideoEncoderConfig => ({
  codec: CODEC,
  width,
  height,
  framerate: FRAMES_PER_SECOND,
  bitrate: Math.round(width * height * FRAMES_PER_SECOND * bitsPerPixel),
  latencyMode: 'quality',
  avc: { format: 'avc' },
});

const bytesOf = (source: AllowSharedBufferSource) =>
  ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
    : new Uint8Array(source);

export async function canWriteVideo(size: Size): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  return (await VideoEncoder.isConfigSupported(configFor(size)).catch(() => null))?.supported === true;
}

export function createVideoWriter(size: Size, bitsPerPixel?: number): VideoWriter {
  const frames: EncodedFrame[] = [],
    durationUs = 1e6 / FRAMES_PER_SECOND;
  let avcConfig: Uint8Array | undefined,
    failure: Error | undefined,
    added = 0;
  const encoder = new VideoEncoder({
    output(chunk, metadata) {
      const description = metadata?.decoderConfig?.description;
      if (description && !avcConfig) avcConfig = bytesOf(description).slice();
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      frames.push({ data, key: chunk.type === 'key', shownAt: Math.round(chunk.timestamp / durationUs) });
    },
    error(error) {
      failure = error;
    },
  });
  encoder.configure(configFor(size, bitsPerPixel));
  return {
    async add(pixels) {
      while (!failure && encoder.encodeQueueSize > MOST_WAITING) await new Promise(resolve => setTimeout(resolve, 2));
      if (failure) throw failure;
      const picture = new VideoFrame(pixels, {
        format: 'NV12',
        codedWidth: size.width,
        codedHeight: size.height,
        timestamp: Math.round(added * durationUs),
        duration: Math.round(durationUs),
        colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false },
      });
      encoder.encode(picture, { keyFrame: added % (KEY_EVERY_S * FRAMES_PER_SECOND) === 0 });
      picture.close();
      added += 1;
    },
    async finish() {
      await encoder.flush();
      encoder.close();
      if (failure) throw failure;
      if (!avcConfig) throw new Error('The browser did not describe the video it made.');
      return new Blob([writeMp4({ ...size, framesPerSecond: FRAMES_PER_SECOND, avcConfig, frames })], {
        type: 'video/mp4',
      });
    },
    cancel() {
      if (encoder.state !== 'closed') encoder.close();
      frames.length = 0;
    },
  };
}
