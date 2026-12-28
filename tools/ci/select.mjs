// Which checks a set of changed paths calls for, by areas.mjs.
import { APP, AREAS, EVERYTHING } from './areas.mjs';

export const checksOf = path => AREAS.find(([, paths]) => paths.test(path))?.[2] ?? EVERYTHING;

/** The checks of all of them, each once. */
export const select = paths => [...new Set(paths.flatMap(checksOf))];

/** Whether the tests of `file` run with these checks. */
export const testRuns = (checks, file) =>
  checks.some(check => check.startsWith('test:') && `${file}/`.startsWith(`${check.slice('test:'.length)}/`));

/**
 * The checks in the words ci.yml reads: the jobs to run, for the job of the unit tests its make targets and the
 * folders they look in, and whether any job draws the faces.
 */
export function jobs(checks) {
  const tests = checks.filter(check => check.startsWith('test:')).map(check => check.slice('test:'.length));
  const targets = [
    ...['types', 'format'].filter(check => checks.includes(check)).map(check => `check-${check}`),
    ...(tests.length ? ['check-node'] : []),
  ];
  const run = checks.filter(check => !check.startsWith('test:') && check !== 'pictures');
  if (targets.length || checks.includes('sounds')) run.push('unit');
  const faces = run.some(job => APP.includes(job));
  return { run: run.sort(), targets: targets.join(' '), tests: tests.sort().join(' '), faces };
}
