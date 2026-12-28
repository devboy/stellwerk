import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { WebSocket } from 'ws';
import type { PairingCode } from '../src/agent/wire/code.ts';
import type { Outcome } from '../src/agent/wire/protocol.ts';
import { fakeClock } from './fakeClock.ts';
import { fakePage, freePort, knock, LOCAL_ORIGIN, reachable, until } from './fakePage.ts';
import { loopbackListener } from './listener.ts';
import { createSession, TIMES, type Times } from './session.ts';
import * as words from './words.ts';

const CODE = 'K7M29QXD' as PairingCode;
const OTHER = 'ABCDEFGH' as PairingCode;
const done = (said: string): Outcome => ({ done: true, said });
const fromPage = (said: string) => ({ from: 'page', outcome: done(said) });
const fromBridge = (refused: string) => ({ from: 'bridge', refused });

async function bridge(t: TestContext, times: Partial<Times> = {}) {
  const port = await freePort();
  const clock = fakeClock();
  const session = createSession(clock, loopbackListener(clock, [port], [LOCAL_ORIGIN]), { ...TIMES, ...times });
  t.after(() => session.close());
  return { port, session, clock };
}

async function paired(t: TestContext, times: Partial<Times> = {}, answer?: Parameters<typeof fakePage>[2]) {
  const { port, session, clock } = await bridge(t, times);
  const connected = session.connect(CODE, 'Claude Code');
  const page = await fakePage(port, CODE, answer);
  assert.deepEqual(await connected, { failed: false, text: words.CONNECTED });
  return { port, session, clock, page };
}

const closed = (port: number) => assert.rejects(knock(port), /ECONNREFUSED/);

test('nothing listens until a code is given', async t => {
  const { port, session } = await bridge(t);
  assert.equal(session.state, 'idle');
  await closed(port);
  assert.deepEqual(await session.connect('nonsense'), { failed: true, text: words.NOT_A_CODE });
  await closed(port);
});

test('a page with the code pairs, is told who asks, and is the only one', async t => {
  const { port, session, page } = await paired(t);
  assert.equal(await page.paired, 'Claude Code');
  assert.equal(session.state, 'paired');
  assert.equal(await knock(port), 403);
  assert.equal((await session.connect(OTHER)).text, words.ALREADY_CONNECTED);
});

test('a page that shows another code is told so, and the port stays open for the right one', async t => {
  const { port, session } = await bridge(t);
  const connected = session.connect(CODE);
  for (let times = 0; times < 5; times++) {
    const other = await fakePage(port, OTHER);
    assert.equal(await other.closed, 'other-code');
    assert.equal(session.state, 'listening');
  }
  await fakePage(port, CODE);
  assert.deepEqual(await connected, { failed: false, text: words.CONNECTED });
});

test('when the window ends without the page that shows the code, that is what connect says', async t => {
  for (const othersCame of [false, true]) {
    const { port, session, clock } = await bridge(t, { pairingMs: 50 });
    const connected = session.connect(CODE);
    if (othersCame) await (await fakePage(port, OTHER)).closed;
    clock.advance(50);
    assert.deepEqual(await connected, { failed: true, text: words.NO_SUCH_PAGE });
    assert.equal(session.state, 'idle');
    await until(async () => !(await reachable(port)));
  }
});

test('when only pages with other codes have answered for a while, connect says so early and stops listening', async t => {
  const { port, session, clock } = await bridge(t);
  const connected = session.connect(CODE);
  await (
    await fakePage(port, OTHER)
  ).closed;
  await (
    await fakePage(port, OTHER)
  ).closed;
  clock.advance(TIMES.unmatchedMs);
  assert.deepEqual(await connected, { failed: true, text: words.NO_SUCH_PAGE });
  assert.equal(session.state, 'idle');
  await until(async () => !(await reachable(port)));
  const again = session.connect(CODE);
  await fakePage(port, CODE);
  assert.equal((await again).text, words.CONNECTED);
});

