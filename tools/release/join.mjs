#!/usr/bin/env node
// Joins pull requests that are ready, lets GitHub check the join, and makes exactly that commit the new main. The page
// that was tried in a browser there is the one that is published. When a join of several is red, each goes in alone, so
// that one with a fault holds up no other. The worktrees of those that are in are removed.
// Usage: node tools/release/join.mjs [--dry] <number>…   in the order in which they go in
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { refusals } from './guards.mjs';
import { hindrances } from './readiness.mjs';
import { gh, git, pullRequest, succeeds } from './tools.mjs';
import { removeDone } from './worktrees.mjs';

const repository = git(import.meta.dirname, 'rev-parse', '--show-toplevel');
const dry = process.argv.includes('--dry'),
  numbers = process.argv.slice(2).filter(word => word !== '--dry');
if (!numbers.length) throw new Error('usage: join.mjs [--dry] <number>…');

/** Those that may go in; what stands in the way of the others is said. */
function ready(pulls) {
  const joined = [];
  return pulls.filter(pull => {
    const found = hindrances(pull, joined);
    if (found.length) console.log(`#${pull.number} stays out: ${found.join('; ')}`);
    else joined.push(pull.headRefName);
    return !found.length;
  });
}

/** Merges them onto main in a folder of its own. One that conflicts is left out, and so is what is built on it. */
function merge(pulls) {
  const folder = mkdtempSync(path(tmpdir(), 'stellwerk-join-'));
  git(repository, 'fetch', '-q', 'origin');
  git(repository, 'worktree', 'add', '-q', '--detach', folder, 'origin/main');
  try {
    const left = new Set(),
      merged = [];
    for (const pull of pulls) {
      const message = `${pull.title} (#${pull.number})`;
      if (
        !left.has(pull.baseRefName) &&
        succeeds('git', '-C', folder, 'merge', '--no-ff', '-q', '-m', message, pull.headRefOid)
      ) {
        merged.push(pull);
        continue;
      }
      if (!left.has(pull.baseRefName)) git(folder, 'merge', '--abort');
      left.add(pull.headRefName);
      console.log(`#${pull.number} stays out: it conflicts with main or with one before it`);
    }
    return { merged, commit: git(folder, 'rev-parse', 'HEAD') };
  } finally {
    git(repository, 'worktree', 'remove', '--force', folder);
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Waits for GitHub's checks of a commit on a branch. */
async function checked(branch, commit) {
  for (let look = 0; look < 24; look++) {
    const run = gh(
      'run',
      'list',
      '--workflow',
      'CI',
      '--branch',
      branch,
      '--commit',
      commit,
      '--json',
      'databaseId',
      '-q',
      '.[0].databaseId // ""',
    );
    if (run) {
      console.log(`${branch}: run ${run}`);
      return succeeds('gh', 'run', 'watch', run, '--exit-status', '--interval', '15');
    }
    await sleep(5000);
  }
  throw new Error(`GitHub has started no run for ${branch}`);
}

async function bringIn(pulls) {
  const { merged, commit } = merge(pulls);
  if (!merged.length) return;
  const names = merged.map(({ number }) => `#${number}`).join(' ');
  const refused = refusals(repository, 'origin/main', commit);
  if (refused.length) throw new Error(`${names} refused: ${refused.join('; ')}`);
  if (dry) return console.log(`${names} would go in as ${commit.slice(0, 8)}`);

  const branch = `join/${commit.slice(0, 8)}`;
  git(repository, 'push', '-q', 'origin', `${commit}:refs/heads/${branch}`);
  try {
    if (!(await checked(branch, commit))) {
      console.log(`${names} together: red`);
      if (merged.length > 1) for (const pull of merged) await bringIn([pull]);
      return;
    }
    // Refused by GitHub if main has moved meanwhile: then this join was never checked with what is there now.
    git(repository, 'push', '-q', 'origin', `${commit}:refs/heads/main`);
  } finally {
    git(repository, 'push', '-q', 'origin', '--delete', branch);
  }
  const published = await checked('main', commit);
  console.log(`${names} on main as ${commit.slice(0, 8)}, ${published ? 'published' : 'NOT PUBLISHED'}`);
  if (published)
    for (const path of removeDone(repository, merged)) console.log(`removed ${path}: all of it is on main`);
}

const pulls = ready(numbers.map(pullRequest));
if (pulls.length) await bringIn(pulls);
