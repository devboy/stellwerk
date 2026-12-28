import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bounded, NO_PICTURE, pictureStatus } from './pictureWait.ts';

test('a picture that never comes is refused after the bound, and its job told to stop', async () => {
  let told: AbortSignal | undefined;
  const never = bounded(
    signal => {
      told = signal;
      return new Promise(() => {});
    },
    new AbortController().signal,
    10,
  );
  await assert.rejects(never, { message: NO_PICTURE });
  assert.equal(told!.aborted, true);
  assert.equal(await bounded(async () => 'picture', new AbortController().signal, 10), 'picture');
});

test('in the place of a picture stands the wait, then the refusal, and nothing once it is there', () => {
  assert.equal(pictureStatus(false, false), 'Taking the picture');
  assert.equal(pictureStatus(false, true), NO_PICTURE);
  assert.equal(pictureStatus(true, false), null);
});
