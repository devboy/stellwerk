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

test('things that stand as near as the desk allows stay side by side', () => {
  const rim = 6,
    gear = (id: string, from: number, to: number, front: number) =>
      piece(id, (from + to) / 2, front, to - from + 2 * rim, 300);
  const pieces = [
    piece('rack', 0, 200, 625, 600),
    gear('octa', 355, 695, 200),
    gear('rytm', 357, 743, -60),
    gear('xone', 780, 970, 200),
    gear('near', 980, 1076, 200),
  ];
  const { offsets } = boardOffsets(pieces, 'rack');
  const bottom = (id: string) => {
    const { extent } = pieces.find(piece => piece.id === id)!;
    return extent.y + extent.height + offsets.get(id)!.y;
  };
  assert.equal(bottom('xone'), bottom('octa'));
  assert.equal(bottom('near'), bottom('octa'));
  assert.ok(bottom('rytm') < bottom('octa'));
});
