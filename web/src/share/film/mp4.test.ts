import assert from 'node:assert/strict';
import test from 'node:test';
import { writeMp4, type EncodedFrame } from './mp4.ts';

type Box = { type: string; start: number; end: number };
const view = (file: Uint8Array) => new DataView(file.buffer, file.byteOffset, file.byteLength);
function boxes(file: Uint8Array, start = 0, end = file.length): Box[] {
  const found: Box[] = [];
  for (let at = start; at < end;) {
    const size = view(file).getUint32(at);
    found.push({ type: String.fromCharCode(...file.subarray(at + 4, at + 8)), start: at + 8, end: at + size });
    at += size;
  }
  return found;
}
function inside(file: Uint8Array, ...path: string[]): Box {
  let within = { type: '', start: 0, end: file.length };
  for (const type of path) {
    const box = boxes(file, within.start, within.end).find(item => item.type === type);
    assert.ok(box, path.join('/'));
    within = box;
  }
  return within;
}
const frame = (value: number, shownAt: number, key = false): EncodedFrame => ({
  data: new Uint8Array(value + 1).fill(value),
  key,
  shownAt,
});
const film = (frames: EncodedFrame[]) =>
  writeMp4({ width: 1080, height: 1920, framesPerSecond: 60, avcConfig: Uint8Array.of(1, 100, 0, 42), frames });
const table = ['moov', 'trak', 'mdia', 'minf', 'stbl'];

test('a player finds every frame where the index says it is', () => {
  const file = film([frame(10, 0, true), frame(20, 1), frame(30, 2)]);
  assert.deepEqual(
    boxes(file).map(({ type }) => type),
    ['ftyp', 'moov', 'mdat'],
  );
  const first = view(file).getUint32(inside(file, ...table, 'stco').start + 8),
    sizes = inside(file, ...table, 'stsz').start + 12;
  assert.equal(first, inside(file, 'mdat').start);
  let at = first;
  for (const [index, value] of [10, 20, 30].entries()) {
    const size = view(file).getUint32(sizes + index * 4);
    assert.deepEqual([...file.subarray(at, at + size)], Array(value + 1).fill(value));
    at += size;
  }
  assert.equal(at, file.length);
});

test('frames handed over in another order are shown in theirs, from the first moment on', () => {
  // Decoded as 0 3 1 2, shown as 0 1 2 3.
  const file = film([frame(1, 0, true), frame(2, 3), frame(3, 1), frame(4, 2)]),
    delays = inside(file, ...table, 'ctts').start + 8,
    shown: number[] = [];
  for (let run = 0, decoded = 0; run < view(file).getUint32(delays - 4); run += 1)
    for (let left = view(file).getUint32(delays + run * 8); left > 0; left -= 1)
      shown.push(decoded++ * 256 + view(file).getInt32(delays + run * 8 + 4));
  assert.deepEqual(
    shown.map(time => time / 256),
    [0, 3, 1, 2],
  );
});
