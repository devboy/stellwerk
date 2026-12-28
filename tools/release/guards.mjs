// What must never get into the history of main, whoever asks for it.
import { execFileSync } from 'node:child_process';
import { git } from './tools.mjs';

const AUTHORS = ['158461+devboy@users.noreply.github.com'];
/** Other people's pictures live on the branch `wall`, so that taking one down takes it out of the repository. */
const FLYERS = ['*poster-tresor*', '*berghain*', 'web/public/studio/wall'];

function conflictMarks(repository, commit) {
  try {
    const args = [
      '-C',
      repository,
      'grep',
      '-lE',
      '^(<<<<<<<|>>>>>>>)( |$)',
      commit,
      '--',
      'web',
      'internal',
      'cmd',
      'data',
    ];
    return execFileSync('git', args, { encoding: 'utf8' }).trim();
  } catch (error) {
    // git grep ends with 1 when it finds nothing.
    if (error.status === 1) return '';
    throw error;
  }
}

/** Why this commit may not become main; nothing when it may. */
export function refusals(repository, main, commit) {
  const range = `${main}..${commit}`,
    found = [];
  if (git(repository, 'log', '--name-only', '--format=', range, '--', ...FLYERS))
    found.push("other people's pictures in the history");
  if (conflictMarks(repository, commit)) found.push('conflict marks');
  const others = new Set(
    git(repository, 'log', '--format=%ae', range)
      .split('\n')
      .filter(author => author && !AUTHORS.includes(author)),
  );
  if (others.size) found.push(`commits by ${[...others].join(', ')}`);
  return found;
}
