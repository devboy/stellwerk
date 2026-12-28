// The folders that pieces of work were made in, and which of them have had their day.
import { existsSync, realpathSync, statSync } from 'node:fs';
import { sep } from 'node:path';
import { git, output } from './tools.mjs';

const DAY_MS = 24 * 3_600_000;

/** Every worktree of the repository but its first, which is where people work, and those somebody has locked. */
export function worktrees(repository) {
  return git(repository, 'worktree', 'list', '--porcelain')
    .split('\n\n')
    .slice(1)
    .map(entry => {
      const said = Object.fromEntries(entry.split('\n').map(line => line.split(/ (.*)/s)));
      return {
        path: said.worktree,
        commit: said.HEAD,
        branch: said.branch?.replace('refs/heads/', '') ?? null,
        locked: 'locked' in said,
      };
    })
    .filter(({ path, locked }) => !locked && existsSync(path));
}

/** Where the programs of this computer that can be asked are at work. */
export const workplaces = () =>
  output('lsof', '-a', '-d', 'cwd', '-Fn')
    .split('\n')
    .filter(line => line.startsWith('n'))
    .map(line => line.slice(1));

const within = (place, folder) => place === folder || place.startsWith(folder + sep);
const lastUsed = path => statSync(git(path, 'rev-parse', '--absolute-git-dir')).mtimeMs;

/**
 * Removes the worktrees whose work is all on main: those of `pieces`, pull requests that are in, at the very commit that
 * went in, and with `loose` also every other whose commit is on main and that nothing has been done in for a day. One with
 * a change that is not committed stays, and so does one that a program is at work in.
 */
export function removeDone(repository, pieces, { loose = false, busy = workplaces(), now = Date.now() } = {}) {
  const isIn = ({ commit, branch, path }) =>
    pieces.some(({ headRefName, headRefOid }) => headRefName === branch && headRefOid === commit) ||
    (loose &&
      now - lastUsed(path) > DAY_MS &&
      git(repository, 'branch', '-r', '--contains', commit, '--list', 'origin/main') !== '');
  return worktrees(repository)
    .filter(isIn)
    .filter(({ path }) => {
      const real = realpathSync(path);
      return !git(path, 'status', '--porcelain') && !busy.some(place => within(place, real));
    })
    .map(({ path }) => {
      git(repository, 'worktree', 'remove', path);
      return path;
    });
}
