import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition } from '../generated/contracts.ts';
import { filterLibrary, makers } from './libraryFilter.ts';

const module = (manufacturer: string, model: string, hp: number) =>
  ({ id: `${model}-id`, manufacturer, model, variant: '', hp }) as Definition;
const library = [
  module('Intellijel', 'Quadrax', 24),
  module('Doepfer', 'A-182-2', 2),
  module('Doepfer', 'A-148', 8),
  module('Intellijel', 'Quad VCA', 9),
];
const found = (filter: Partial<Parameters<typeof filterLibrary>[1]>) =>
  filterLibrary(library, { query: '', maker: '', width: '', ...filter }).map(({ model }) => model);

test('search words, maker and width narrow the library together', () => {
  assert.deepEqual(found({}), ['A-148', 'A-182-2', 'Quad VCA', 'Quadrax']);
  assert.deepEqual(found({ query: 'quad intellijel' }), ['Quad VCA', 'Quadrax']);
  assert.deepEqual(found({ query: 'quad', width: 'wide' }), ['Quadrax']);
  assert.deepEqual(found({ maker: 'Doepfer', width: 'narrow' }), ['A-148', 'A-182-2']);
  assert.deepEqual(found({ width: 'medium' }), ['Quad VCA']);
  assert.deepEqual(makers(library), ['Doepfer', 'Intellijel']);
});
