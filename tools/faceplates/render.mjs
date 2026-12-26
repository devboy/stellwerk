// Turns a drawing into pixels without a browser or anything installed on the system: resvg draws it and sharp encodes
// it, both shipped for Linux and macOS by their packages. Lettering is outlines, so no fonts are involved.
import { createRequire } from 'node:module';
import { plateMaterial } from './material.mjs';

const require = createRequire(new URL('../../web/package.json', import.meta.url));
const { Resvg } = require('@resvg/resvg-js');
const sharp = require('sharp');

/** A drawing states its size in millimetres, which resvg takes as CSS pixels at 96 to the inch. */
const CSS_PX_PER_MM = 96 / 25.4;
const WEBP = { quality: 86, effort: 2 };

/** The drawing at this many pixels per millimetre, laid over the material of `plate` if it is a faceplate's. */
export function raster(svg, pxPerMm, plate) {
  const image = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: pxPerMm / CSS_PX_PER_MM },
    font: { loadSystemFonts: false },
  }).render();
  const { width, height } = image,
    art = image.pixels;
  if (!plate) return { data: art, width, height, channels: 4 };
  const data = plateMaterial(plate, pxPerMm, width, height);
  // resvg's colours are already multiplied by their opacity.
  for (let from = 0, to = 0; from < art.length; from += 4, to += 3) {
    const opacity = art[from + 3];
    if (!opacity) continue;
    const under = (255 - opacity) / 255;
    data[to] = art[from] + data[to] * under + 0.5;
    data[to + 1] = art[from + 1] + data[to + 1] * under + 0.5;
    data[to + 2] = art[from + 2] + data[to + 2] * under + 0.5;
  }
  return { data, width, height, channels: 3 };
}

/** The pixels of `raster` as a picture, reduced to `size` if given. */
export function picture({ data, width, height, channels }, size) {
  const image = sharp(data, { raw: { width, height, channels } });
  return size ? image.resize(size.width, size.height, { fit: 'fill' }) : image;
}

/** Writes the drawing at this many pixels per millimetre, as a PNG or WebP by the file's ending. */
export async function render(svg, file, pxPerMm, plate) {
  const image = picture(raster(svg, pxPerMm, plate));
  await (file.endsWith('.png') ? image.png({ compressionLevel: 6 }) : image.webp(WEBP)).toFile(file);
}

/** Writes pixels as the pictures the app loads. */
export const encode = (pixels, file, size) => picture(pixels, size).webp(WEBP).toFile(file);
