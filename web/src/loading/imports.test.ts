import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const source = join(import.meta.dirname, '..');
/** Loads that are not of a built file of the app: the Go loader is served under a name that stays. */
const ELSEWHERE = new Set(['backend/browser/core.ts']);

/** A release takes the old files away, so every part that is loaded later has to go through `loadPart`. */
test('nothing is imported at run time but through loadPart', () => {
  const past = readdirSync(source, { recursive: true, encoding: 'utf8' })
    .filter(file => /\.tsx?$/.test(file) && !/\.(test|d)\.tsx?$/.test(file) && !ELSEWHERE.has(file))
    .filter(file => {
      const code = readFileSync(join(source, file), 'utf8')
        // Types alone are gone once built.
        .replace(/(typeof |: |<)import\(/g, '')
        .replace(/loadPart\(\s*\(\)\s*=>\s*import\(/g, '');
      return /\bimport\(|\blazy\(/.test(code) && file !== 'release/views.tsx';
    });
  assert.deepEqual(past, []);
});
