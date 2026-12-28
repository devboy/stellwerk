// The takes of the shots, filmed from the built app, and whether those that are there were filmed by the tool as it is
// now.
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Browser } from 'playwright-core';
import { WIDE } from '../format.ts';
import { contentOf, sourcesIn } from '../made.ts';
import { REPOSITORY, takeFolder } from '../places.ts';
import type { Shot } from '../shot.ts';
import { filmFile } from './encode.ts';
import { record } from './record.ts';
import { openBrowser } from './stage.ts';

const TOOL = join(import.meta.dirname, '..');
/** Everything that decides what a take shows, but for the app. */
const FILMED_BY = [
  ...['capture', 'shots', 'rack', 'hand'].flatMap(part => sourcesIn(join(TOOL, part))),
  ...['shot.ts', 'beats.ts', 'format.ts', 'chance.ts'].map(file => join(TOOL, file)),
];
/** Written into a take once it is whole. */
const markOf = (name: string) => join(takeFolder(name), 'filmed-by');

/** TRAILER_SITE names the build that is filmed, a relative one from the repository. */
function builtApp() {
  const site = resolve(REPOSITORY, process.env.TRAILER_SITE || 'build/trailer-site');
  if (!existsSync(join(site, 'index.html')))
    throw new Error(`there is no build to film in ${site}: \`make trailer-shoot\` makes one`);
  return site;
}

/** Films one shot into its folder, as `scene.mp4` with its plates beside it, and `scene.json`. */
async function film(browser: Browser, shot: Shot, site: string) {
  const out = takeFolder(shot.name),
    { format = WIDE, samples = 1, keep = 'mean', extras } = shot;
  await mkdir(out, { recursive: true });
  const plates = Object.keys(extras?.plates ?? {}).map(
      plate => [plate, filmFile(join(out, `scene.${plate}.mp4`))] as const,
    ),
    scene = await record(browser, shot, {
      format,
      pictures: filmFile(join(out, 'scene.mp4'), keep === 'mean' ? samples : 1),
      plates: Object.fromEntries(plates),
      extra: extras ? {} : undefined,
      samples,
      site,
    });
  await writeFile(join(out, 'scene.json'), `${JSON.stringify(scene)}\n`);
}

/** Films every shot anew. */
export async function filmTakes(shots: readonly Shot[]) {
  const site = builtApp(),
    by = await contentOf(TOOL, FILMED_BY),
    browser = await openBrowser();
  try {
    for (const shot of shots) {
      const began = performance.now();
      await rm(markOf(shot.name), { force: true });
      await film(browser, shot, site);
      await writeFile(markOf(shot.name), by);
      console.log(`filmed ${shot.name} in ${Math.round((performance.now() - began) / 1000)} s`);
    }
  } finally {
    await browser.close();
  }
}

/** Throws, naming them, unless every shot has a take that the tool as it is now has filmed. */
export async function checkTakes(shots: readonly Shot[]) {
  const by = await contentOf(TOOL, FILMED_BY),
    marks = await Promise.all(shots.map(({ name }) => readFile(markOf(name), 'utf8').catch(() => null))),
    bad = shots.flatMap(({ name }, index) =>
      marks[index] === by ? [] : [`${name} (${marks[index] === null ? 'missing' : 'stale'})`],
    );
  if (bad.length) throw new Error(`takes to film first, with \`make trailer-shoot\`: ${bad.join(', ')}`);
}