test('while no page has answered, or one has not shown its code yet, the wait goes on', async t => {
  for (const unproven of [false, true]) {
    const { port, session, clock } = await bridge(t, { handshakeMs: TIMES.waitMs * 2 });
    const connected = session.connect(CODE);
    await until(() => reachable(port));
    let silent: WebSocket | undefined;
    if (unproven) {
      await (
        await fakePage(port, OTHER)
      ).closed;
      silent = (await knock(port)) as WebSocket;
    }
    clock.advance(TIMES.waitMs);
    assert.deepEqual(await connected, { failed: false, text: words.STILL_WAITING });
    assert.equal(session.state, 'listening');
    silent?.terminate();
  }
});

test('a long wait is handed back and taken up again with the same code', async t => {
  const { port, session, clock } = await bridge(t, { waitMs: 30 });
  const waiting = session.connect(CODE);
  clock.advance(30);
  assert.deepEqual(await waiting, { failed: false, text: words.STILL_WAITING });
  assert.equal(session.state, 'listening');
  const again = session.connect('k7m2-9qxd');
  await fakePage(port, CODE);
  assert.equal((await again).text, words.CONNECTED);
});

test('another code replaces the one waited for', async t => {
  const { port, session } = await bridge(t);
  const first = session.connect(OTHER);
  await until(() => reachable(port));
  const second = session.connect(CODE);
  assert.equal((await first).text, words.GIVEN_UP);
  await fakePage(port, CODE);
  assert.equal((await second).text, words.CONNECTED);
});

test('a connection that sends rubbish or stalls is dropped and the right page still pairs', async t => {
  const { port, session, clock } = await bridge(t, { handshakeMs: 50 });
  const connected = session.connect(CODE);
  await until(() => reachable(port));
  for (const frame of ['{"t":"proof","proof":""}', undefined]) {
    const stranger = await knock(port);
    assert.ok(stranger instanceof WebSocket);
    const gone = Promise.withResolvers<void>();
    stranger.on('close', () => gone.resolve());
    if (frame) stranger.send(frame);
    else clock.advance(50);
    await gone.promise;
  }
  await fakePage(port, CODE);
  assert.equal((await connected).text, words.CONNECTED);
});

test('a silent connection holds the only place for three seconds, not longer', { timeout: 10_000 }, async t => {
  const { port, session, clock } = await bridge(t);
  const connected = session.connect(CODE);
  await until(() => reachable(port));
  const silent = await knock(port);
  assert.ok(silent instanceof WebSocket);
  // A peer that does not even read the goodbye.
  silent.pause();
  assert.equal(await knock(port), 403);
  clock.advance(2_999);
  assert.equal(await knock(port), 403);
  clock.advance(1);
  await fakePage(port, CODE);
  assert.equal((await connected).text, words.CONNECTED);
  silent.terminate();
});

test('a long frame is refused before pairing and taken after it', async t => {
  const { port, session } = await bridge(t);
  const connected = session.connect(CODE);
  await until(() => reachable(port));
  const stranger = await knock(port);
  assert.ok(stranger instanceof WebSocket);
  const ended = Promise.withResolvers<number>();
  stranger.on('close', ended.resolve);
  stranger.send(' '.repeat(2_000));
  assert.equal(await ended.promise, 1009);

  const page = await fakePage(port, CODE);
  await connected;
  const read = session.call('read_desk', {});
  await until(() => page.calls.length === 1);
  const said = 'x'.repeat(100_000);
  page.send({ t: 'answer', id: page.calls[0]!.id, outcome: done(said) });
  assert.deepEqual(await read, fromPage(said));
});

test('a bridge takes the first free port, and says so when there is none', async t => {
  const ports = [await freePort(), await freePort()];
  const clock = fakeClock();
  const agent = () => {
    const session = createSession(clock, loopbackListener(clock, ports, [LOCAL_ORIGIN]));
    t.after(() => session.close());
    return session;
  };
  const [first, second, third] = [agent(), agent(), agent()];
  for (const [at, session] of [first, second].entries()) {
    const connected = session.connect(CODE);
    await fakePage(ports[at]!, CODE);
    assert.equal((await connected).text, words.CONNECTED);
  }
  assert.deepEqual(await third.connect(CODE), { failed: true, text: words.PORTS_TAKEN });
  assert.equal(third.state, 'idle');
  first.disconnect();
  const connected = third.connect(CODE);
  await fakePage(ports[0]!, CODE);
  assert.equal((await connected).text, words.CONNECTED);
});

