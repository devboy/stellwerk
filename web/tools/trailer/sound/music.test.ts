import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startOf } from './music.ts';

test('the music is moved by whole beats so that its part lands on the frame named', () => {
  const track = { start: 10, ratio: 1 },
    beat = 28 / 60;
  assert.equal(startOf(track, 0, 0), 10);
  // 5.6 s are twelve beats: a shot fourteen beats into the film needs the track to start two beats before its opening.
  assert.equal(startOf(track, 5.6, 14 * 28), 10 - 2 * beat);
});
