import assert from 'node:assert/strict';
import test from 'node:test';
import { besideCorner, type Meeting } from './besideCorner.ts';

const corner = { top: 600, bottom: 690, right: 230 },
  card = { top: 490, bottom: 620, width: 860 },
  meeting = { card, corner, gap: 14, narrowest: 480 };

test('a card that does not reach the corner keeps its width', () => {
  assert.deepEqual(besideCorner({ ...meeting, page: 1440 }), { alone: false });
  assert.deepEqual(besideCorner({ ...meeting, page: 1024, card: { ...card, top: 300, bottom: 500 } }), {
    alone: false,
  });
});

test('where they would meet it is narrower, and where that is too narrow it stands alone', () => {
  const fitted = besideCorner({ ...meeting, page: 1024, card: { ...card, width: 860 } } as Meeting);
  assert.deepEqual(fitted, { width: 536, alone: false });
  assert.deepEqual(besideCorner({ ...meeting, page: 390, card: { ...card, width: 358 } }), { alone: true });
});
