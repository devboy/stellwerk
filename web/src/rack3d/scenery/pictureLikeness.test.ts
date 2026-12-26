import assert from 'node:assert/strict';
import test from 'node:test';
import { likeness, samePicture } from './pictureLikeness.ts';
import { groupByName } from './wallGroups.ts';

const picture = (width: number, height: number, grey: (x: number, y: number) => number) => {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1)
      data.fill(grey(x / width, y / height), (y * width + x) * 4, (y * width + x + 1) * 4);
  return likeness({ width, height, data });
};
const slope = (x: number, y: number) => Math.round(200 * x + 40 * y);

test('the same picture is known at another size, another one and another cut are not', () => {
  const one = picture(400, 500, slope);
  assert.ok(samePicture(one, picture(800, 1000, slope)));
  assert.ok(
    !samePicture(
      one,
      picture(400, 500, (x, y) => slope(1 - x, y)),
    ),
  );
  assert.ok(!samePicture(one, picture(500, 400, slope)));
});

test('files of the folder belong together by the name before their last part', () => {
  assert.equal(groupByName('1-tresor-25-years-front.jpg'), groupByName('2-tresor-25-years-lineup.jpg'));
  assert.equal(groupByName('3-tresor-25-years-front.jpg'), 'tresor-25-years');
  assert.equal(groupByName('poster.png'), undefined);
});
