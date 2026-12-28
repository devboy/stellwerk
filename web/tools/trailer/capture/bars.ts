import type { Page } from 'playwright-core';
import type { Shot } from '../shot.ts';

/** As `make still` takes them out; what the app shows at the rack and the pointer stays. */
const BARS = '.studio > :not(.rack-surface), .desk-plus';
/** The same bars, the layer of the signal diagram kept for its names alone. */
const BARS_BUT_NAMES = [
  '.studio > :not(.rack-surface, :has(> .signal-layer))',
  ':has(> .signal-layer) > :not(.signal-layer)',
  '.signal-layer > :not(.signal-name)',
  '.desk-plus',
].join();

/** Takes the app's bars out of the picture of a shot that doesn't want them. */
export function strip(page: Page, { bars }: Pick<Shot, 'bars'>) {
  if (bars === true) return;
  // Through the style object model, which the page's content policy leaves alone.
  return page.evaluate(
    selectors => {
      const bare = new CSSStyleSheet();
      bare.replaceSync(`${selectors} { display: none !important; }`);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, bare];
    },
    bars ? BARS_BUT_NAMES : BARS,
  );
}
