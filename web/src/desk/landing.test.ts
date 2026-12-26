import assert from 'node:assert/strict';
import test from 'node:test';
import { inMillimetres, type Standing } from './layout.ts';
import { landing } from './landing.ts';

const standing = (id: string, rack: string): Standing => ({
  thing: { id, rack, place: { x: 0, z: 0 } },
  name: rack,
  size: { width: 500, depth: 300 },
  beside: null,
  place: inMillimetres({ x: 0, z: 0 }),
});
const ids = () => {
  let next = 0;
  return () => `n${++next}`;
};

test('a rack asked for from a rack that stood alone starts the desk with both, beside one another', () => {
  const from = { desk: null, rack: 'rack', standing: [standing('rack', 'rack')], known: new Set(['rack']) };
  const step = landing(from, 'fresh', 'New rack', { width: 500, depth: 300 }, ids())!;
  assert.equal(step.desk, 'on-rack');
  assert.deepEqual(step.members, ['rack', 'fresh']);
  const [first, second] = step.ops.map(op => op.put!.thing);
  assert.equal(first!.rack, 'rack');
  assert.notDeepEqual(second!.place, first!.place);
});

test('on a desk that is there it adds only the new one, and says nothing without room', () => {
  const desk = { format: 1, id: 'd', things: [{ id: 't', rack: 'rack', place: { x: 0, z: 0 } }], cables: [] };
  const from = { desk, rack: 'rack', standing: [standing('t', 'rack')], known: new Set(['rack']) };
  const step = landing(from, 'fresh', 'New rack', { width: 500, depth: 300 }, ids())!;
  assert.deepEqual(
    step.ops.map(op => op.put!.thing.rack),
    ['fresh'],
  );
  assert.equal(landing(from, 'fresh', 'New rack', { width: 9000, depth: 9000 }, ids()), null);
});
