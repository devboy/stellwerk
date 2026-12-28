// Which checks a set of changed paths calls for, by areas.mjs.
import { APP, AREAS, DEFINITIONS, EVERYTHING } from './areas.mjs';

export const checksOf = path => AREAS.find(([, paths]) => paths.test(path))?.[2] ?? EVERYTHING;

/**
 * The checks of all of them, each once. Definitions are left to the parser only where nothing else that needs a check has
 * changed: beside code, or other data, it all runs.
 */
export function select(paths) {
  const found = paths.map(checksOf);
  const mixed = found.includes(DEFINITIONS) && found.some(checks => checks !== DEFINITIONS && checks.length);
  return [...new Set(mixed ? EVERYTHING : found.flat())];
}

/** Whether the tests of `file` run with these checks. */
export const testRuns = (checks, file) =>
  checks.some(check => check.startsWith('test:') && `${file}/`.startsWith(`${check.slice('test:'.length)}/`));

/**
 * The checks in the words ci.yml reads: the jobs to run, for the job of the unit tests its make targets and the
 * folders they look in, whether any job draws the faces, and whether the page needs only a light try. `publishing` says that the run may
 * publish the page.
 */
export function jobs(checks, { publishing = false } = {}) {
  const tests = checks.filter(check => check.startsWith('test:')).map(check => check.slice('test:'.length));
  const targets = [
    ...['types', 'format'].filter(check => checks.includes(check)).map(check => `check-${check}`),
    ...(tests.length ? ['check-node'] : []),
  ];
  const run = checks.filter(check => !check.startsWith('test:') && !['pictures', 'published'].includes(check));
  // A page that only has to be built anew, for what another check has judged, is not tried in full.
  const light = publishing && checks.includes('published') && !run.includes('page');
  if (light) run.push('page');
  if (targets.length || checks.includes('sounds')) run.push('unit');
  // Drawn ahead for jobs that would otherwise each draw them; one alone draws its own.
  const faces = !light && run.some(job => APP.includes(job));
  return { run: run.sort(), targets: targets.join(' '), tests: tests.sort().join(' '), faces, light };
}
