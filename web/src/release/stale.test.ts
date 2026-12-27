import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isStaleBuild } from './stale.ts';

test('a part that can’t be fetched any more means a new version, in every browser’s words', () => {
  for (const message of [
    'Failed to fetch dynamically imported module: https://example.org/assets/a-1.js',
    'error loading dynamically imported module: https://example.org/assets/a-1.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/a-1.css',
  ])
    assert.equal(isStaleBuild(new TypeError(message), true), true, message);
});

test('without a connection, or with a fault of its own, nothing is said about a new version', () => {
  assert.equal(isStaleBuild(new TypeError('Importing a module script failed.'), false), false);
  assert.equal(isStaleBuild(new TypeError('x is not a function'), true), false);
  assert.equal(isStaleBuild(undefined, true), false);
});
