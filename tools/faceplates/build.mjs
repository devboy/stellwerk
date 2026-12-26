#!/usr/bin/env node
// Draws every face of a library, and of the gear, into the pictures the app loads.
//
// Usage: node tools/faceplates/build.mjs <out dir> [--gear <gear dir>] <library dir>…
//
// Writes a close and a small copy of each face, the same without the hardware for views that build their own, and
// index.json with the version and panel colour of each by "maker/model" or "maker/model/variant"; the app knows the
// names (backend/drawnFaces.ts), so the list stays small with many faces. Gear goes into gear/ with an index of its
// own, which is only read once someone wants gear. Pictures are kept in build/faces (or FACES_CACHE) by what they were
// made of, so only what changed is drawn again. A written file keeps its name from build to build, so that a page still
// open after a new version is out finds it; the index tells them apart with ?v=.
import { createHash } from 'node:crypto';
import { copyFile, link, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { Worker } from 'node:worker_threads';
import { descriptions } from './descriptions.mjs';
import { faces, gear, gearFaces, modules } from './library.mjs';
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
    'web/src/hardware/gearFace.ts',
    'web/src/hardware/hardwareColor.ts',
    'web/src/model/moduleLook.ts',
    'web/src/hardware/panelPoint.ts',
    'web/src/hardware/panelScrews.ts',
    'web/src/hardware/physicalControlBinding.ts',
    'web/src/hardware/pianoKeys.ts',
    'web/src/hardware/socketShapes.ts',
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

const {
  values,
  positionals: [out, ...libraries],
} = parseArgs({ allowPositionals: true, options: { gear: { type: 'string' } } });
if (!out || !(libraries.length || values.gear))
  throw new Error('Usage: build.mjs <out dir> [--gear <gear dir>] <library dir>…');
const started = performance.now();
const cache = process.env.FACES_CACHE || path.join(repository, 'build/faces');
await mkdir(cache, { recursive: true });
const code = await codeKey(),
  kept = new Set(await readdir(cache)),
  current = new Map(),
  indexes = new Map(),
  jobs = [];

/** Notes the pictures of these faces for a folder of the output, and what has to be drawn for them. */
function collect(folder, wanted) {
  const index = {};
  indexes.set(folder, index);
  for (const { key, look, definition, description } of wanted) {
    const hash = createHash('sha256')
      .update(code)
      .update(JSON.stringify([look, definition, description ?? null]))
      .digest('hex')
      .slice(0, 12);
    const stem = key.replaceAll('/', '--'),
      files = {};
    for (const [size, ending] of Object.entries(SIZES)) {
      files[size] = `${stem}-${hash}${ending}.webp`;
      current.set(files[size], path.join(folder, `${stem}${ending}.webp`));
    }
    index[key] = [hash, toneOf(description, look)];
    if (!Object.values(files).every(name => kept.has(name))) {
      jobs.push({
        look,
        definition,
        description,
        files: Object.fromEntries(Object.entries(files).map(([size, name]) => [size, path.join(cache, name)])),
      });
    }
  }
}

collect('', faces(await modules(libraries), await descriptions()));
if (values.gear) collect('gear', gearFaces(await gear(values.gear), await descriptions('gear')));
await inParallel(jobs);
for (const name of kept) if (!current.has(name) && name.endsWith('.webp')) await rm(path.join(cache, name));

// The folder is this tool's own: whatever an earlier run left there goes.
await rm(out, { recursive: true, force: true });
for (const folder of indexes.keys()) await mkdir(path.join(out, folder), { recursive: true });
await Promise.all(
  [...current].map(([kept, name]) =>
    link(path.join(cache, kept), path.join(out, name)).catch(() =>
      copyFile(path.join(cache, kept), path.join(out, name)),
    ),
  ),
);
let count = 0;
for (const [folder, index] of indexes) {
  await writeFile(path.join(out, folder, 'index.json'), JSON.stringify(index));
  count += Object.keys(index).length;
}
console.log(`Drew ${jobs.length} of ${count} faces in ${((performance.now() - started) / 1000).toFixed(1)} s`);
