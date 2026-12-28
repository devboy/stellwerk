// Pictures of the studio, held against each other.
import sharp from 'sharp';
import { differing } from '../tools/pictures/compare.ts';

const pixels = async (png: Buffer) => {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

/** The share of the picture that is another one. */
export const difference = async (one: Buffer, two: Buffer) => differing(await pixels(one), await pixels(two)).share;

/** The mean of all pixels, 0 to 255. */
export async function brightness(png: Buffer) {
  const { channels } = await sharp(png).removeAlpha().stats();
  return channels.reduce((sum, { mean }) => sum + mean, 0) / channels.length;
}
