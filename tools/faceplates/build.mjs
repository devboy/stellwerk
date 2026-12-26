#!/usr/bin/env node
// Draws every face of a library, and of the gear, into the pictures the app loads.
//
// Usage: node tools/faceplates/build.mjs <out dir> [--gear <gear dir>] <library dir>…
//
// Writes a close and a small copy of each face, the same without the hardware for views that build their own, and
// index.json with the version and panel colour of each by "maker/model" or "maker/model/variant"; the app knows the
// names (backend/drawnFaces.ts), so the list stays small with many faces. Gear goes into gear/ with an index of its
// own, which is only read once someone wants gear. Pictures are kept in build/faces (or FACES_CACHE) by the drawing they
// were made from: after a change of the drawing code every face is composed again, which is quick, and only those that
// came out differently are turned into pictures, which is not. A written file keeps its name from build to build, so that a page still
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
import { keptNames, writtenNames } from './sizes.mjs';
import { toneOf } from './tone.mjs';

const repository = fileURLToPath(new URL('../../', import.meta.url));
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

/** A hash of everything that decides which pixels a composed drawing turns into. */
async function pixelKey() {
  const hash = createHash('sha256');
  for (const file of ['render.mjs', 'material.mjs', 'worker.mjs'])
    hash.update(await readFile(new URL(file, import.meta.url)));
  for (const name of ['@resvg/resvg-js', 'sharp']) {
    const manifest = path.join(repository, 'web/node_modules', name, 'package.json');
    hash.update(`${name}@${JSON.parse(await readFile(manifest, 'utf8')).version}`);
  }
  return hash.digest('hex');
}

/** Runs the jobs on every core; each worker takes the next as soon as it is free. */
async function inParallel(jobs, workerData) {
  const queue = [...jobs];
  await Promise.all(
    Array.from(
      { length: Math.min(availableParallelism(), queue.length) },
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL('worker.mjs', import.meta.url), { workerData });
          let current;
          const next = () => {
            current = queue.shift();
            if (current) worker.postMessage(current.face);
            else worker.terminate().then(resolve);
          };
          worker
            .on('message', answer => {
              current.done(answer);
              next();
            })
            .on('error', reject);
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
// What a face was composed from says which drawing came out last time, so that nothing need be composed again.
const drawingsFile = path.join(cache, 'drawings.json');
const known = kept.has('drawings.json') ? JSON.parse(await readFile(drawingsFile, 'utf8')) : {},
  drawings = {};
let drawn = 0;

/** Notes the pictures of these faces for a folder of the output, and which have to be composed for them. */
function collect(folder, wanted) {
  const index = {};
  indexes.set(folder, index);
  for (const { key, look, definition, description } of wanted) {
    const source = createHash('sha256')
      .update(code)
      .update(JSON.stringify([look, definition, description ?? null]))
      .digest('hex');
    const stem = key.replaceAll('/', '--');
    const note = stamp => {
      drawings[source] = stamp;
      index[key] = [stamp, toneOf(description, look)];
      const written = writtenNames(stem);
      for (const [size, name] of Object.entries(keptNames(stem, stamp)))
        current.set(name, path.join(folder, written[size]));
    };
    index[key] = null;
    const stamp = known[source];
    if (stamp && Object.values(keptNames(stem, stamp)).every(name => kept.has(name))) note(stamp);
    else
      jobs.push({
        face: { look, definition, description, stem },
        done(answer) {
          drawn += answer.drawn;
          note(answer.stamp);
        },
      });
  }
}

collect('', faces(await modules(libraries), await descriptions()));
if (values.gear) collect('gear', gearFaces(await gear(values.gear), await descriptions('gear')));
await inParallel(jobs, { cache, pixelKey: await pixelKey() });
for (const name of kept) if (!current.has(name) && name.endsWith('.webp')) await rm(path.join(cache, name));
await writeFile(drawingsFile, JSON.stringify(drawings));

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
console.log(`Drew ${drawn} of ${count} faces in ${((performance.now() - started) / 1000).toFixed(1)} s`);