test('calls go to the page one at a time, in order', async t => {
  const { session, page } = await paired(t);
  const first = session.call('add_device', { gear: 'a' });
  const second = session.call('add_device', { gear: 'b' });
  await until(() => page.calls.length === 1);
  assert.equal(page.calls.length, 1);
  page.send({ t: 'answer', id: page.calls[0]!.id, outcome: done('a') });
  assert.deepEqual(await first, fromPage('a'));
  await until(() => page.calls.length === 2);
  assert.deepEqual(
    page.calls.map(call => call.params),
    [{ gear: 'a' }, { gear: 'b' }],
  );
  page.send({ t: 'answer', id: page.calls[1]!.id, outcome: done('b') });
  assert.deepEqual(await second, fromPage('b'));
});

test('a call without an answer runs out, and its late answer is not taken for the next', async t => {
  const { session, page, clock } = await paired(t, { callMs: 40 });
  const first = session.call('read_desk', {});
  await until(() => page.calls.length === 1);
  clock.advance(40);
  assert.deepEqual(await first, fromBridge(words.NO_ANSWER));
  const next = session.call('read_desk', {});
  await until(() => page.calls.length === 2);
  page.send({ t: 'answer', id: page.calls[0]!.id, outcome: done('late') });
  page.send({ t: 'answer', id: page.calls[1]!.id, outcome: done('next') });
  assert.deepEqual(await next, fromPage('next'));
});

test('a cancelled call that still waits its turn is not sent', async t => {
  const { session, page } = await paired(t);
  const first = session.call('read_desk', {});
  const given = new AbortController();
  const second = session.call('add_device', { gear: 'a' }, given.signal);
  given.abort();
  await until(() => page.calls.length === 1);
  page.send({ t: 'answer', id: page.calls[0]!.id, outcome: done('') });
  await first;
  assert.deepEqual(await second, fromBridge(words.CANCELLED));
  assert.equal(page.calls.length, 1);
});

for (const [how, cut] of [
  [
    'the page says goodbye',
    (page: Awaited<ReturnType<typeof fakePage>>) => page.send({ t: 'bye', why: 'disconnected' }),
  ],
  ['the page is closed', (page: Awaited<ReturnType<typeof fakePage>>) => page.socket.terminate()],
  ['the page sends rubbish', (page: Awaited<ReturnType<typeof fakePage>>) => page.socket.send('rubbish')],
] as const) {
  test(`when ${how}, what waits is answered and the port closes`, async t => {
    const { port, session, page } = await paired(t);
    const sent = session.call('read_desk', {});
    const queued = session.call('read_desk', {});
    await until(() => page.calls.length === 1);
    cut(page);
    assert.deepEqual(await sent, fromBridge(words.CUT_WHILE_WAITING));
    assert.deepEqual(await queued, fromBridge(words.CUT_BEFORE_SENDING));
    assert.equal(session.state, 'idle');
    assert.deepEqual(await session.call('read_desk', {}), fromBridge(words.NOT_CONNECTED));
    await closed(port);
  });
}

test('disconnecting tells the page, and a new code pairs again', async t => {
  const { port, session, page } = await paired(t);
  assert.equal(session.disconnect().text, words.DISCONNECTED);
  assert.equal(await page.closed, 'disconnected');
  const again = session.connect(OTHER);
  await fakePage(port, OTHER);
  assert.equal((await again).text, words.CONNECTED);
});

test('a closed session does not listen again', async t => {
  const { port, session } = await bridge(t);
  session.close();
  assert.equal((await session.connect(CODE)).failed, true);
  assert.equal(session.state, 'closed');
  await closed(port);
});
