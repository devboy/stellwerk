import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamCoat } from './streamCoat.ts';

test('a cable that others matter more than turns faint but stays, and is solid again outside the signal world', () => {
  const coat = createStreamCoat({ color: '#83bbff', kind: 'audio', reversed: false, certain: true, radiusMm: 1.75 });
  const solidity = (strength: number, level: number) => {
    coat.show(strength, level, 0, 100, 800);
    return coat.jacket.opacity;
  };
  assert.equal(solidity(1, 0.8), 1);
  const faint = solidity(1, 0.04);
  assert.ok(faint > 0.2 && faint < 0.5, `${faint}`);
  assert.equal(solidity(0, 0.04), 1);
  coat.dispose();
});
