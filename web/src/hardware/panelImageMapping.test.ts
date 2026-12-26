import assert from 'node:assert/strict';
import test from 'node:test';
import { fitSourceContainRectMm, makePanelImageMapping, mapEnvelopeRectToCanvasPx } from './panelImageMapping.ts';

const base = {
  sourceSizePx: { width: 12, height: 8 },
  cropPx: { x: 2, y: 1, width: 8, height: 6 },
  envelopeMm: { width: 20, height: 10 },
  faceRectMm: { x: 3, y: 2, width: 12, height: 6 },
};

test('maps half-open crop edges to face edges and inverts crop corners', () => {
  const mapping = makePanelImageMapping({ ...base, sourceOrientationDeg: 0 });
  assert.ok(mapping);
  assert.deepEqual(mapping.sourcePixelToEnvelopeMm({ x: 2, y: 1 }), { x: 3, y: 2 });
  assert.deepEqual(mapping.sourcePixelToEnvelopeMm({ x: 10, y: 7 }), { x: 15, y: 8 });
  assert.deepEqual(mapping.envelopeMmToSourcePixel({ x: 15, y: 8 }), { x: 10, y: 7 });
  assert.equal(mapping.sourcePixelToEnvelopeMm({ x: 10.001, y: 7 }), null);
  assert.equal(mapping.sourcePixelToEnvelopeMm({ x: Number.NaN, y: 1 }), null);
  assert.equal(mapping.envelopeMmToSourcePixel({ x: 15.001, y: 8 }), null);
  assert.equal(mapping.envelopeMmToSourcePixel({ x: 3, y: Infinity }), null);
});

test('maps clockwise oriented crop edge coordinates and reverses each orientation', () => {
  for (const orientation of [0, 90, 180, 270] as const) {
    const mapping = makePanelImageMapping({ ...base, sourceOrientationDeg: orientation });
    assert.ok(mapping);
    for (const point of [
      { x: 2, y: 1 },
      { x: 10, y: 1 },
      { x: 2, y: 7 },
      { x: 10, y: 7 },
      { x: 5.5, y: 3.5 },
    ]) {
      const mapped = mapping.sourcePixelToEnvelopeMm(point);
      assert.ok(mapped);
      const restored = mapping.envelopeMmToSourcePixel(mapped);
      assert.ok(restored);
      assert.ok(Math.abs(restored.x - point.x) < 1e-10);
      assert.ok(Math.abs(restored.y - point.y) < 1e-10);
    }
    const cropBottomRight = mapping.sourcePixelToEnvelopeMm({ x: 10, y: 7 });
    assert.ok(cropBottomRight);
    const cropEdgeRoundTrip = mapping.envelopeMmToSourcePixel(cropBottomRight);
    assert.deepEqual(cropEdgeRoundTrip, { x: 10, y: 7 });
    assert.equal(mapping.sourcePixelToEnvelopeMm({ x: 10.01, y: 7 }), null);
    assert.equal(mapping.sourcePixelToEnvelopeMm({ x: 2, y: 7.01 }), null);
    const faceBottomRight = mapping.envelopeMmToSourcePixel({ x: 15, y: 8 });
    assert.ok(faceBottomRight);
    assert.deepEqual(mapping.sourcePixelToEnvelopeMm(faceBottomRight), { x: 15, y: 8 });
    assert.equal(mapping.envelopeMmToSourcePixel({ x: 15.01, y: 8 }), null);
    assert.equal(mapping.envelopeMmToSourcePixel({ x: 3, y: 8.01 }), null);
  }
  const clockwise = makePanelImageMapping({ ...base, sourceOrientationDeg: 90 });
  assert.ok(clockwise);
  assert.deepEqual(clockwise.sourcePixelToEnvelopeMm({ x: 2, y: 1 }), { x: 15, y: 2 });
});

test('rejects invalid source bounds, orientation, envelope, and face bounds', () => {
  assert.equal(makePanelImageMapping({ ...base, sourceOrientationDeg: 0, cropPx: { ...base.cropPx, x: 5 } }), null);
  assert.equal(makePanelImageMapping({ ...base, sourceOrientationDeg: 45 as unknown as 0 }), null);
  assert.equal(
    makePanelImageMapping({ ...base, sourceOrientationDeg: 0, faceRectMm: { ...base.faceRectMm, width: 18 } }),
    null,
  );
  assert.equal(fitSourceContainRectMm({ width: 0, height: 1 }, base.envelopeMm), null);
  assert.equal(mapEnvelopeRectToCanvasPx(base.faceRectMm, base.envelopeMm, { width: Infinity, height: 10 }), null);
});

test('fits physical contain rectangle before independent canvas axis mapping', () => {
  const physical = fitSourceContainRectMm({ width: 115, height: 1200 }, { width: 10.16, height: 128.5 });
  assert.ok(physical);
  assert.equal(physical.width, 10.16);
  assert.ok(Math.abs(physical.height - (10.16 * 1200) / 115) < 1e-12);
  const canvas = mapEnvelopeRectToCanvasPx(physical, { width: 10.16, height: 128.5 }, { width: 161, height: 2048 });
  assert.ok(canvas);
  assert.equal(canvas.x, 0);
  assert.equal(canvas.width, 161);
  assert.ok(Math.abs(canvas.y - physical.y * (2048 / 128.5)) < 1e-12);
  assert.ok(Math.abs(canvas.height - physical.height * (2048 / 128.5)) < 1e-12);
});

test('a picture that fills its panel is taken whatever the two are divided by', () => {
  const refused: string[] = [];
  for (let width = 60; width < 400; width += 7.5)
    for (let height = 20; height < 180; height += 2.9) {
      const envelope = { width, height },
        pixels = { width: Math.floor((width / height) * 662), height: 662 },
        rect = fitSourceContainRectMm(pixels, envelope);
      if (!rect || !mapEnvelopeRectToCanvasPx(rect, envelope, pixels)) refused.push(`${width} x ${height}`);
    }
  assert.deepEqual(refused, []);
});
