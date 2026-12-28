// A page that draws type over the picture frame by frame, shown in Chrome and written as a film that keeps its alpha.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { chromium, type Browser } from 'playwright-core';
import { FRAMES_PER_SECOND } from '../format.ts';
import { FFMPEG } from '../mux/binaries.ts';
import type { PageCode } from './bundle.ts';

declare global {
  interface Window {
    /**
     * What a page offers: `mount` takes its sheet, `draw` shows one frame and returns a text that is the same whenever
     * the picture is.
     */
    titles: { mount(sheet: unknown): Promise<void>; draw(frame: number): string };
  }
}

type Sheet = { width: number; height: number; frames: number };

export const openBrowser = () =>
  chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME, headless: true });

/** Every frame of a sheet as a PNG with alpha; a frame that looks like the one before is not taken again. */
async function* framesOfPage(browser: Browser, code: PageCode, sheet: Sheet) {
  const context = await browser.newContext({ viewport: { width: sheet.width, height: sheet.height } });
  try {
    const page = await context.newPage(),
      problems: Error[] = [];
    page.on('pageerror', error => problems.push(error));
    await page.setContent('<!doctype html><meta charset="utf-8"><div id="titles"></div>');
    await page.addStyleTag({ content: code.style });
    await page.addScriptTag({ content: code.script });
    await page.evaluate(sheet => window.titles.mount(sheet), sheet);
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });

    let last: { key: string; png: Buffer } | undefined;
    for (let frame = 0; frame < sheet.frames; frame += 1) {
      const key = await page.evaluate(frame => window.titles.draw(frame), frame);
      if (problems.length) throw problems[0];
      if (key !== last?.key) {
        const { data } = await session.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
        last = { key, png: Buffer.from(data, 'base64') };
      }
      yield last.png;
    }
  } finally {
    await context.close();
  }
}

/** Draws a sheet with a page into a lossless film that keeps its alpha. */
export async function writeLayer(browser: Browser, code: PageCode, sheet: Sheet, out: string) {
  const encoder = spawn(
    FFMPEG,
    [
      ...['-v', 'error', '-y'],
      ...['-f', 'image2pipe', '-framerate', String(FRAMES_PER_SECOND), '-c:v', 'png', '-i', '-'],
      ...['-c:v', 'qtrle', '-pix_fmt', 'argb', out],
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const ended = once(encoder, 'close');
  await pipeline(Readable.from(framesOfPage(browser, code, sheet)), encoder.stdin);
  const [status] = await ended;
  if (status !== 0) throw new Error(`ffmpeg ended with ${status} writing ${out}`);
}
