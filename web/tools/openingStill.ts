import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { SHADERS_KEY } from '../src/rack3d/shaderMemory.ts';

/** The first moment of the demonstration rack's arrival, soft. `still.mjs` renders it from the app. */
const PICTURE = join(import.meta.dirname, 'opening.webp');

/**
 * Puts that picture behind the start screen, for a first visit of the public page only: it shows the demonstration rack,
 * and only the first visit is kept waiting while the driver builds shaders.
 */
export function openingStill(published: boolean): Plugin {
  const source = published ? readFileSync(PICTURE) : null;
  const name = source && `assets/opening-${createHash('sha256').update(source).digest('hex').slice(0, 8)}.webp`;
  let base = '/';
  return {
    name: 'opening-still',
    apply: 'build',
    configResolved(config) {
      base = config.base;
    },
    buildStart() {
      if (source) this.emitFile({ type: 'asset', fileName: name!, source });
    },
    transformIndexHtml: html =>
      source
        ? html.replace(
            '<div id="start">',
            opening => `${opening}
      <style>#start img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: -1; animation: start-still .4s; } @keyframes start-still { from { opacity: 0; } }</style>
      <script>try { if (!localStorage.getItem('${SHADERS_KEY}')) document.currentScript.insertAdjacentHTML('beforebegin', '<img src="${base}${name}" alt="" fetchpriority="high">'); } catch {}</script>`,
          )
        : html,
  };
}
