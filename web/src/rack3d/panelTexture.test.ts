import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLOSE_LIMITS,
  DISPLAY_LIMITS,
  fitPanelTexture,
  type PanelTextureFit,
  type TextureLimits,
} from './panelTexture.ts';

const LIMITS = [DISPLAY_LIMITS, CLOSE_LIMITS];
const assertBounded = ({ canvasWidth, canvasHeight }: PanelTextureFit, limits: TextureLimits) => {
  assert.ok(
    canvasHeight <= limits.maxHeight && canvasWidth <= limits.maxEdge && canvasWidth * canvasHeight <= limits.maxPixels,
  );
};

test('contains extreme-aspect artwork in a bounded panel canvas', () => {
  const panel = { width: 2 * 5.08, height: 128.5 };
  const fit = fitPanelTexture(4096, 1, panel, DISPLAY_LIMITS);
  assert.ok(fit);
  assertBounded(fit, DISPLAY_LIMITS);
  assert.ok(fit.width <= fit.canvasWidth && fit.height <= fit.canvasHeight);

  const scale = Math.min(panel.width / 4096, panel.height);
  const physicalRect = {
    x: (fit.x * panel.width) / fit.canvasWidth,
    y: (fit.y * panel.height) / fit.canvasHeight,
    width: (fit.width * panel.width) / fit.canvasWidth,
    height: (fit.height * panel.height) / fit.canvasHeight,
  };
  assert.ok(Math.abs(physicalRect.x - (panel.width - 4096 * scale) / 2) < 1e-12);
  assert.ok(Math.abs(physicalRect.y - (panel.height - scale) / 2) < 1e-12);
  assert.ok(Math.abs(physicalRect.width - 4096 * scale) < 1e-12);
  assert.ok(Math.abs(physicalRect.height - scale) < 1e-12);
});

// Catalog raster bounds: Mix is opaque RGB 115×1200 with black end rows, not white bars; TRS-A is RGBA 84×1108 with transparent mounting cutouts. Fit full bitmap bounds; color/alpha content is not a crop boundary.
test('preserves 2HP opaque-fallback and transparent-source bands without stretching', () => {
  const envelope = { width: 2 * 5.08, height: 128.5 };
  const cases = [
    {
      name: 'Mix opaque full raster',
      width: 115,
      height: 1200,
      expected: { x: 0, y: (128.5 - (10.16 * 1200) / 115) / 2, width: 10.16, height: (10.16 * 1200) / 115 },
    },
    {
      name: 'TRS-A transparent full raster',
      width: 84,
      height: 1108,
      expected: { x: (10.16 - (84 * 128.5) / 1108) / 2, y: 0, width: (84 * 128.5) / 1108, height: 128.5 },
    },
  ];
  for (const item of cases)
    for (const limits of LIMITS) {
      const fit = fitPanelTexture(item.width, item.height, envelope, limits);
      assert.ok(fit, item.name);
      const worldRect = {
        x: (fit.x * envelope.width) / fit.canvasWidth,
        y: (fit.y * envelope.height) / fit.canvasHeight,
        width: (fit.width * envelope.width) / fit.canvasWidth,
        height: (fit.height * envelope.height) / fit.canvasHeight,
      };
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        assert.ok(Math.abs(worldRect[key] - item.expected[key]) < 1e-12, `${item.name} ${key}`);
      }
    }
});

test('keeps Quadrax and canonical 14HP/56HP world fits stable under bounded canvases', () => {
  const cases = [
    { name: 'Quadrax', widthMm: 14 * 5.08, heightMm: 128.5, sourceWidth: 840, sourceHeight: 1518 },
    { name: 'canonical 14HP', widthMm: 14 * 5.08, heightMm: 128.5, sourceWidth: 7112, sourceHeight: 12850 },
    { name: 'canonical 56HP', widthMm: 56 * 5.08, heightMm: 128.5, sourceWidth: 28448, sourceHeight: 51400 },
  ];
  for (const item of cases)
    for (const limits of LIMITS) {
      const fit = fitPanelTexture(
        item.sourceWidth,
        item.sourceHeight,
        { width: item.widthMm, height: item.heightMm },
        limits,
      );
      assert.ok(fit, item.name);
      assertBounded(fit, limits);
      const worldWidth = (fit.width * item.widthMm) / fit.canvasWidth;
      const worldHeight = (fit.height * item.heightMm) / fit.canvasHeight;
      const scale = Math.min(item.widthMm / item.sourceWidth, item.heightMm / item.sourceHeight);
      assert.ok(Math.abs(worldWidth - item.sourceWidth * scale) < 1e-11, item.name);
      assert.ok(Math.abs(worldHeight - item.sourceHeight * scale) < 1e-11, item.name);
    }
});

test('rejects invalid dimensions without requesting a canvas', () => {
  assert.equal(fitPanelTexture(4096, 1, { width: 0, height: 128.5 }, DISPLAY_LIMITS), null);
  assert.equal(fitPanelTexture(Infinity, 1, { width: 10.16, height: 128.5 }, DISPLAY_LIMITS), null);
});
