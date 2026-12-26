#!/usr/bin/env node
// Draws every face of a library into the pictures the app loads.
//
// Usage: node tools/faceplates/build.mjs <out dir> <library dir>…
//
// Writes a close and a small copy of each face, the same without the hardware for views that build their own, and
// index.json with their names by "maker/model" or "maker/model/variant". Pictures are kept in build/faces (or
// FACES_CACHE) by what they were made of, so only what changed is drawn again. A written file keeps its name from
// build to build, so that a page still open after a new version is out finds it; the index tells them apart with ?v=.
import { createHash } from 'node:crypto';
import { copyFile, link, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { descriptions } from './descriptions.mjs';
import { faces, modules } from './library.mjs';
import { toneOf } from './tone.mjs';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const SIZES = { full: '', display: '.display', bareFull: '.bare', bareDisplay: '.bare.display' };

/** A hash of everything but a face's own facts and description that decides what its drawing looks like. */
async function codeKey() {
  const hash = createHash('sha256');
  const own = (await readdir(path.join(repository, 'tools/faceplates'), { recursive: true }))
    .filter(name => name.endsWith('.mjs') && name !== 'draw.mjs' && name !== 'sheet.mjs')
    .map(name => `tools/faceplates/${name}`);
  const app = [
    'web/src/hardware/concentricControls.ts',
    'web/src/hardware/controlFootprint.ts',
    'web/src/hardware/controlOutline.ts',
    'web/src/hardware/controlPhysicalType.ts',
    'web/src/hardware/controlPose.ts',
    'web/src/hardware/hardwareColor.ts',
    'web/src/model/moduleLook.ts',
    'web/src/hardware/panelPoint.ts',
    'web/src/hardware/panelScrews.ts',
    'web/src/hardware/physicalControlBinding.ts',
  ];
  // The lock file stands for the versions of resvg, sharp and fontkit.
  for (const file of [
    ...own.sort(),
    ...app,
    'web/src/rack3d/panelTexture.ts',
    'web/src/design/fonts/StellwerkSans.woff2',
    'web/package-lock.json',
  ]) {
    hash.update(file).update(await readFile(path.join(repository, file)));
  }
  return hash.digest('hex');
}

/** Runs the jobs on every core; each worker takes the next as soon as it is free. */
async function inParallel(jobs) {
  const queue = [...jobs];
  await Promise.all(
    Array.from(
      { length: Math.min(availableParallelism(), queue.length) },
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL('worker.mjs', import.meta.url));
          const next = () => {
            const job = queue.shift();
            if (job) worker.postMessage(job);
            else worker.terminate().then(resolve);
          };
          worker.on('message', next).on('error', reject);
          next();
        }),
    ),
  );
}

const [out, ...libraries] = process.argv.slice(2);
if (!out || !libraries.length) throw new Error('Usage: build.mjs <out dir> <library dir>…');
const started = performance.now();
const cache = process.env.FACES_CACHE || path.join(repository, 'build/faces');
await mkdir(cache, { recursive: true });
const code = await codeKey(),
  kept = new Set(await readdir(cache)),
  current = new Map(),
  index = {},
  jobs = [];
for (const { key, look, definition, description } of faces(await modules(libraries), await descriptions())) {
  const hash = createHash('sha256')
    .update(code)
    .update(JSON.stringify([look, definition, description ?? null]))
    .digest('hex')
    .slice(0, 12);
  const stem = key.replaceAll('/', '--'),
    files = {},
    written = {};
  for (const [size, ending] of Object.entries(SIZES)) {
    files[size] = `${stem}-${hash}${ending}.webp`;
    current.set(files[size], `${stem}${ending}.webp`);
    written[size] = `${stem}${ending}.webp?v=${hash}`;
  }
  index[key] = {
    full: written.full,
    display: written.display,
    bare: { full: written.bareFull, display: written.bareDisplay },
    tone: toneOf(description, look),
  };
  if (!Object.values(files).every(name => kept.has(name))) {
    jobs.push({
      look,
      definition,
      description,
      files: Object.fromEntries(Object.entries(files).map(([size, name]) => [size, path.join(cache, name)])),
    });
  }
}
await inParallel(jobs);
for (const name of kept) if (!current.has(name) && name.endsWith('.webp')) await rm(path.join(cache, name));

// The folder is this tool's own: whatever an earlier run left there goes.
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await Promise.all(
  [...current].map(([kept, name]) =>
    link(path.join(cache, kept), path.join(out, name)).catch(() =>
      copyFile(path.join(cache, kept), path.join(out, name)),
    ),
  ),
);
await writeFile(path.join(out, 'index.json'), JSON.stringify(index));
console.log(
  `Drew ${jobs.length} of ${Object.keys(index).length} faces in ${((performance.now() - started) / 1000).toFixed(1)} s`,
);
