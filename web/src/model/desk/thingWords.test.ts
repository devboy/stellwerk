import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aThing, withItsCables } from './thingWords.ts';

test('a rack is called by its name, a device and what stands in the studio with the article', () => {
  assert.equal(aThing('Dominic', { rack: 'r' }), 'Dominic');
  assert.equal(aThing('Octatrack MKII', { gear: 'elektron/octatrack-mkii' }), 'the Octatrack MKII');
  assert.equal(aThing('Lamp'), 'the Lamp');
});

test('taking a thing off says which cables go with it', () => {
  const taken = (cables: number) => `Took ${withItsCables('the Octatrack MKII', cables)} off the desk`;
  assert.equal(taken(5), 'Took the Octatrack MKII and its 5 cables off the desk');
  assert.equal(taken(1), 'Took the Octatrack MKII and its cable off the desk');
  assert.equal(taken(0), 'Took the Octatrack MKII off the desk');
});
