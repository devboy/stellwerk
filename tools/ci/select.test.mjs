import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVERYTHING } from './areas.mjs';
import { jobs, select } from './select.mjs';

const run = paths => jobs(select(paths)).run;
const ALL = ['agent', 'desk', 'format', 'go', 'page', 'pointer', 'server', 'sounds', 'types', 'unit'];

test('documentation alone runs no job', () => {
  assert.deepEqual(
    run(['README.md', 'docs/screenshot.jpg', 'LICENSE', 'tools/release/README.md', '.github/pull_request_template.md']),
    [],
  );
});

test('a tool runs its own tests and nothing of the app', () => {
  const found = jobs(select(['tools/content/rules.mjs']));
  const own = { targets: 'check-format check-node', tests: 'tools/content', faces: false, light: false };
  assert.deepEqual(found, { run: ['format', 'unit'], ...own });
});

test('faces are drawn ahead only where a job builds the app', () => {
  assert.equal(jobs(select(['web/bridge/listener.ts'])).faces, true);
  assert.equal(jobs(select(['web/src/model/cableCount.test.ts'])).faces, false);
});

test('the agent panel runs no job of a build that has no agent', () => {
  assert.deepEqual(run(['web/src/agent/words.ts']), ['agent', 'format', 'page', 'types', 'unit']);
});

test('the bridge is tested alone and paired with the page', () => {
  assert.deepEqual(run(['web/bridge/listener.ts']), ['agent', 'format', 'types', 'unit']);
  assert.deepEqual(run(['web/bridge/listener.test.ts']), ['format', 'types', 'unit']);
});

test('the web app runs everything that runs it, and no Go tests', () => {
  assert.deepEqual(
    run(['web/src/model/moduleLook.ts']),
    ALL.filter(job => job !== 'go'),
  );
});

test('a web unit test runs only the unit tests', () => {
  assert.deepEqual(run(['web/src/model/cableCount.test.ts']), ['format', 'types', 'unit']);
});

test('Go code runs its tests and everything that runs the program', () => {
  assert.deepEqual(run(['internal/desk/store.go']), [
    'agent',
    'desk',
    'go',
    'page',
    'pointer',
    'server',
    'types',
    'unit',
  ]);
  assert.deepEqual(run(['internal/desk/store_test.go']), ['go']);
});

test('shared files, data and a path nobody has thought of run everything', () => {
  for (const path of [
    '.github/workflows/ci.yml',
    'tools/ci/areas.mjs',
    'tools/release/join.mjs',
    'Makefile',
    'web/package-lock.json',
    'web/vite.config.ts',
    'tools/faceplates/draw.mjs',
    'data/library/cases/generic/skiff/case.json',
    'data/examples/vile-tensor/desk.json',
    'something/new.txt',
  ])
    assert.deepEqual(jobs(select([path])), jobs(EVERYTHING), path);
});

test('pictures are taken only where something drawn can have changed', () => {
  const drawn = path => select([path]).includes('pictures');
  for (const path of [
    'web/src/main.tsx',
    'web/src/generated/contracts.ts',
    'web/public/favicon.svg',
    'web/smoke/staticSite.ts',
    'web/tools/pictures/scenes.ts',
    'internal/app/app.go',
    'data/library/doepfer/a-182-4/module.json',
    'tools/faceplates/draw.mjs',
    'web/package-lock.json',
    '.github/workflows/pictures.yml',
    'something/new.txt',
  ])
    assert.ok(drawn(path), path);
  for (const path of [
    'README.md',
    '.github/workflows/ci.yml',
    'tools/ci/areas.mjs',
    'tools/release/join.mjs',
    'tools/content/rules.mjs',
    'tools/faceplates/inputs.test.mjs',
    'web/src/model/cableCount.test.ts',
    'web/tools/pictures/report.test.ts',
    'web/smoke/app.ts',
    'web/smoke/scenario.ts',
    'web/walk/night/run.ts',
    'web/src/agent/words.ts',
    'web/bridge/listener.ts',
    'web/smoke/pointer/zoom.smoke.ts',
    'internal/desk/store_test.go',
  ])
    assert.ok(!drawn(path), path);
});

const BATCH = [
  'data/library/doepfer/a-155-2/module.json',
  'data/gear/roland/tr-8s/gear.json',
  'tools/faceplates/modules/doepfer-a-155-2.json',
  'internal/library/earlier.json',
  'data/library/shared-names.json',
];

test('a change of definitions alone runs the parser and nothing of the app', () => {
  const found = jobs(select([...BATCH, 'README.md']));
  assert.deepEqual(found, { run: ['definitions'], targets: '', tests: '', faces: false, light: false });
});

test('a run that publishes builds and tries the page that the definitions are in', () => {
  const found = jobs(select(BATCH), { publishing: true });
  assert.deepEqual([found.run, found.faces, found.light], [['definitions', 'page'], false, true]);
  assert.equal(jobs(select(['web/src/main.tsx']), { publishing: true }).light, false);
});

test('definitions beside code or other data run everything', () => {
  for (const other of [
    'web/bridge/listener.ts',
    'internal/desk/store_test.go',
    'data/examples/index.json',
    'tools/faceplates/draw.mjs',
  ])
    assert.deepEqual(jobs(select([...BATCH, other])), jobs(EVERYTHING), other);
});

test('one path that needs a job keeps it, whatever else has changed', () => {
  assert.deepEqual(run(['README.md', 'web/smoke/pointer/zoom.smoke.ts']), ['format', 'pointer', 'types', 'unit']);
});

test('every part of a change that reaches the page is tried as the page', () => {
  for (const path of ['web/src/main.tsx', 'web/index.html', 'internal/app/app.go', 'data/library/cases/a/b/case.json'])
    assert.ok(run([path]).includes('page'), path);
});
