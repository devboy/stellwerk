import assert from 'node:assert/strict';
import test from 'node:test';
import { boardOffsets, type BoardPiece } from './boardLayout.ts';

const piece = (id: string, x: number, front: number, width: number, height: number, across = width): BoardPiece => ({
  id,
  x,
  front,
  across,
  words: 0,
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
      piece(id, (from + to) / 2, front, to - from + 2 * rim, 300, to - from);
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

test('what stands level with the front of a case stays low beside it, and names make it move aside', () => {
  // A case of 5 rows and 126 HP, an OXI 30 mm to its right and a second rack beyond; the right one is at hand.
  const pieces: BoardPiece[] = [
    piece('case', 0, 215, 656, 750, 737),
    piece('oxi', 736, 215, 387, 280, 375),
    { ...piece('next', 1330, 215, 656, 750, 737), words: 170 },
  ];
  const { offsets } = boardOffsets(pieces, 'next');
  const box = (id: string) => {
    const { extent, words } = pieces.find(piece => piece.id === id)!,
      at = offsets.get(id)!;
    return {
      left: extent.x + at.x - words,
      right: extent.x + at.x + extent.width,
      bottom: extent.y + at.y + extent.height,
    };
  };
  assert.equal(box('oxi').bottom, box('case').bottom);
  assert.equal(box('next').bottom, box('case').bottom);
  assert.ok(box('oxi').left >= box('case').right);
  assert.ok(box('next').left >= box('oxi').right);
});
