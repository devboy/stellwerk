import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { test } from 'node:test';

const root = import.meta.dirname;

/** From the bottom up. A layer imports from itself and from those below it; every folder not named here is a view. */
const LAYERS: readonly (readonly string[])[] = [
  // `loading` words what did not come and counts on nothing else.
  ['generated', 'loading'],
  ['hardware'],
  ['model', 'planning/model'],
  ['backend', 'client'],
];
/** Within the views: the 3D engine knows nothing of the special views built on it or of the React view. */
const BELOW: Record<string, readonly string[]> = { rack3d: ['spatial', 'view3d'], spatial: ['view3d'] };
/** What the views share and the special views know the workbench by its contract alone. */
const CONTRACT = [join('workbench', 'api'), join('workbench', 'keys')];

const within = (path: string, folders: readonly string[]) =>
  folders.some(folder => path === folder || path.startsWith(folder + sep));
const layerOf = (path: string) => {
  const at = LAYERS.findIndex(folders => within(path, folders));
  return at < 0 ? LAYERS.length : at;
};

/** Every import from one file of the app to another, tests aside. */
const imports = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter(name => /\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name))
  .flatMap(file =>
    [...readFileSync(join(root, file), 'utf8').matchAll(/(?:from|import\(|import)\s*'(\.[^']*)'/g)].map(([, path]) => ({
      file,
      target: relative(root, resolve(dirname(join(root, file)), path!)),
    })),
  );

/** A file's folder as the layers know folders: the one in `src`, or the named one it is in. */
const folderOf = (path: string) =>
  LAYERS.flat().find(folder => within(path, [folder.split('/').join(sep)])) ??
  (path.includes(sep) ? path.slice(0, path.indexOf(sep)) : '.');
/** Who imports from whom, folder to folder: "from > to". */
const edges = () =>
  [
    ...new Set(
      imports
        .filter(({ target }) => !target.startsWith('..'))
        .map(({ file, target }) => [folderOf(file), folderOf(target)])
        .filter(([from, to]) => from !== to)
        .map(([from, to]) => `${from} > ${to}`.replaceAll(sep, '/')),
    ),
  ].sort();

// A ratchet over what there is today: the list in layers.edges.txt only ever gets shorter.
test('no folder imports from one it did not import from before', () => {
  const recorded = readFileSync(join(root, 'layers.edges.txt'), 'utf8').split('\n').filter(Boolean);
  const now = edges();
  assert.deepEqual(
    now.filter(edge => !recorded.includes(edge)),
    [],
    'a new dependency between folders: put the code where it needs no new one',
  );
  assert.deepEqual(
    recorded.filter(edge => !now.includes(edge)),
    [],
    'a dependency is gone: delete its line from layers.edges.txt, so that it stays gone',
  );
});

test('nothing imports from a layer above its own', () => {
  assert.ok(imports.length);
  // What is outside src, such as the data, is below everything.
  assert.deepEqual(
    imports.filter(({ file, target }) => !target.startsWith('..') && layerOf(target) > layerOf(file)),
    [],
  );
});

// No rack in view is said by null. Read as the live rack, it would be renamed, locked or written in its place.
test('nothing above the client takes a missing rack for the live one', () => {
  const found = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(name => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !within(name, ['client']))
    .filter(file => /\?\?\s*RACK_ID\b/.test(readFileSync(join(root, file), 'utf8')));
  assert.deepEqual(found, []);
});

for (const [folder, above] of Object.entries(BELOW)) {
  test(`${folder} imports nothing from ${above.join(' or ')}`, () => {
    assert.deepEqual(
      imports.filter(({ file, target }) => within(file, [folder]) && within(target, above)),
      [],
    );
  });
}

for (const folder of ['views', 'spatial']) {
  test(`${folder} takes nothing from the workbench but its contract`, () => {
    assert.deepEqual(
      imports.filter(
        ({ file, target }) =>
          within(file, [folder]) && within(target, ['workbench']) && !CONTRACT.includes(target.replace(/\.tsx?$/, '')),
      ),
      [],
    );
  });
}
