import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';

const SHORT = ['3d-first.png'],
  // The full list leaves the stills too, each with a note of what is drawn.
  FULL = [...SHORT, 'still-opening.webp', 'still-preview.jpg', 'still-opening.drawn.json'];

async function folderOf(root: string, name: string, files: string[], grey: number) {
  const folder = join(root, name);
  await mkdir(folder);
  for (const file of files)
    if (file.endsWith('.json')) await writeFile(join(folder, file), '{}');
    else
      await sharp({ create: { width: 32, height: 16, channels: 3, background: { r: grey, g: grey, b: grey } } }).toFile(
        join(folder, file),
      );
  return folder;
}

/** What is said of two folders of pictures, and how it ends. */
async function report(earlier: [string[], number], later: [string[], number]) {
  const root = await mkdtemp(join(tmpdir(), 'pictures-'));
  try {
    const before = await folderOf(root, 'before', ...earlier),
      after = await folderOf(root, 'after', ...later),
      out = join(root, 'out');
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      ['--experimental-strip-types', join(import.meta.dirname, 'report.ts'), before, after, out],
      { encoding: 'utf8' },
    );
    assert.doesNotMatch(stderr, /Error/);
    return {
      status,
      said: stdout.split('\n').map(line => line.split(/ +/).slice(0, 2).join(' ')),
      kept: await readdir(out),
    };
  } finally {
    await rm(root, { recursive: true });
  }
}

for (const [list, files, pictures] of [
  ['short', SHORT, 1],
  ['full', FULL, 3],
] as const)
  test(`the ${list} list of two alike builds is the same, picture by picture`, async () => {
    const { status, said, kept } = await report([[...files], 40], [[...files], 40]);
    assert.equal(status, 0);
    assert.equal(said.filter(line => line.startsWith('same')).length, pictures);
    assert.deepEqual(kept, []);
  });

test('what differs is kept side by side, what is new or gone is named', async () => {
  const { status, said, kept } = await report([['desk.png', 'old.png'], 40], [['desk.png', 'new.png'], 200]);
  assert.equal(status, 1);
  assert.deepEqual(said.slice(0, 3), ['DIFFERS desk', 'NEW new', 'GONE old']);
  assert.deepEqual(kept, ['desk.diff.png']);
});
