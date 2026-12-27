import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickedRacks, rackLine, rackWays } from './choice.ts';

const racks = Array.from({ length: 9 }, (_, i) => ({ id: `${i}`, name: `Rack ${i}`, detail: '' }));

const rows = (...widths: number[]) => widths.map(capacityHp => ({ capacityHp })) as Parameters<typeof rackLine>[1];

test("one of one's own racks is offered only while one is off the desk", () => {
  assert.deepEqual(rackWays(0), ['new', 'file']);
  assert.deepEqual(rackWays(2), ['new', 'file', 'own']);
});

test('many racks can be searched by name, a few are only listed', () => {
  assert.equal(pickedRacks(racks.slice(0, 8), '').searched, false);
  assert.equal(pickedRacks(racks, '').searched, true);
  assert.deepEqual(
    pickedRacks(racks, 'rack 7').found.map(({ id }) => id),
    ['7'],
  );
});

test('a rack says how big it is', () => {
  assert.equal(rackLine(1, rows(104, 104)), '1 module · 2 × 104 HP');
  assert.equal(rackLine(21, rows(104, 84)), '21 modules · 2 rows');
});
