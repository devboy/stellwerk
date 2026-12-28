import assert from 'node:assert/strict';
import test from 'node:test';
import { inMillimetres, present, type Standing } from '../model/desk/layout.ts';
import { landing } from './landing.ts';

const standing = (id: string, rack: string): Standing => ({
  thing: { id, rack, place: { x: 0, z: 0 } },
  name: rack,
  size: { width: 500, depth: 300 },
  beside: [],
  place: inMillimetres({ x: 0, z: 0 }),
});
const ids = () => {
  let next = 0;
  return () => `n${++next}`;
};

test('a rack asked for from a rack that stood alone starts the desk with both, beside one another', () => {
  const from = {
    desk: null,
    rack: 'rack',
    standing: [standing('rack', 'rack')],
    studio: [],
    keptPlaces: [],
    known: new Set(['rack']),
  };
  const step = landing(from, 'fresh', 'New rack', { width: 500, depth: 300 }, ids())!;
  assert.deepEqual(step.desk, { ownOf: 'rack' });
  assert.deepEqual(step.members, ['rack', 'fresh']);
  const [first, second] = step.ops.map(op => op.put!.thing);
  assert.equal(first!.id, 'rack', 'it keeps the name it had alone');
  assert.notDeepEqual(second!.place, first!.place);
});

test('on a desk that is there it adds only the new one, and says nothing without room', () => {
  const desk = { format: 1, id: 'd', things: [{ id: 't', rack: 'rack', place: { x: 0, z: 0 } }], cables: [] };
  const from = {
    desk,
    rack: 'rack',
    standing: [standing('t', 'rack')],
    studio: [],
    keptPlaces: [],
    known: new Set(['rack']),
  };
  const step = landing(from, 'fresh', 'New rack', { width: 500, depth: 300 }, ids())!;
  assert.deepEqual(
    step.ops.map(op => op.put!.thing.rack),
    ['fresh'],
  );
  assert.equal(landing(from, 'fresh', 'New rack', { width: 9000, depth: 9000 }, ids()), null);
});

test('a deleted rack is not there to see, unless it is at hand', () => {
  const things = [standing('one', 'a').thing, standing('two', 'b').thing];
  const seen = (atHand: string) => present(things, atHand, new Set(['b'])).map(thing => thing.id);
  assert.deepEqual(seen('a'), ['one']);
  assert.deepEqual(seen('b'), ['one', 'two']);
});
