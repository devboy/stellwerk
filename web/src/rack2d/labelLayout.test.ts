import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANCHOR_LABEL_FONT_MM,
  labelWidthMm,
  layoutAnchorLabels,
  type LabelAnchor,
  type PlacedLabel,
} from './labelLayout.ts';

const anchor = (label: string, xMm: number, yMm: number, halfWidthMm = 3, halfHeightMm = halfWidthMm): LabelAnchor => ({
  label,
  xMm,
  yMm,
  halfWidthMm,
  halfHeightMm,
});

function boxOf(label: string, placed: PlacedLabel) {
  const width = labelWidthMm(label);
  const left =
    placed.textAnchor === 'start' ? placed.x : placed.textAnchor === 'end' ? placed.x - width : placed.x - width / 2;
  return {
    left,
    right: left + width,
    top: placed.y - ANCHOR_LABEL_FONT_MM * 0.75,
    bottom: placed.y + ANCHOR_LABEL_FONT_MM * 0.2,
  };
}

function assertClear(anchors: LabelAnchor[], width: number, height: number) {
  const placed = layoutAnchorLabels(anchors, width, height);
  const boxes = anchors.flatMap((item, index) => {
    const position = placed[index];
    return position ? [{ item, box: boxOf(item.label, position) }] : [];
  });
  boxes.forEach(({ item, box }, index) => {
    assert.ok(
      box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height,
      `${item.label} leaves the panel`,
    );
    for (const glyph of anchors)
      assert.ok(
        box.right <= glyph.xMm - glyph.halfWidthMm ||
          box.left >= glyph.xMm + glyph.halfWidthMm ||
          box.bottom <= glyph.yMm - glyph.halfHeightMm ||
          box.top >= glyph.yMm + glyph.halfHeightMm,
        `${item.label} covers ${glyph.label}`,
      );
    for (const other of boxes.slice(index + 1))
      assert.ok(
        box.right <= other.box.left ||
          box.left >= other.box.right ||
          box.bottom <= other.box.top ||
          box.top >= other.box.bottom,
        `${item.label} covers label ${other.item.label}`,
      );
  });
  return placed;
}

test('labels in dense grids stay clear of every jack and of each other', () => {
  for (const pitch of [8, 10, 12, 15, 22]) {
    const anchors = Array.from({ length: 30 }, (_, index) =>
      anchor(index % 3 ? `CV ${index}` : 'Push encoder', 8 + (index % 5) * pitch, 12 + Math.floor(index / 5) * pitch),
    );
    assertClear(anchors, 8 * 2 + pitch * 4, 128.5);
  }
});

test('a label moves to a free side, and is left to the callout when there is none', () => {
  const [free] = assertClear([anchor('MARK', 15, 60)], 60, 128.5);
  assert.equal(free!.textAnchor, 'start');
  const [atRightEdge] = assertClear([anchor('MARK', 50, 60), anchor('', 50, 70), anchor('', 50, 50)], 60, 128.5);
  assert.equal(atRightEdge!.textAnchor, 'end');
  assert.deepEqual(assertClear([anchor('Lower channel output', 7, 60)], 14, 128.5), [null]);
});

test('labels clear the whole of a long horizontal slot', () => {
  const [slot, jack] = assertClear([anchor('XFADE', 30, 60, 18, 3.5), anchor('OUT', 30, 70)], 80, 128.5);
  assert.ok(slot && jack);
});

test('labels of co-centred controls clear the outer ring', () => {
  const placed = assertClear([anchor('OUTER', 40, 60, 8), anchor('INNER', 40, 60, 3)], 80, 128.5);
  assert.ok(placed.every(Boolean));
});
