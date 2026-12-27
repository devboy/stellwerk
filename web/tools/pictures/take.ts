/**
 * Takes the pictures of one build:
 *
 *   node --experimental-strip-types web/tools/pictures/take.ts <site> <out> [--quick] [scene…]
 *
 * The site is a build for plain files at the root path, with test hooks. `report.ts` holds two such folders together.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { serveFolder } from '../../smoke/staticSite.ts';
import { SCENES, type Scene } from './scenes.ts';
import { openStudio } from './studio.ts';

const [folder, out, ...rest] = process.argv.slice(2);
if (!folder || !out) throw new Error('usage: take.ts <site> <out> [--quick] [scene…]');
const named = rest.filter(word => !word.startsWith('--')),
  quick = rest.includes('--quick');
const scenes = SCENES.filter(scene => (named.length ? named.includes(scene.name) : !quick || scene.quick));

async function take(browser: Browser, url: string, scene: Scene) {
  const studio = await openStudio(browser, url, scene.size ?? { width: 1440, height: 900 }, {
    desk: scene.desk,
    welcome: !!scene.welcome,
  });
  try {
    await scene.go?.(studio);
    const picture = await studio.still();
    if (studio.faults.length) throw new Error(studio.faults.join('; '));
    return picture;
  } finally {
    await studio.close();
  }
}

/** The pictures the public page shows while it loads and in a link to it, as `make still` would take them. */
function takeStills() {
  const still = resolve(import.meta.dirname, '../still.mjs'),
    files = ['still-opening.webp', 'still-preview.jpg'].map(file => join(out!, file));
  execFileSync(process.execPath, [still, resolve(folder!), ...files], { stdio: 'pipe', timeout: 300_000 });
}

let failed = 0;
/** One line about it, and on to the next: a picture that can't be taken must not hide the others. */
async function timed(name: string, work: () => Promise<void> | void) {
  const from = Date.now();
  try {
    await work();
    console.log(`taken   ${name.padEnd(14)} ${Math.round((Date.now() - from) / 1000)} s`);
  } catch (error) {
    failed++;
    console.log(`FAILED  ${name.padEnd(14)} ${error instanceof Error ? error.message.split('\n')[0] : error}`);
  }
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const site = await serveFolder(resolve(folder), '/'),
  browser = await chromium.launch({
    channel: 'chrome',
    executablePath: process.env.CHROME,
    args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars'],
  });
try {
  // One after the other: two pages drawing at once take the graphics card from each other.
  for (const scene of scenes)
    await timed(scene.name, async () =>
      writeFile(join(out, `${scene.name}.png`), await take(browser, site.url, scene)),
    );
  if (!named.length && !quick) await timed('stills', takeStills);
} finally {
  await browser.close();
  await site.close();
}
process.exit(failed ? 1 : 0);
