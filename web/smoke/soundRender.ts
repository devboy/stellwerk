// Renders the app's sounds in Chrome into samples instead of a loudspeaker, with chance that repeats itself.
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { chromium } from 'playwright-core';
import type * as Player from '../src/sound/sounds.ts';
import type { Sound } from '../src/sound/sounds.ts';

export type Format = { sampleRate: number; seconds: number; channels: number };
/** Sounds played at once by one player, and the seed of everything it leaves to chance. */
export type Take = { plays: readonly Sound[]; seed: number };

/** One list of channels for every take, from the player the given `sounds.ts` exports. */
export async function renderSounds(source: string, format: Format, takes: readonly Take[]): Promise<Float32Array[][]> {
  const module = `data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(await readFile(source, 'utf8')))}`;
  const browser = await chromium.launch({ channel: 'chrome', executablePath: process.env.CHROME });
  try {
    const page = await browser.newPage(),
      rendered: Float32Array[][] = [];
    for (const take of takes) {
      const channels = await page.evaluate(renderInPage, { module, ...format, ...take });
      rendered.push(channels.map(samples => Float32Array.from(samples)));
    }
    return rendered;
  } finally {
    await browser.close();
  }
}

async function renderInPage({
  module,
  plays,
  seed,
  sampleRate,
  seconds,
  channels,
}: Format & Take & { module: string }) {
  let state = seed;
  // Mulberry32.
  Math.random = () => {
    let value = (state = (state + 0x6d2b79f5) | 0);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  const context = new OfflineAudioContext(channels, Math.ceil(sampleRate * seconds), sampleRate);
  // The player makes its own context, and wakes a suspended one, which an offline one refuses before it renders.
  context.resume = async () => {};
  window.AudioContext = function () {
    return context;
  } as unknown as typeof AudioContext;
  // Which player is only known at run time: the source is handed in.
  const { createSounds } = (await import(module)) as typeof Player;
  const sounds = createSounds();
  for (const sound of plays) sounds.play(sound);
  const buffer = await context.startRendering();
  return Array.from({ length: channels }, (_, channel) => Array.from(buffer.getChannelData(channel)));
}
