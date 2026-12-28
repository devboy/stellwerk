// Title layers drawn from their sheets by the title page, one browser for all of them.
import { join } from 'node:path';
import { made, sourcesIn } from '../made.ts';
import { openBrowser, writeLayer } from './browser.ts';
import { bundlePage, type PageCode } from './bundle.ts';
import type { TitleSheet } from './sheet.ts';

const PAGE = new URL('./page/main.ts', import.meta.url);
const SOURCES = [...sourcesIn(import.meta.dirname), ...sourcesIn(join(import.meta.dirname, '../../../src/design'))];

export function titlePainter(marks: string) {
  let opened: Promise<[Awaited<ReturnType<typeof openBrowser>>, PageCode]> | undefined;
  return {
    async paint(sheet: TitleSheet, out: string) {
      await made(marks, out, sheet, SOURCES, async () => {
        const [browser, code] = await (opened ??= Promise.all([openBrowser(), bundlePage(PAGE)]));
        await writeLayer(browser, code, sheet, out);
      });
    },
    async close() {
      if (opened) await (await opened)[0].close();
    },
  };
}
