import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Definition } from '../generated/contracts.ts';
import { patched } from './testProject.ts';
import { findModules, freeStretches, LOOSE, matchRank, readModuleQuery } from './searchTerms.ts';
import { jackAfter, neighbour } from '../workbench/rackWays.ts';

const project = patched();
project.definitions[0] = { ...project.definitions[0]!, model: 'Belgrad', manufacturer: 'Xaoc', hp: 14 };
project.definitions[1] = { ...project.definitions[1]!, model: 'Ripples', manufacturer: 'Mutable' };

test('widths and room are read out of the words', () => {
  assert.deepEqual(readModuleQuery('mutable 8hp'), { words: ['mutable'], hp: { from: 8, to: 8 }, fits: false });
  assert.deepEqual(readModuleQuery('<=10 hp fits'), { words: [], hp: { from: 0, to: 10 }, fits: true });
});

test('modules are found by maker, start of the name and width', () => {
  assert.deepEqual(
    findModules(project, 'bel').map(({ name }) => name),
    ['Belgrad'],
  );
  assert.deepEqual(
    findModules(project, 'mutable').map(({ name }) => name),
    ['Ripples'],
  );
  assert.deepEqual(
    findModules(project, '14hp').map(({ name }) => name),
    ['Belgrad'],
  );
});

test('the start of a name comes first, then the maker, and loose matches only when nothing else fits', () => {
  assert.deepEqual(
    ['Doors', 'Belgrad', 'Quad Door', 'Outdoor', 'Quad VCA'].map((name, index) =>
      matchRank(['do'], name, index === 1 ? 'Doepfer' : 'Maker'),
    ),
    [0, 1, 2, 3, LOOSE],
  );
});

test('free stretches are what no module covers', () => {
  assert.deepEqual(freeStretches(patched()), [{ rowId: 'r', label: 'Top', hp: 52 }]);
});

test('arrows walk through the row, and J through the jacks', () => {
  assert.equal(neighbour(project, 'b', 'right'), 'c');
  assert.equal(neighbour(project, 'd', 'right'), null);
  assert.equal(jackAfter(project, 'a', null, 1), 'out1');
  assert.equal(jackAfter(project, 'a', 'out1', 1), 'out2');
});

const library = patched();
const entry = (id: string, model: string, manufacturer: string, hp: number, description: string) => ({
  ...library.definitions[0]!,
  id,
  model,
  manufacturer,
  variant: '',
  hp,
  description,
});
library.definitions = [
  entry('a', 'Filter 8', 'Doepfer', 8, ''),
  entry('b', 'Ripples', 'Mutable', 8, 'Liquid filter'),
  entry('c', 'A-106-5', 'Doepfer', 8, '12dB multimode filter'),
  entry('d', 'Bark', 'Filterworks', 14, ''),
  entry('e', 'Mix', 'Doepfer', 4, 'Saves a profile'),
  entry('f', 'C-012', 'Ladik', 4, 'Reference visually registered to the maker image of a filter, not CAD.'),
  entry('g', 'Wide', 'Doepfer', 100, 'Filter bank'),
];
library.instances = [];
library.case = { ...library.case, placements: [] };
const found = (query: string) => findModules(library, query).map(({ name }) => name);

test('name before maker before description, where only words that begin count', () => {
  assert.deepEqual(found('fil'), ['Filter 8', 'Bark', 'A-106-5', 'Ripples', 'Wide']);
});

test('several words over several fields, with widths and room', () => {
  assert.deepEqual(found('doepfer filter'), ['Filter 8', 'A-106-5', 'Wide']);
  assert.deepEqual(found('filter 8hp'), ['Filter 8', 'A-106-5', 'Ripples']);
  assert.deepEqual(found('8hp'), ['A-106-5', 'Filter 8', 'Ripples']);
  assert.ok(found('fits').length === 6 && !found('fits').includes('Wide'));
  assert.deepEqual(found('filter fits doepfer'), ['Filter 8', 'A-106-5']);
});

