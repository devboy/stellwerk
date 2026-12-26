import assert from 'node:assert/strict';
import test from 'node:test';
import { boardOffsets, type BoardPiece } from './boardLayout.ts';

const piece = (id: string, x: number, front: number, width: number, height: number): BoardPiece => ({
  id,
  x,
  front,
  extent: { x: -8, y: 0, width, height },
});

test('things stand left to right as on the desk, what is behind makes way upwards, and nothing overlaps', () => {
  const pieces = [
    piece('rack', 0, 200, 550, 600),
    piece('front', 560, 200, 390, 300),
    piece('behind', 560, -20, 390, 300),
  ];
  const { offsets } = boardOffsets(pieces, 'rack');
  assert.deepEqual(offsets.get('rack'), { x: 0, y: 0 });
  const boxes = pieces.map(({ id, extent }) => ({
    id,
    ...extent,
    x: extent.x + offsets.get(id)!.x,
    y: extent.y + offsets.get(id)!.y,
  }));
  const [rack, front, behind] = boxes;
  assert.ok(front!.x >= rack!.x + rack!.width);
  assert.equal(front!.y + front!.height, rack!.y + rack!.height);
  assert.ok(behind!.y + behind!.height < front!.y);
});
