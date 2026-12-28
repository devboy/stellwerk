import { PICTURE_CODEC } from './codec.ts';
import { ffmpeg, probePicture, type Picture } from './ffmpeg.ts';
import { pictureFilters } from './picture.ts';

/** One shot of the film. Without a scene it is black under its layer, which then has to cover it. */
export type Shot = {
  frames: number;
  width: number;
  height: number;
  fps: number;
  scene?: string;
  layer?: string;
  out: string;
};

/** The shot's picture alone, encoded as the film has it. */
export async function encodeShot({ frames, width, height, fps, scene, layer, out }: Shot) {
  /** A file as input, once it is seen to fit the shot. */
  const file = async (path: string): Promise<[readonly string[], Picture]> => {
    const picture = await probePicture(path);
    if (picture.width !== width || picture.height !== height || picture.frames !== frames)
      throw new Error(
        `${path} is ${picture.width}x${picture.height}, ${picture.frames} frames; ` +
          `the shot is ${width}x${height}, ${frames} frames`,
      );
    return [['-i', path], picture];
  };
  const black: [readonly string[], Picture] = [
    ['-f', 'lavfi', '-i', `color=black:s=${width}x${height}:r=${fps}:d=${frames / fps},format=rgb24`],
    { path: 'black', width, height, frames, fps, pixelFormat: 'rgb24', fullRange: true },
  ];
  const [sceneInput, below] = scene ? await file(scene) : black,
    over = layer ? await file(layer) : undefined;
  await ffmpeg([
    ...sceneInput,
    ...(over?.[0] ?? []),
    ...['-filter_complex', pictureFilters(below, over?.[1])],
    ...['-map', '[picture]', '-r', String(fps), '-frames:v', String(frames)],
    ...PICTURE_CODEC,
    out,
  ]);
}
