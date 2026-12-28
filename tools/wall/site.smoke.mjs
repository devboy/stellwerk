// The page `make site` has built carries no wall picture that may not be published.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { notPublic } from './public.mjs';

const SITE = join(import.meta.dirname, '../../build/site');

test('the published page carries only public wall pictures', () => {
  assert.ok(existsSync(join(SITE, 'index.html')), 'no page was built: run `make site`');
  assert.deepEqual(notPublic(join(SITE, 'studio/wall')), []);
});
