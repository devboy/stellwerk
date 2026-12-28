import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { test } from 'node:test';
import { codeFiles } from './inputs.mjs';

const ROOT = join(import.meta.dirname, '../..');
/** A relative path a file imports, loads or opens by `new URL`. */
const NAMED = /(?:\bfrom\s+|\bimport\s*\(?\s*|\bnew URL\(\s*)(['"])(\.{1,2}\/[^'"]*\.(?:mjs|ts|woff2))\1/g;

test('every file the drawing takes in is one of those a face is kept by', async () => {
  const listed = new Set(await codeFiles());
  const found = new Set(['tools/faceplates/build.mjs', 'tools/faceplates/worker.mjs']);
  for (const file of found) {
    assert.ok(listed.has(file), `${file} decides how faces look but is not listed in inputs.mjs`);
    if (!/\.(mjs|ts)$/.test(file)) continue;
    for (const [, , named] of readFileSync(join(ROOT, file), 'utf8').matchAll(NAMED)) {
      const to = posix.join(dirname(file), named);
      if (existsSync(join(ROOT, to))) found.add(to);
    }
  }
});

test('every listed file is there', async () => {
  for (const file of await codeFiles()) assert.ok(existsSync(join(ROOT, file)), file);
});
