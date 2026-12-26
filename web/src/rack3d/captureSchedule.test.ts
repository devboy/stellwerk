import assert from 'node:assert/strict';
import test from 'node:test';
import { createCaptureSchedule } from './captureSchedule.ts';

test('a desk that grows step by step is captured once for each size, and never before it is compiled', async () => {
  const pending: (() => void)[] = [];
  const schedule = createCaptureSchedule(
    () => new Promise<void>(resolve => pending.push(resolve)),
    () => {},
  );
  const captured: string[] = [];
  const picture = (room: string) => schedule.due(room) && captured.push(room);
  const compiled = async () => {
    pending.splice(0).forEach(resolve => resolve());
    await Promise.resolve();
  };
  picture('2000');
  for (const room of ['2000', '2100', '2100', '2200']) {
    picture(room);
    picture(room);
  }
  // Neither size was compiled when it was asked for, and 2100 was left behind before it was.
  assert.deepEqual(captured, ['2000']);
  await compiled();
  picture('2200');
  picture('2200');
  assert.deepEqual(captured, ['2000', '2200']);
  schedule.invalidate();
  picture('2200');
  assert.deepEqual(captured, ['2000', '2200']);
  await compiled();
  picture('2200');
  assert.deepEqual(captured, ['2000', '2200', '2200']);
});
