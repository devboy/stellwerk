import assert from 'node:assert/strict';
import test from 'node:test';
import { agreeing, correct } from './library-fixes.mjs';

const module = () => ({
  id: 'maker/unit',
  model: 'Unit',
  defaultVariant: 'silver',
  variants: [{ id: 'silver' }, { id: 'black' }],
  ports: [],
  controls: [
    { id: 'limit', diameterMm: 9 },
    { id: 'menu', yMm: 10 },
  ],
});

test('a correction changes only what still is as it was taken to be, and only once', () => {
  const unit = module(),
    size = { part: 'limit', field: 'diameterMm', old: 4, new: 4.8 };
  assert.match(correct(unit, size).left[0], /limit diameterMm: the library says 9, not 4/);
  const key = { part: 'menu', field: 'keySizeMm', old: null, new: [13, 10] };
  assert.equal(correct(unit, key).changed.length, 1);
  assert.deepEqual(unit.controls[1].keycap, { widthMm: 13, heightMm: 10 });
  assert.equal(correct(unit, key).changed.length, 0);
  assert.match(correct(unit, { part: null, field: 'model', old: 'unit_black', new: 'unit' }).left[0], /says "Unit"/);
});

test('places and colours of another faceplate go to that faceplate, its sizes to the module', () => {
  const unit = module();
  correct(unit, { variant: 'black', part: 'menu', field: 'yMm', old: 10, new: 12 });
  correct(unit, { variant: 'black', part: 'menu', field: 'diameterMm', old: null, new: 6 });
  assert.deepEqual(
    [unit.controls[1].yMm, unit.controls[1].diameterMm, unit.variants[1].controls.menu],
    [10, 6, { yMm: 12 }],
  );
});

test('corrections that contradict each other are left to a person, unless they are for places on different faceplates', () => {
  const size = (variant, value) => ({
    id: 'maker/unit',
    variant,
    part: 'limit',
    field: 'diameterMm',
    old: null,
    new: value,
  });
  const place = (variant, value) => ({ id: 'maker/unit', variant, part: 'menu', field: 'yMm', old: null, new: value });
  const { agreed, disputed } = agreeing([size('silver', 5), size('black', 14), place('silver', 1), place('black', 2)]);
  assert.deepEqual(
    agreed.map(fix => fix.new),
    [1, 2],
  );
  assert.match(disputed[0], /maker\/unit limit diameterMm: corrections disagree \(5 or 14\)/);
});
