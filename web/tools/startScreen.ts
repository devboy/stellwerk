import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Plugin } from 'vite';
import { Mark, Wordmark } from '../src/design/logo.tsx';

const TOKENS = join(import.meta.dirname, '../src/design/tokens.css');

/** The theme's colours that the start screen needs before any stylesheet is there. */
function colours(tokens: string) {
  return ['--night', '--light', '--light-2', '--lamp']
    .map(name => {
      const value = new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1];
      if (!value) throw new Error(`tokens.css has no ${name}`);
      return `${name}: ${value};`;
    })
    .join(' ');
}

/** Sets the logo, its colours and the app's sentence into the start screen, so that all are there with the very first paint. */
export const startScreen = (description: string): Plugin => ({
  name: 'start-screen',
  transformIndexHtml: html =>
    html
      .replace('/* theme */', () => `:root { ${colours(readFileSync(TOKENS, 'utf8'))} }`)
      .replace('<!-- description -->', description)
      .replace('<!-- logo -->', () => [Mark, Wordmark].map(part => renderToStaticMarkup(createElement(part))).join('')),
});
