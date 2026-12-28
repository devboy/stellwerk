import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { keepPublic, notPublic } from './public.mjs';

test('a published wall holds only what the list marks as ours', t => {
  const folder = mkdtempSync(join(tmpdir(), 'stellwerk-wall-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const put = (name, text) => writeFileSync(join(folder, name), text);
  const read = name => readFileSync(join(folder, name), 'utf8');
  put('list.json', JSON.stringify([{ file: 'ours.webp', ours: true }, { file: 'theirs.webp' }]));
  put('CREDITS.md', '# Credits\n\n## ours.webp\nOur night.\n\n## theirs.webp\nTheir night.\n');
  for (const name of ['ours.webp', 'theirs.webp', 'unlisted.webp']) put(name, name);
  assert.deepEqual(notPublic(folder), ['theirs.webp', 'unlisted.webp']);

  keepPublic(folder);

  assert.deepEqual(readdirSync(folder).sort(), ['CREDITS.md', 'list.json', 'ours.webp']);
  assert.deepEqual(JSON.parse(read('list.json')), [{ file: 'ours.webp', ours: true }]);
  assert.equal(read('CREDITS.md'), '# Credits\n\n## ours.webp\nOur night.\n\n');
  assert.deepEqual(notPublic(folder), []);
});
