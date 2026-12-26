import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, DeskOp } from '../../generated/contracts.ts';
import { takeOver } from './takeOver.ts';

const place = { x: 0, z: 0 },
  end = (thing: string, instance?: string) => ({ thing, instance, port: 'out' });
const theirs: Desk = {
  format: 1,
  id: 'theirs',
  name: 'Live',
  size: { widthMm: 2400, depthMm: 1000 },
  things: [
    { id: 'left', rack: 'rack', place },
    { id: 'right', rack: 'idea', place: { x: 40, z: 0, turn: 2 } },
    { id: 'box', gear: 'maker/box', place: { x: 20, z: 0 }, values: { level: 3 } },
  ],
  cables: [
    { id: 'a', from: end('left', 'vca'), to: end('box') },
    { id: 'b', from: end('right', 'vca'), to: end('box') },
    { id: 'c', from: end('box'), to: end('speakers') },
  ],
};
const of = <Key extends keyof DeskOp>(ops: readonly DeskOp[], key: Key) => ops.flatMap(op => op[key] ?? []);

test('a desk is taken over with its racks under their names here', () => {
  const ops = takeOver(
    theirs,
    new Map([
      ['rack', 'mine-1'],
      ['idea', 'mine-2'],
    ]),
  );
  assert.deepEqual(
    of(ops, 'put').map(({ thing }) => thing),
    [{ ...theirs.things[0], rack: 'mine-1' }, { ...theirs.things[1], rack: 'mine-2' }, theirs.things[2]],
  );
  assert.deepEqual(
    of(ops, 'connect').map(({ cable }) => cable),
    theirs.cables,
  );
  assert.deepEqual([of(ops, 'rename')[0]!.name, of(ops, 'resize')[0]!.size], [theirs.name, theirs.size]);
});

test('a rack that is not taken along leaves out its cables, and nothing else', () => {
  const ops = takeOver(theirs, new Map([['idea', 'mine-2']]));
  assert.deepEqual(
    of(ops, 'put').map(({ thing }) => thing.id),
    ['right', 'box'],
  );
  assert.deepEqual(
    of(ops, 'connect').map(({ cable }) => cable.id),
    ['b', 'c'],
  );
});
