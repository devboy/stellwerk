import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createBreather, runInPieces, type Breather } from './backgroundWork.ts';

/** Resolves to false if the work is still not done after a time in which it easily should be. */
const finishes = (work: Promise<unknown>) => {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const late = setTimeout(resolve, 500, false);
  work.then(() => {
    clearTimeout(late);
    resolve(true);
  });
  return promise;
};

/** A page whose idle callbacks run after `idleMs`. Open channels and timers are ended again, or they would keep the test alive. */
function page(context: TestContext, idleMs: number) {
  const channels: MessageChannel[] = [],
    idle: NodeJS.Timeout[] = [],
    Original = globalThis.MessageChannel;
  globalThis.MessageChannel = class extends Original {
    constructor() {
      super();
      channels.push(this);
    }
  };
  const requestIdleCallback = (run: () => void) => idle.push(setTimeout(run, idleMs));
  Object.assign(globalThis, { window: { requestIdleCallback }, requestIdleCallback });
  context.after(() => {
    globalThis.MessageChannel = Original;
    channels.forEach(channel => channel.port1.close());
    idle.forEach(clearTimeout);
    for (const name of ['window', 'requestIdleCallback']) Reflect.deleteProperty(globalThis, name);
  });
}

function* slowJob(name: string, log: string[]) {
  for (let step = 0; step < 4; step += 1) {
    const until = performance.now() + 7;
    while (performance.now() < until);
    log.push(name);
    yield;
  }
}
const runAll = (breather: Breather, log: string[]) =>
  Promise.all(['a', 'b', 'c'].map(name => runInPieces(slowJob(name, log), breather, () => false)));

test('jobs that pause at the same time all go on when the result is urgent', async context => {
  page(context, 5);
  const breather = createBreather(() => true),
    log: string[] = [];
  assert.ok(
    await finishes(Promise.all([breather.pause(), breather.pause()])),
    'one of two overlapping pauses never ended',
  );
  assert.ok(await finishes(runAll(breather, log)), 'a job stopped halfway');
  assert.equal(log.length, 12);
});

test('jobs go on whichever way the urgency changes while they pause', async context => {
  page(context, 20);
  for (const first of [false, true]) {
    let urgent = first;
    const breather = createBreather(() => urgent);
    const before = [breather.pause(), breather.pause()];
    urgent = !first;
    const after = [breather.pause(), breather.pause()];
    assert.ok(await finishes(Promise.all([...before, ...after])), `a pause never ended after urgency became ${!first}`);
  }
  let calls = 0;
  const log: string[] = [];
  assert.ok(
    await finishes(
      runAll(
        createBreather(() => calls++ % 3 === 0),
        log,
      ),
    ),
    'a job stopped halfway',
  );
  assert.equal(log.length, 12);
});

test('a job goes on only once what it yielded has come', async () => {
  const built = Promise.withResolvers<void>(),
    atOnce: Breather = { pause: () => Promise.resolve(), stop() {} },
    log: string[] = [];
  const job = runInPieces(
    (function* () {
      yield built.promise;
      log.push('next shader');
    })(),
    atOnce,
    () => false,
  );
  // Every step that could run without it has run by now.
  await new Promise(setImmediate);
  assert.deepEqual(log, []);
  built.resolve();
  await job;
  assert.deepEqual(log, ['next shader']);
});

test('stopping ends every pause, waiting or yet to come', async context => {
  page(context, 60_000);
  for (const urgent of [false, true]) {
    const breather = createBreather(() => urgent);
    const paused = [breather.pause(), breather.pause()];
    breather.stop();
    assert.ok(await finishes(Promise.all([...paused, breather.pause()])));
  }
});
