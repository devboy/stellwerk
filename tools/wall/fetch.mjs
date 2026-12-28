// node tools/wall/fetch.mjs <folder> [--public]: puts what the remote's `wall` branch holds into the folder, and empties
// it when there is no such branch. Without a way to ask the remote, the folder stays as it is. With --public, only what may
// be published is left in it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { keepPublic } from './public.mjs';

const [folder, only] = process.argv.slice(2);
if (!folder || (only && only !== '--public')) throw new Error('usage: node tools/wall/fetch.mjs <folder> [--public]');
const git = (args, options) => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });

function fetchInto() {
  let there = true;
  try {
    git(['ls-remote', '--exit-code', 'origin', 'refs/heads/wall']);
  } catch (error) {
    // 2 says that the remote has no such branch.
    if (error.status !== 2) {
      console.warn('wall pictures: the remote cannot be asked, keeping what is there');
      return;
    }
    there = false;
  }
  rmSync(folder, { recursive: true, force: true });
  if (there) {
    // A depth given to a full clone cuts its history short, after which nothing merges there.
    const shallow = git(['rev-parse', '--is-shallow-repository'], { encoding: 'utf8' }).trim() === 'true';
    git(['fetch', ...(shallow ? ['--depth', '1'] : []), '--no-tags', 'origin', 'wall']);
    mkdirSync(folder, { recursive: true });
    execFileSync('tar', ['-x', '-C', folder], { input: git(['archive', 'FETCH_HEAD'], { maxBuffer: 32 << 20 }) });
  }
}

fetchInto();
if (only) keepPublic(folder);
