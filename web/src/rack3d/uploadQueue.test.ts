import assert from 'node:assert/strict';
import test from 'node:test';
import { createUploadQueue } from './uploadQueue.ts';

test('uploads are spread over frames, in order, and reported once they are done', () => {
  let now = 0;
  const log: string[] = [];
  const queue = createUploadQueue({ wake() {}, clock: () => now });
  function* steps(name: string, count: number) {
    for (let step = 1; step <= count; step += 1) {
      now += 4;
      log.push(`${name}${step}`);
      if (step < count) yield;
    }
  }
  queue.add(steps('a', 3), () => log.push('a done'));
  queue.add(steps('b', 1), () => log.push('b done'));
  assert.equal(queue.flush(6), true);
  assert.deepEqual(log, ['a1', 'a2']);
  assert.equal(queue.flush(0), true, 'a frame without spare time still makes progress');
  assert.deepEqual(log.slice(2), ['a3', 'a done']);
  assert.equal(queue.flush(100), false);
  assert.deepEqual(log.slice(4), ['b1', 'b done']);
});

test('what is urgent goes ahead, also when it became so later, and can go alone', () => {
  let urgent = false;
  const order: string[] = [],
    queue = createUploadQueue({ wake() {}, clock: () => 0 });
  const steps = function* (name: string) {
    order.push(`${name}1`);
    yield;
    order.push(`${name}2`);
  };
  queue.add(steps('a'));
  queue.add(steps('b'), undefined, () => urgent);
  assert.equal(queue.flush(0, true), true);
  assert.deepEqual(order, []);
  queue.flush(0);
  urgent = true;
  queue.flush(1, true);
  assert.deepEqual(order, ['a1', 'b1', 'b2']);
  assert.equal(queue.flush(1), false);
  assert.deepEqual(order, ['a1', 'b1', 'b2', 'a2']);
});
