#!/usr/bin/env node
// Frees the disk of what the work on this repository leaves behind and can be made again: README.md beside it says what.
// Usage: node tools/release/tidy.mjs
import { existsSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gh, git, output } from './tools.mjs';
import { removeDone, worktrees } from './worktrees.mjs';

/** What the make targets write below `build/`. Whatever else lies there was put there by somebody. */
const MADE = ['site', 'faces', 'gear', 'gear-faces', 'bridge', 'stellwerk', 'pictures', 'smoke'];
const UNUSED_MS = 3 * 24 * 3_600_000;
/** Go drops what it has not used for days by itself, which is too late when many builds follow each other. */
const GO_CACHE_KB = 10 * 1024 * 1024;

const repository = git(import.meta.dirname, 'rev-parse', '--show-toplevel');
git(repository, 'fetch', '-q', 'origin');
const pieces = JSON.parse(gh('pr', 'list', '--state', 'merged', '--limit', '1000', '--json', 'headRefName,headRefOid'));
for (const path of removeDone(repository, pieces, { loose: true }))
  console.log(`removed ${path}: all of it is on main`);
git(repository, 'worktree', 'prune');

for (const { path } of worktrees(repository))
  for (const name of MADE) {
    const made = join(path, 'build', name);
    if (!existsSync(made) || Date.now() - statSync(made).mtimeMs < UNUSED_MS) continue;
    rmSync(made, { recursive: true });
    console.log(`removed ${made}: not made anew for three days`);
  }

const cache = output('go', 'env', 'GOCACHE');
if (existsSync(cache) && Number(output('du', '-sk', cache).split('\t')[0]) > GO_CACHE_KB) {
  output('go', 'clean', '-cache');
  console.log(`emptied ${cache}`);
}
