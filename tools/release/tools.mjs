// The programs the release tools drive.
import { execFileSync } from 'node:child_process';

/** What the program says; it has to end well. */
export const output = (program, ...args) =>
  execFileSync(program, args, { encoding: 'utf8', stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 }).trim();

export const git = (cwd, ...args) => output('git', '-C', cwd, ...args);
export const gh = (...args) => output('gh', ...args);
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
