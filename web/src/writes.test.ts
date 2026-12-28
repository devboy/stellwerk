import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { test } from 'node:test';
import { wires } from './generated/contracts.ts';

const root = import.meta.dirname;

/** Every file of the app outside the backend itself, tests aside. */
const sources = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter(name => /\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name) && !name.startsWith('backend' + sep))
  .map(name => ({ file: name.replaceAll(sep, '/'), text: readFileSync(join(root, name), 'utf8') }));

/** The operations a file asks the backend for, called on it or taken out of it. */
const operationsOf = (text: string) => [
  ...[...text.matchAll(/\bbackend\(\)\s*\??\.\s*(\w+)/g)].map(([, name]) => name!),
  ...[...text.matchAll(/\{([^{}]*)\}\s*=\s*backend\(\)/g)].flatMap(([, names]) => names!.match(/\w+/g) ?? []),
];
const changes = (name: string) => Object.entries(wires).some(([operation, wire]) => operation === name && wire.changes);

/** Who changes stored data: "file operation". */
const writes = () =>
  [
    ...new Set(
      sources.flatMap(({ file, text }) =>
        operationsOf(text)
          .filter(changes)
          .map(name => `${file} ${name}`),
      ),
    ),
  ].sort();

// A ratchet over what there is today: the list in writes.txt only ever gets shorter.
test('no file changes stored data that did not before', () => {
  const recorded = readFileSync(join(root, 'writes.txt'), 'utf8').split('\n').filter(Boolean);
  const now = writes();
  assert.deepEqual(
    now.filter(write => !recorded.includes(write)),
    [],
    'a new way to change stored data: go through the store instead',
  );
  assert.deepEqual(
    recorded.filter(write => !now.includes(write)),
    [],
    'a write is gone: delete its line from writes.txt, so that it stays gone',
  );
});

test('nothing keeps the backend under another name, where the list above would not see it', () => {
  assert.deepEqual(
    sources
      .filter(({ text }) => /(?:const|let|var)\s+\w+\s*=\s*backend\(\)(?!\s*\??\.)/.test(text))
      .map(({ file }) => file),
    [],
  );
});
