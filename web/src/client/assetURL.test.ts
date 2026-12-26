import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition } from '../generated/contracts.ts';
import { panelImageURL } from './assetURL.ts';

const UPLOAD = `panels/local-${'a'.repeat(64)}.png`;
const panel = (path: string) => ({ id: 'maker/unit', panelHeightMm: 128, panelAsset: { path } }) as Definition;

test('the reduced copy is used exactly as long as it is not softer than the screen', () => {
  Object.assign(globalThis, { __ASSET_VERSION__: 'abc' });
  assert.equal(panelImageURL(panel(UPLOAD), 8), `/${UPLOAD.replace('panels/', 'panels/display/')}?v=abc`);
  assert.equal(panelImageURL(panel(UPLOAD), 8.01), `/${UPLOAD}`);
});

test('only an added picture is fetched by its path, any other leaves the module to its drawn face', () => {
  assert.equal(panelImageURL(panel('panels/maker-unit.png'), 1), undefined);
  assert.equal(panelImageURL(panel('https://elsewhere.example/a.png'), 1), undefined);
});
