// Draws one face at a time, on a thread of its own.
import { rename } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { parentPort } from 'node:worker_threads';
import { HP_MM } from '../../web/src/generated/contracts.ts';
import { compose } from './compose.mjs';
import { encode, raster } from './render.mjs';
import { pictureSizes } from './sizes.mjs';

// Every core already draws a face of its own.
createRequire(new URL('../../web/package.json', import.meta.url))('sharp').concurrency(1);

/** A picture under its name is a whole one, also after a run that was cut off. */
async function write(pixels, file, size) {
  await encode(pixels, `${file}.part`, size);
  await rename(`${file}.part`, file);
}

parentPort.on('message', async ({ look, definition, description, files }) => {
  const drawing = compose(definition, description, look),
    width = definition.hp * HP_MM,
    height = definition.panelHeightMm;
  const sizes = pictureSizes(width, height),
    small = { width: Math.round(width * sizes.display), height: Math.round(height * sizes.display) };
  for (const [svg, full, display] of [
    [drawing.svg, files.full, files.display],
    [drawing.bare, files.bareFull, files.bareDisplay],
  ]) {
    const pixels = raster(svg, sizes.close, drawing.plate);
    await Promise.all([write(pixels, full), write(pixels, display, small)]);
  }
  parentPort.postMessage(null);
});
