import assert from 'node:assert/strict';
import test from 'node:test';
import { untilAnswered } from './retrying.ts';

const settled = () => new Promise(resolve => setImmediate(resolve));

test('a failed request is made again, ever more patiently, and at once when the network is back', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const network = new EventTarget();
  Object.assign(globalThis, {
    addEventListener: network.addEventListener.bind(network),
    removeEventListener: network.removeEventListener.bind(network),
  });
  let asked = 0,
    troubles = 0,
    answer: string | undefined;
  void untilAnswered(
    async () => {
      if (++asked < 4) throw new Error('503');
      return 'there';
    },
    { onTrouble: () => troubles++ },
  ).then(value => (answer = value));

  await settled();
  t.mock.timers.tick(1_000);
  await settled();
  assert.equal(asked, 2);
  t.mock.timers.tick(2_999);
  assert.equal(asked, 2);
  t.mock.timers.tick(1);
  await settled();
  assert.equal(asked, 3);
  network.dispatchEvent(new Event('online'));
  await settled();
  assert.deepEqual([asked, troubles, answer], [4, 1, 'there']);
});

test('nothing is asked for again once nobody wants the answer', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const unwanted = new AbortController();
  let asked = 0;
  void untilAnswered(
    async () => {
      asked++;
      throw new Error('404');
    },
    { signal: unwanted.signal },
  );
  await settled();
  unwanted.abort();
  t.mock.timers.tick(60_000);
  assert.equal(asked, 1);
});
