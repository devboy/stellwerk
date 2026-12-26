import assert from 'node:assert/strict';
import test from 'node:test';
import { createFrameMeter } from './frameMeter.ts';

/** Moves for a while: each frame is wanted shortly after the previous one was drawn. Returns when the last was drawn. */
function move(meter: ReturnType<typeof createFrameMeter>, start: number, intervals: readonly number[]) {
  let now = start;
  meter.wanted(now - 5);
  meter.drawn(now);
  for (const interval of intervals) {
    meter.wanted(now + 3);
    now += interval;
    meter.drawn(now);
  }
  return now;
}
const repeat = (count: number, value: number) => Array<number>(count).fill(value);
const close = (actual: number | null, expected: number, slack = 1) =>
  assert.ok(actual !== null && Math.abs(actual - expected) < slack, `${actual} is not about ${expected}`);

test('shows the refresh rate of the display when every frame arrives, at 60 and at 120 Hz', () => {
  for (const hertz of [60, 120]) {
    const meter = createFrameMeter(() => 1000 / hertz);
    const reading = meter.read(move(meter, 5000, repeat(200, 1000 / hertz)));
    close(reading.fps, hertz);
    close(reading.slowest, 1000 / hertz, 0.01);
    assert.equal(reading.missed, 0);
    assert.equal(reading.even, true);
  }
});

test('missed frames lower the rate and are counted against the real refresh rate', () => {
  const pattern = Array.from({ length: 60 }, (_, index) => (index % 4 === 3 ? 100 / 3 : 100 / 6));
  const at60 = createFrameMeter(() => 100 / 6);
  const reading = at60.read(move(at60, 5000, pattern));
  close(reading.fps, 48);
  assert.equal(reading.even, false);
  close(reading.slowest, 33.3, 0.1);
  assert.ok(reading.missed >= 11 && reading.missed <= 13);
  const at120 = createFrameMeter(() => 100 / 12);
  assert.ok(
    at120.read(move(at120, 5000, repeat(60, 100 / 6))).missed >= 58,
    '60 frames a second miss half of 120 refreshes',
  );
});

test('rest is idle, and does not count against the next movement', () => {
  const meter = createFrameMeter(() => 100 / 6);
  assert.equal(meter.read(1000).fps, null);
  const stopped = move(meter, 5000, repeat(60, 100 / 6));
  assert.equal(meter.read(stopped + 400).fps, null);
  const reading = meter.read(move(meter, stopped + 700, repeat(10, 100 / 6)));
  close(reading.fps, 60);
  assert.equal(reading.missed, 0);
});

test('a single change is one frame on time, not one frame per second', () => {
  const meter = createFrameMeter(() => 100 / 6);
  meter.wanted(5000);
  meter.drawn(5009);
  close(meter.read(5010).fps, 60);
});

test('a frame that is overdue shows up before it has been drawn', () => {
  const meter = createFrameMeter(() => 100 / 6);
  const last = move(meter, 5000, repeat(30, 100 / 6));
  meter.wanted(last + 3);
  const reading = meter.read(last + 503);
  assert.ok(reading.fps! < 40);
  close(reading.slowest, 500);
  assert.ok(reading.missed >= 28);
});
