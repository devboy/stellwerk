import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * What git tracks or would add: the files that can end up in the public repository. The private words are one pattern
 * per line in `.git/info/private-words`, if there is such a list.
 */
export function openRepository(root) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  const files = git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
    .split('\0')
    .filter(file => file && existsSync(join(root, file)));
  const list = resolve(root, git('rev-parse', '--git-common-dir').trim(), 'info/private-words');
  const privateWords = existsSync(list)
    ? readFileSync(list, 'utf8')
        .split('\n')
        .filter(line => line && !line.startsWith('#'))
    : [];
  return {
    files,
    privateWords,
    read: file => readFileSync(join(root, file), 'utf8'),
    bytes: file => readFileSync(join(root, file)),
  };
}
