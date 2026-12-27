import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RING, ringBreaks } from './ringBreaks.ts';

const radii = Array.from({ length: 400 }, (_, i) => i * 0.05);

test('a large ring has all its gaps at their own size', () => {
  const { gap, second, open } = ringBreaks(12);
  assert.equal(second, 1);
  assert.equal(open, 1);
  assert.equal(gap, ((2 * Math.PI * 12) / RING.gaps) * (1 - RING.filled));
});

test('a smaller ring keeps visible gaps, then only every second one, then none', () => {
  assert.ok(ringBreaks(5.8).gap >= RING.narrowestGap);
  assert.deepEqual([ringBreaks(4).second, ringBreaks(4).open], [0, 1]);
  assert.equal(ringBreaks(2).open, 0);
});

test('gaps that show leave more line than gap between them', () => {
  for (const radius of radii) {
    const { gap, second, open } = ringBreaks(radius);
    if (second === 1) assert.ok(gap <= (2 * Math.PI * radius) / RING.gaps / 2, `eight at ${radius}`);
    if (open === 1) assert.ok(gap <= (2 * Math.PI * radius) / (RING.gaps / 2) / 2, `four at ${radius}`);
  }
});

test('zooming never makes a ring jump', () => {
  for (const radius of radii) {
    const here = ringBreaks(radius),
      next = ringBreaks(radius + 0.05);
    assert.ok(Math.abs(next.second - here.second) < 0.1 && Math.abs(next.open - here.open) < 0.1, `at ${radius}`);
  }
});
