import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { build, type Rollup } from 'vite';
import type * as VoicePage from './appVoice.page.ts';
import type { AppSound } from './cues.ts';
import { attackOf, SAMPLE_RATE, type Take } from './signal.ts';

declare const appVoice: typeof VoicePage;

export type AppVoice = {
  take(sound: AppSound, seed: string): Promise<Take>;
  close(): Promise<void>;
};

/** Longer than the longest of the app's sounds. */
const TAKE_SECONDS = 0.4;
const PATIENCE_MS = 120_000;

async function bundle() {
  const built = (await build({
    configFile: false,
    root: fileURLToPath(new URL('../../..', import.meta.url)),
    logLevel: 'error',
    build: {
      write: false,
      minify: false,
      lib: {
        entry: fileURLToPath(new URL('appVoice.page.ts', import.meta.url)),
        formats: ['iife'],
        name: 'appVoice',
      },
    },
  })) as Rollup.RollupOutput[];
  return built[0].output[0].code;
}

/** The sounds of the app itself (web/src/sound/sounds.ts), rendered in Chrome; the hit is measured in each take. */
export async function openAppVoice(): Promise<AppVoice> {
  const code = await bundle(),
    browser = await chromium.launch({
      channel: 'chrome',
      executablePath: process.env.CHROME,
      headless: true,
      timeout: PATIENCE_MS,
    });
  const page = await browser.newPage();
  await page.addScriptTag({ content: code });
  return {
    async take(sound, seed) {
      const [left, right] = await page.evaluate(
          ([name, chosen, rate, seconds]) => appVoice.play(name, chosen, rate, seconds),
          [sound, seed, SAMPLE_RATE, TAKE_SECONDS] as const,
        ),
        rendered = { left: Float32Array.from(left), right: Float32Array.from(right) };
      return { sound: rendered, hit: attackOf(rendered).onset };
    },
    close: () => browser.close(),
  };
}
