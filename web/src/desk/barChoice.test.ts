import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barChoice } from './barChoice.ts';

test('the camera goes to the very thing that was named, whatever was at hand', () => {
  for (const [id, kind] of [
    ['synths', 'rack'],
    ['drums', 'rack'],
    ['boum', 'gear'],
  ] as const)
    assert.deepEqual(barChoice({ id, kind }, 'synths').camera, { to: 'thing', thing: id });
});

test('only another rack has to come to hand, and only a device is chosen', () => {
  const after = (id: string, kind: 'rack' | 'gear') => {
    const { opens, chooses } = barChoice({ id, kind }, 'synths');
    return { opens, chooses };
  };
  assert.deepEqual(after('drums', 'rack'), { opens: true, chooses: false });
  assert.deepEqual(after('synths', 'rack'), { opens: false, chooses: false });
  assert.deepEqual(after('boum', 'gear'), { opens: false, chooses: true });
});
