// node tools/wall/fetch.mjs <folder>: puts what the remote's `wall` branch holds into the folder, and empties it when there
// is no such branch. Without a way to ask the remote, the folder stays as it is.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

const [folder] = process.argv.slice(2);
if (!folder) throw new Error('usage: node tools/wall/fetch.mjs <folder>');
const git = (args, options) => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });

let there = true;
try {
  git(['ls-remote', '--exit-code', 'origin', 'refs/heads/wall']);
} catch (error) {
  // 2 says that the remote has no such branch.
  if (error.status !== 2) {
    console.warn('wall pictures: the remote cannot be asked, keeping what is there');
    process.exit(0);
  }
  there = false;
}
rmSync(folder, { recursive: true, force: true });
if (there) {
  git(['fetch', '--depth', '1', '--no-tags', 'origin', 'wall']);
  mkdirSync(folder, { recursive: true });
  execFileSync('tar', ['-x', '-C', folder], { input: git(['archive', 'FETCH_HEAD'], { maxBuffer: 32 << 20 }) });
}
