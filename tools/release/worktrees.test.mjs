import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { git } from './tools.mjs';
import { removeDone } from './worktrees.mjs';

const DAY_MS = 24 * 3_600_000;

/** A repository with a worktree for each of these names, and one commit on each branch. */
function pieces(t, ...names) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'worktrees-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const repository = join(root, 'first');
  git(root, 'init', '-q', '-b', 'main', repository);
  const commit = (where, message) =>
    git(where, '-c', 'user.name=a', '-c', 'user.email=a@example.org', 'commit', '-q', '--allow-empty', '-m', message);
  commit(repository, 'start');
  const at = name => join(root, name);
  const merged = names.map(name => {
    git(repository, 'worktree', 'add', '-q', '-b', name, at(name));
    commit(at(name), name);
    return { headRefName: name, headRefOid: git(at(name), 'rev-parse', 'HEAD') };
  });
  return { repository, at, commit, merged };
}
const named = paths => paths.map(path => basename(path));

test('a worktree goes once its piece is in, and only as it went in', t => {
  const { repository, at, commit, merged } = pieces(t, 'in', 'went-on', 'unsaved', 'in-use', 'not-in');
  commit(at('went-on'), 'more');
  writeFileSync(join(at('unsaved'), 'note.txt'), 'not committed');
  const done = removeDone(repository, merged.slice(0, 4), { busy: [join(at('in-use'), 'web')] });
  assert.deepEqual(named(done), ['in']);
  assert.equal(git(repository, 'worktree', 'list').split('\n').length, 5);
});

test('any other goes after a day, if its commit is on main and it is asked for', t => {
  const { repository, at } = pieces(t, 'not-in');
  git(repository, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  git(repository, 'worktree', 'add', '-q', '--detach', at('looked-at'));
  const tomorrow = { busy: [], now: Date.now() + 2 * DAY_MS };
  assert.deepEqual(removeDone(repository, [], tomorrow), []);
  assert.deepEqual(removeDone(repository, [], { busy: [], loose: true }), []);
  assert.deepEqual(named(removeDone(repository, [], { ...tomorrow, loose: true })), ['looked-at']);
});
