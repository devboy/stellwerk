// Holds areas.mjs against what the code really imports and reads: a change to a file has to run every suite that
// takes it in.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { test } from 'node:test';
import { DEFINITIONS } from './areas.mjs';
import { checksOf, select, testRuns } from './select.mjs';

const ROOT = join(import.meta.dirname, '../..');
const FILES = new Set(
  execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0'),
);
const SOURCE = /\.(ts|tsx|mjs)$/;
/** A relative path a file imports, loads or opens by `new URL`. */
const NAMED = /(?:\bfrom\s+|\bimport\s*\(?\s*|\bnew URL\(\s*)(['"])(\.{1,2}\/[^'"]*)\1/g;

/** An import of types alone, which is gone once built; the type check covers it, which every change to code runs. */
const TYPES_ONLY = /\bimport\s+type\b[^;'"]*['"][^'"]*['"]/g;

const imports = file =>
  [...readFileSync(join(ROOT, file), 'utf8').replace(TYPES_ONLY, '').matchAll(NAMED)].flatMap(([, , named]) => {
    const to = posix.join(dirname(file), named.replace(/\?.*$/, ''));
    return [to, `${to}.ts`, `${to}.tsx`, `${to}/index.ts`].find(path => FILES.has(path)) ?? [];
  });

/** The files themselves and all they take in. */
function reached(entries) {
  const found = new Set(entries);
  for (const file of found) if (SOURCE.test(file)) for (const next of imports(file)) found.add(next);
  return [...found];
}

const matching = pattern => [...FILES].filter(file => pattern.test(file));

test('every unit test runs when something it takes in changes', () => {
  for (const suite of matching(/^(web\/(src|bridge|tools|walk)|tools)\/.*\.test\.(ts|mjs)$/))
    for (const file of reached([suite]))
      // A change of definitions alone is left to the parser on purpose, whoever else reads them: see areas.mjs.
      if (checksOf(file) !== DEFINITIONS)
        assert.ok(testRuns(select([file]), suite), `a change to ${file} does not run ${suite}`);
});

/** What every build of the app starts from. */
const BUILD = ['web/src/main.tsx', 'web/vite.config.ts', 'tools/faceplates/build.mjs', 'tools/wall/fetch.mjs'];
const SCENARIOS = {
  server: [/^web\/smoke\/serverMode\.smoke\.ts$/, BUILD],
  desk: [/^web\/smoke\/deskCables\.smoke\.ts$/, BUILD],
  pointer: [/^web\/smoke\/pointer\/.*\.smoke\.ts$/, BUILD],
  agent: [/^web\/(smoke\/agent\.smoke|bridge\/pack)\.ts$/, BUILD],
  page: [/^(web\/smoke\/(browserMode|mainPaths|phone)\.smoke\.ts|tools\/wall\/site\.smoke\.mjs)$/, BUILD],
  sounds: [/^web\/smoke\/sounds\.smoke\.ts$/, []],
  // No job of ci.yml: the Pictures workflow asks for it through drawn.mjs.
  pictures: [/^web\/tools\/pictures\/(take|quick)\.ts$/, BUILD],
};
/** Built into every page but dead without an agent, which only the page and the agent's own scenarios are built with. */
const ASLEEP = { server: /^web\/src\/agent\/(?!wire\/)/, desk: /^web\/src\/agent\/(?!wire\/)/ };
ASLEEP.pointer = ASLEEP.pictures = ASLEEP.server;

for (const [job, [own, also]] of Object.entries(SCENARIOS))
  test(`the ${job} job runs when something it takes in changes`, () => {
    for (const file of reached([...matching(own), ...also]))
      if (!ASLEEP[job]?.test(file) && checksOf(file) !== DEFINITIONS)
        assert.ok(select([file]).includes(job), `a change to ${file} does not run ${job}`);
  });
