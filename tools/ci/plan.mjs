#!/usr/bin/env node
// What this run of CI does: finds what has changed for its event and writes the jobs that calls for to
// $GITHUB_OUTPUT. Where it cannot tell what changed, everything runs.
//
// A pull request is held against the branch it goes into. A push to main or to `join/…` is held against the commit
// that was published last, so that nothing unpublished is ever left unchecked. A nightly run takes everything, and so
// does one started by hand, unless it names a commit in SINCE.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { EVERYTHING } from './areas.mjs';
import { jobs, select } from './select.mjs';

const { GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_REPOSITORY: repository, GITHUB_SHA: sha } = process.env;

const run = (program, ...args) => execFileSync(program, args, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
const api = (path, query) => run('gh', 'api', `repos/${repository}/${path}`, '-q', query);

function lastPublished() {
  const deployments = api('deployments?environment=github-pages&per_page=20', '.[] | "\\(.id) \\(.sha)"');
  for (const line of deployments.split('\n').filter(Boolean)) {
    const [id, commit] = line.split(' ');
    if (api(`deployments/${id}/statuses`, 'any(.state == "success")') === 'true') return commit;
  }
  throw new Error('nothing has been published yet');
}

/** The commit this run is held against; none where everything has to run. */
function base() {
  if (event === 'pull_request') return 'HEAD^1';
  if (event === 'push') return lastPublished();
  return process.env.SINCE;
}

const fetched = commit => {
  try {
    run('git', 'cat-file', '-e', `${commit}^{commit}`);
  } catch {
    run('git', 'fetch', '-q', '--depth=1', 'origin', commit);
  }
};

/** Both names of a file that was moved, so that what it left is checked too. */
function changed(since) {
  fetched(since);
  return run('git', 'diff', '--name-only', '--no-renames', '-z', since, 'HEAD').split('\0').filter(Boolean);
}

/** A commit that was checked as a join is not checked again on main: the page that was tried there is published. */
const tried = () =>
  event === 'push' && ref === 'refs/heads/main'
    ? api(
        `actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&status=success`,
        '[.workflow_runs[] | select(.head_branch | startswith("join/")) | .id][0] // ""',
      )
    : '';

function checks() {
  try {
    const since = base();
    if (!since) return { why: `${event}: everything`, checks: EVERYTHING };
    const paths = changed(since);
    return { why: `${paths.length} path(s) changed since ${since}`, checks: select(paths) };
  } catch (error) {
    return { why: `what changed is unknown, so everything runs: ${error.message}`, checks: EVERYTHING };
  }
}

const found = checks(),
  plan = jobs(found.checks, { publishing: event !== 'pull_request' }),
  joined = tried();
if (joined) Object.assign(plan, { run: plan.run.filter(job => job === 'page'), targets: '', tests: '', faces: false });

const outputs = [
  `run=${JSON.stringify(plan.run)}`,
  `targets=${plan.targets}`,
  `tests=${plan.tests}`,
  `tried=${joined}`,
  `faces=${plan.faces}`,
];
const said = [
  `${found.why}.`,
  joined && `This commit was checked as a join in run ${joined}; only its page is published.`,
  `Jobs: ${plan.run.join(', ') || 'none but the content check'}.`,
  plan.tests && `Unit tests of: ${plan.tests}.`,
]
  .filter(Boolean)
  .join('\n\n');

console.log(`${said}\n\n${outputs.join('\n')}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${outputs.join('\n')}\n`);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${said}\n`);
