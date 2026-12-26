// Draws one face at a time, on a thread of its own.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { HP_MM } from '../../web/src/generated/contracts.ts';
import { compose } from './compose.mjs';
import { encode, raster } from './render.mjs';
import { keptNames, pictureSizes } from './sizes.mjs';

// Every core already draws a face of its own.
createRequire(new URL('../../web/package.json', import.meta.url))('sharp').concurrency(1);

/** A picture under its name is a whole one, also after a run that was cut off. */
async function write(pixels, file, size) {
  await encode(pixels, `${file}.part`, size);
  await rename(`${file}.part`, file);
}

/** Answers with the stamp of the drawing, and whether its pictures had to be made: not if this very drawing is kept. */
parentPort.on('message', async ({ look, definition, description, stem }) => {
  const drawing = compose(definition, description, look),
    width = definition.hp * HP_MM,
    height = definition.panelHeightMm;
  const sizes = pictureSizes(width, height),
    small = { width: Math.round(width * sizes.display), height: Math.round(height * sizes.display) };
  const stamp = createHash('sha256')
    .update(workerData.pixelKey)
    .update(JSON.stringify([drawing.svg, drawing.bare, drawing.plate, sizes, small]))
    .digest('hex')
    .slice(0, 12);
  const files = Object.fromEntries(
    Object.entries(keptNames(stem, stamp)).map(([size, name]) => [size, path.join(workerData.cache, name)]),
  );
  const drawn = !Object.values(files).every(existsSync);
  if (drawn)
    for (const [svg, full, display] of [
      [drawing.svg, files.full, files.display],
      [drawing.bare, files.bareFull, files.bareDisplay],
    ]) {
      const pixels = raster(svg, sizes.close, drawing.plate);
      await Promise.all([write(pixels, full), write(pixels, display, small)]);
    }
  parentPort.postMessage({ stamp, drawn });
});
