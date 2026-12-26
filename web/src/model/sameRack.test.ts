import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition, Project } from '../generated/contracts.ts';
import { rebased, sameRack } from './sameRack.ts';

const module = (id: string, model = id): Definition => ({
  id,
  manufacturer: 'Maker',
  model,
  variant: '',
  hp: 8,
  panelHeightMm: 128.5,
  ports: [],
  controls: [],
  sources: [],
});

const rack = (definitions: Definition[], ...used: string[]): Project => ({
  version: 1,
  name: 'Rack',
  definitions,
  instances: used.map(definitionId => ({ id: `on-${definitionId}`, definitionId, status: 'off-rack', values: {} })),
  case: { name: 'Case', banks: [], rows: [], placements: [], sourceNotes: [], geometryConfidence: 'unmeasured' },
  patch: { connections: [], paths: [] },
});

test('a rack that leaves out what it does not use is the same rack, one that loses a used module is not', () => {
  const made = rack([module('a'), module('b')], 'a');
  assert.ok(sameRack(made, rack([module('a')], 'a')));
  assert.ok(!sameRack(made, rack([], 'a')));
  assert.ok(!sameRack(made, rack([module('a', 'Another')], 'a')));
});

test('an old undo step takes the library as it is now, and keeps what it changed itself', () => {
  const snapshot = rack([module('a'), module('b'), module('unused')], 'a', 'b'),
    stored = rack([module('a', 'Improved'), module('b')], 'a', 'b'),
    step = rack([module('a'), module('b', 'Edited here'), module('unused')], 'a');
  assert.deepEqual(rebased([step], snapshot, stored)[0]!.definitions, [
    module('a', 'Improved'),
    module('b', 'Edited here'),
  ]);
});