test('only a module found by its description says why', () => {
  assert.deepEqual(
    findModules(library, 'fil').map(({ excerpt }) => excerpt !== null),
    [false, false, true, true, true],
  );
});

test('a module found by its kind comes before one that only mentions the word, and shows no excerpt for it', () => {
  const kit = (id: string, model: string, description: string, does: Definition['does']): Definition => ({
    ...project.definitions[0]!,
    id,
    model,
    manufacturer: 'Maker',
    description,
    does,
  });
  const modules = [
    kit('mention', 'Abe', 'Patches into any filter', ['effect']),
    kit('kind', 'Zed', 'Ladder', ['filter']),
    kit('both', 'Cee', 'Low-pass filter', ['filter']),
  ];
  const listed = findModules(project, 'filter', {}, modules);
  assert.deepEqual(
    listed.map(({ name }) => name),
    ['Cee', 'Zed', 'Abe'],
  );
  assert.deepEqual(
    listed.map(({ excerpt }) => excerpt),
    [null, null, '…into any filter'],
  );
});

test('without words everything is listed by name, as before', () => {
  assert.deepEqual(found(''), ['A-106-5', 'Bark', 'C-012', 'Filter 8', 'Mix', 'Ripples', 'Wide']);
});

test('a module with several panels is one row, shown with the one asked for, else the one taken last', () => {
  const panels = patched();
  const definition = {
    ...panels.definitions[0]!,
    id: 'metro',
    model: 'Metropolix',
    manufacturer: 'Intellijel',
    defaultVariant: 'silver',
    variants: [
      { id: 'silver', name: 'Silver' },
      { id: 'black', name: 'Black' },
    ],
  };
  panels.definitions = [definition];
  panels.instances = [];
  panels.case = { ...panels.case, placements: [] };
  const shown = (query: string, lastTaken?: Record<string, string>) =>
    findModules(panels, query, lastTaken).map(found => found.panels.find(({ on }) => on)!.id);
  assert.deepEqual(shown('metro'), ['silver']);
  assert.deepEqual(shown('metro black'), ['black']);
  assert.deepEqual(shown('black'), ['black']);
  assert.deepEqual(shown('metro', { metro: 'black' }), ['black']);
  assert.deepEqual(shown('silver', { metro: 'black' }), ['silver']);
  assert.deepEqual(shown('gold'), []);
});

test('a missing module cannot be added again', () => {
  const missing = patched();
  missing.definitions = [{ ...missing.definitions[0]!, standIn: true }];
  missing.instances = [];
  assert.deepEqual(findModules(missing, ''), []);
});

test('“1u” finds modules of 1U, and “fits” counts only rows of their format', () => {
  const tile = { ...project.definitions[0]!, id: 'tile', model: 'Tile', hp: 6, panelHeightMm: 43.18 };
  const names = (text: string, of = project) => findModules(of, text, {}, [tile]).map(({ name }) => name);
  assert.deepEqual(names('1u'), ['Tile']);
  assert.deepEqual(names('1u fits'), []);
  const row = { ...project.case.rows[0]!, id: 'one', pitchMm: 44.45, format: '1u-pulplogic' as const };
  assert.deepEqual(names('1u fits', { ...project, case: { ...project.case, rows: [...project.case.rows, row] } }), [
    'Tile',
  ]);
});

test('an instrument comes before what is made to go with it, where the words match both as well', () => {
  const family = ['pamelas-disco', 'pamelas-new-workout', 'pamelas-pro-workout', 'pamelas-workout'].map(
    name =>
      JSON.parse(
        readFileSync(new URL(`../../../data/library/alm-busy-circuits/${name}/module.json`, import.meta.url), 'utf8'),
      ) as Definition,
  );
  assert.deepEqual(
    findModules(library, 'pamela', {}, family).map(({ name }) => name),
    ["Pamela's NEW Workout", "Pamela's PRO Workout", "Pamela's Workout", "Pamela's Disco"],
  );
  assert.equal(findModules(library, 'disco', {}, family)[0]!.name, "Pamela's Disco");
});
