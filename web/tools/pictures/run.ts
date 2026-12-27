/**
 * Takes the same pictures of two builds on this machine and says where they differ:
 *
 *   node --experimental-strip-types web/tools/pictures/run.ts <site before> <site after> <out> [--quick] [scene…]
 *
 * The sites are builds for plain files at the root path, with test hooks. `tools/release/pictures.sh` makes them.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import sharp from 'sharp';
import { serveFolder } from '../../smoke/staticSite.ts';
import { differing, type Pixels } from './compare.ts';
import { SCENES, type Scene } from './scenes.ts';
import { openStudio } from './studio.ts';

/** This share of a picture may differ: none does between two runs of the same build. */
const LIMIT = 0.0002;

const [before, after, out, ...rest] = process.argv.slice(2);
if (!before || !after || !out) throw new Error('usage: run.ts <site before> <site after> <out> [--quick] [scene…]');
const named = rest.filter(word => !word.startsWith('--'));
const scenes = SCENES.filter(scene =>
  named.length ? named.includes(scene.name) : !rest.includes('--quick') || scene.quick,
);

const pixels = async (png: Buffer): Promise<Pixels> => {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};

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

/** Before, after, and after with what differs in red, side by side. */
async function sideBySide(file: string, one: Buffer, two: Buffer, marked: Uint8Array) {
  const { data, width, height } = await pixels(two);
  const shown = Buffer.from(data);
  marked.forEach((mark, at) => mark && shown.set([255, 0, 60], at * 3));
  const marks = await sharp(shown, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer();
  await sharp({ create: { width: width * 3, height, channels: 3, background: '#000' } })
    .composite([one, two, marks].map((input, at) => ({ input, left: at * width, top: 0 })))
    .png()
    .toFile(file);
}

await mkdir(out, { recursive: true });
const sites = await Promise.all([before, after].map(folder => serveFolder(resolve(folder), '/')));
/** One line about two pictures of the same thing, and what differs kept beside them. */
async function hold(name: string, one: Buffer, two: Buffer, seconds: number) {
  const { share, marked } = differing(await pixels(one), await pixels(two));
  const over = share > LIMIT;
  if (over) await sideBySide(join(out!, `${name}.diff.png`), one, two, marked);
  failed += over ? 1 : 0;
  held++;
  console.log(`${over ? 'DIFFERS' : 'same   '} ${name.padEnd(14)} ${(share * 100).toFixed(4)} %  ${seconds} s`);
}

const browser = await chromium.launch({
  channel: 'chrome',
  executablePath: process.env.CHROME,
  args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars'],
});
let failed = 0,
  held = 0;
const started = Date.now();
try {
  for (const scene of scenes) {
    const from = Date.now();
    try {
      // One after the other: two pages drawing at once take the graphics card from each other.
      const one = await take(browser, sites[0]!.url, scene);
      const two = await take(browser, sites[1]!.url, scene);
      await writeFile(join(out, `${scene.name}.before.png`), one);
      await writeFile(join(out, `${scene.name}.after.png`), two);
      await hold(scene.name, one, two, Math.round((Date.now() - from) / 1000));
    } catch (error) {
      failed++;
      held++;
      console.log(`FAILED  ${scene.name.padEnd(14)} ${error instanceof Error ? error.message.split('\n')[0] : error}`);
    }
  }
  // The pictures the public page shows while it loads and in a link to it, as `make still` would take them.
  if (!named.length && !rest.includes('--quick')) {
    const from = Date.now();
    const still = resolve(import.meta.dirname, '../still.mjs');
    const taken = [before, after].map((site, at) => {
      const files = ['opening.webp', 'preview.jpg'].map(file => join(out, `${at ? 'after' : 'before'}.${file}`));
      execFileSync(process.execPath, [still, resolve(site), ...files], { stdio: 'pipe', timeout: 300_000 });
      return files;
    });
    for (const [index, name] of ['still-opening', 'still-preview'].entries())
      await hold(
        name,
        await readFile(taken[0]![index]!),
        await readFile(taken[1]![index]!),
        Math.round((Date.now() - from) / 1000),
      );
  }
} finally {
  await browser.close();
  await Promise.all(sites.map(site => site.close()));
}
console.log(`${held - failed} of ${held} the same in ${Math.round((Date.now() - started) / 1000)} s; ${out}`);
process.exit(failed ? 1 : 0);
