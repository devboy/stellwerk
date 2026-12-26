import assert from 'node:assert/strict';
import test from 'node:test';
import postcss from 'postcss';
import { interfacePixels } from '../../tools/interfacePixels.ts';
import { scaleFor } from './scale.ts';

test('the interface grows with the window, but more slowly, and never gets smaller than designed', () => {
  const near = (value: number, wanted: number) =>
    assert.ok(Math.abs(value - wanted) < 1e-9, `${value} instead of ${wanted}`);
  near(scaleFor({ width: 1600, height: 1000 }), 1);
  near(scaleFor({ width: 1100, height: 720 }), 1);
  near(scaleFor({ width: 3840, height: 2000 }), 1.65);
  near(scaleFor({ width: 3840, height: 1000 }), 1);
  assert.ok(scaleFor({ width: 3840, height: 2000 }, 'large') > 1.9);
});

test('styles follow the interface, lines stay whole pixels, and drawings in other units are left alone', async () => {
  const css = async (file: string, value: string) =>
    (await postcss([interfacePixels()]).process(`a { b: ${value} }`, { from: file })).css.slice(7, -2);
  assert.equal(
    await css('/web/src/design/x.css', '16px calc(100% - 8px) 0px -24px'),
    '1rem calc(100% - 0.5rem) 0px -1.5rem',
  );
  assert.equal(
    await css('/web/src/design/x.css', '0 1px var(--hairline)'),
    '0 max(1px, round(0.0625rem, 1px)) var(--hairline)',
  );
  assert.equal(await css('/web/src/rack2d/rack2d.css', '16px'), '16px');
});
