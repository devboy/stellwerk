import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition } from '../generated/contracts.ts';
import { panelImageURL } from './assetURL.ts';

test('the reduced copy is used exactly as long as it is not softer than the screen', () => {
  Object.assign(globalThis, { __ASSET_VERSION__: 'abc', __SHIPPED_PANELS__: ['panels/some-panel.png'] });
  const panel = { panelHeightMm: 128, panelAsset: { path: 'panels/some-panel.png' } } as Definition;
  assert.equal(panelImageURL(panel, 8), '/panels/display/some-panel.png?v=abc');
  assert.equal(panelImageURL(panel, 8.01), '/panels/some-panel.png');
  assert.equal(panelImageURL({ ...panel, panelAsset: undefined } as Definition, 1), undefined);
});

test('a picture this build does not ship is no picture, an uploaded one always is', () => {
  Object.assign(globalThis, { __ASSET_VERSION__: 'abc', __SHIPPED_PANELS__: [] });
  const panel = (path: string) => ({ panelHeightMm: 128, panelAsset: { path } }) as Definition;
  assert.equal(panelImageURL(panel('panels/not-shipped.png'), 1), undefined);
  assert.equal(panelImageURL(panel('panels/local-abc.png'), 9), '/panels/local-abc.png');
});
