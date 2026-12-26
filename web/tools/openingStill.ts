import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { SHADERS_KEY } from '../src/rack3d/shaderMemory.ts';

/** The first moment of the demonstration rack's arrival, soft. `still.mjs` renders it from the app. */
const PICTURE = join(import.meta.dirname, 'opening.webp');

/**
 * Puts that picture behind the start screen of the page without a server, on a first visit only: that shows the
 * demonstration rack, and only the first visit is kept waiting while the driver builds shaders.
 */
export function openingStill(): Plugin {
  const source = readFileSync(PICTURE);
  const name = `assets/opening-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.webp`;
  let base = '/';
  return {
    name: 'opening-still',
    apply: (_, { command, mode }) => command === 'build' && mode === 'static',
    configResolved(config) {
      base = config.base;
    },
    buildStart() {
      this.emitFile({ type: 'asset', fileName: name, source });
    },
    transformIndexHtml: html =>
      html.replace(
        '<div id="start">',
        opening => `${opening}
      <style>#start img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -1; animation: start-still .4s; } @keyframes start-still { from { opacity: 0; } }</style>
      <script>try { if (!localStorage.getItem('${SHADERS_KEY}')) document.currentScript.insertAdjacentHTML('beforebegin', '<img src="${base}${name}" alt="" fetchpriority="high">'); } catch {}</script>`,
      ),
  };
}
