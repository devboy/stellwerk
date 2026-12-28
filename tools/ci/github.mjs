// What the steps of CI ask GitHub and git, through their own programs.
import { execFileSync } from 'node:child_process';

export const run = (program, ...args) => execFileSync(program, args, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();

export const api = (path, query) => run('gh', 'api', `repos/${process.env.GITHUB_REPOSITORY}/${path}`, '-q', query);

/** The commit of the page that is online. */
export function lastPublished() {
  const deployments = api('deployments?environment=github-pages&per_page=20', '.[] | "\\(.id) \\(.sha)"');
  for (const line of deployments.split('\n').filter(Boolean)) {
    const [id, commit] = line.split(' ');
    if (api(`deployments/${id}/statuses`, 'any(.state == "success")') === 'true') return commit;
  }
  throw new Error('nothing has been published yet');
}
