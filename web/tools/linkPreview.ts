import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** The demonstration rack at the size link previews expect. `still.mjs` renders it from the app. */
const PICTURE = join(import.meta.dirname, 'preview.jpg');
const NAME = 'assets/preview.jpg';
const TEXT =
  'Build your rack, patch it and share it, right in the browser. Made for a computer with a mouse and keyboard.';

/** What a chat or a forum shows of a link to the public page. It reads no script, and wants whole addresses. */
export function linkPreview(address: string, description: string): Plugin {
  const title = `Stellwerk: ${description[0]!.toLowerCase()}${description.slice(1)}`;
  const meta = (key: 'name' | 'property', value: string, content: string) => ({
    tag: 'meta',
    attrs: { [key]: value, content },
    injectTo: 'head' as const,
  });
  return {
    name: 'link-preview',
    apply: (_, { command, mode }) => command === 'build' && mode === 'static',
    buildStart() {
      this.emitFile({ type: 'asset', fileName: NAME, source: readFileSync(PICTURE) });
    },
    transformIndexHtml: () => [
      meta('name', 'description', TEXT),
      meta('property', 'og:type', 'website'),
      meta('property', 'og:title', title),
      meta('property', 'og:description', TEXT),
      meta('property', 'og:url', address),
      meta('property', 'og:image', `${address}${NAME}`),
      meta('property', 'og:image:type', 'image/jpeg'),
      meta('property', 'og:image:width', '1200'),
      meta('property', 'og:image:height', '630'),
      meta('property', 'og:image:alt', 'A eurorack with its cables, on a desk in a studio'),
      meta('name', 'twitter:card', 'summary_large_image'),
    ],
  };
}
