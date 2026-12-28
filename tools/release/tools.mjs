// The two programs the release tools drive.
import { execFileSync } from 'node:child_process';

const run = (program, args, options) =>
  execFileSync(program, args, { encoding: 'utf8', stdio: 'pipe', ...options }).trim();

export const git = (cwd, ...args) => run('git', ['-C', cwd, ...args]);
export const gh = (...args) => run('gh', args);
/** Whether the program ends well; what it says goes to the terminal. */
export function succeeds(program, ...args) {
  try {
    execFileSync(program, args, { stdio: ['ignore', 'ignore', 'inherit'] });
    return true;
  } catch {
    return false;
  }
}

export const pullRequest = number =>
  JSON.parse(
    gh(
      'pr',
      'view',
      number,
      '--json',
      'number,title,state,isDraft,baseRefName,headRefName,headRefOid,mergeStateStatus,statusCheckRollup',
    ),
  );
