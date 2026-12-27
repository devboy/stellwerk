import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aThing } from './thingWords.ts';

test('a rack is called by its name, a device and what stands in the studio with the article', () => {
  assert.equal(aThing('Dominic', { rack: 'r' }), 'Dominic');
  assert.equal(aThing('Octatrack MKII', { gear: 'elektron/octatrack-mkii' }), 'the Octatrack MKII');
  assert.equal(aThing('Lamp'), 'the Lamp');
});
