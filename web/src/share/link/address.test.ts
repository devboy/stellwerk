import assert from 'node:assert/strict';
import test from 'node:test';
import { askedFor, linkTo } from './address.ts';

test('what an address asks for is what its link was made of, and anything else asks for nothing', () => {
  const page = 'https://a.example/stellwerk/';
  for (const asked of [{ code: '2abc-_' }, { example: 'vile-tensor' }])
    assert.deepEqual(askedFor(new URL(linkTo(page, asked)).hash), asked);
  assert.equal(linkTo(page, { example: 'vile-tensor' }), `${page}#example=vile-tensor`);
  for (const hash of ['', '#', '#r=', '#example=', '#example', '#top', 'example=vile-tensor'])
    assert.equal(askedFor(hash), null, hash);
});
