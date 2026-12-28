import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

test('fetching the wall leaves a full clone its whole history', t => {
  const root = mkdtempSync(join(tmpdir(), 'stellwerk-fetch-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const origin = join(root, 'origin'),
    clone = join(root, 'clone');
  const git = (cwd, ...args) =>
    execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.invalid', '-c', 'commit.gpgsign=false', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  git(root, 'init', '-q', '-b', 'main', origin);
  git(origin, 'commit', '-q', '--allow-empty', '-m', 'one');
  git(origin, 'checkout', '-q', '--orphan', 'wall');
  writeFileSync(join(origin, 'list.json'), '[]');
  git(origin, 'add', 'list.json');
  git(origin, 'commit', '-q', '-m', 'wall one');
  git(origin, 'commit', '-q', '--allow-empty', '-m', 'wall two');
  git(origin, 'checkout', '-q', 'main');
  // Over a file address, as a plain path would take no depth at all.
  git(root, 'clone', '-q', '--single-branch', pathToFileURL(origin).href, clone);

  execFileSync(process.execPath, [join(import.meta.dirname, 'fetch.mjs'), join(clone, 'wall')], { cwd: clone });

  assert.ok(existsSync(join(clone, 'wall/list.json')));
  assert.equal(git(clone, 'rev-parse', '--is-shallow-repository'), 'false');
});
