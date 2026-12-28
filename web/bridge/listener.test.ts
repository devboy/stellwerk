import assert from 'node:assert/strict';
import { get } from 'node:http';
import { connect } from 'node:net';
import { test, type TestContext } from 'node:test';
import { WebSocket } from 'ws';
import {
  agentOrigin,
  AGENT_PORTS,
  agentUrl,
  MAX_FRAME_BYTES,
  MAX_UNPAIRED_FRAME_BYTES,
} from '../src/agent/wire/protocol.ts';
import { PUBLIC_PAGE } from '../src/agent/wire/protocol.ts';
import { readArgs } from './args.ts';
import type { Channel } from './channel.ts';
import { fakeClock } from './fakeClock.ts';
import { freePort, knock, LOCAL_ORIGIN, until } from './fakePage.ts';
import { loopbackListener } from './listener.ts';
import { mayUpgrade } from './upgrade.ts';

const originsFor = (...argv: string[]) => {
  const args = readArgs(argv);
  assert.ok('origins' in args, JSON.stringify(args));
  return args.origins;
};

test('only the public page may connect unless --page names one other origin', () => {
  assert.deepEqual(originsFor(), [PUBLIC_PAGE]);
  for (const page of ['http://127.0.0.1:8000', 'http://localhost:5173', 'https://patch.example'])
    assert.deepEqual(originsFor('--page', page), [PUBLIC_PAGE, page]);
  assert.deepEqual(originsFor('--page=http://127.0.0.1:8000'), [PUBLIC_PAGE, 'http://127.0.0.1:8000']);
  for (const argv of [
    ['--page'],
    ['--page', ''],
    ['--page', '*'],
    ['--page', 'http://*'],
    ['--page', 'http://localhost:*'],
    ['--page', 'http://*.example'],
    ['--page', 'http://127.0.0.1:8000/'],
    ['--page', 'http://127.0.0.1:80'],
    ['--page', '127.0.0.1:8000'],
    ['--page', 'file:///tmp/index.html'],
    ['--page', 'null'],
    ['--page', 'http://a.example', '--page', 'http://b.example'],
    ['--origin', 'http://a.example'],
    ['stray'],
  ])
    assert.ok('error' in readArgs(argv), argv.join(' '));
});

test('an upgrade takes an allowed origin, the right host and the right path', () => {
  const host = '127.0.0.1:61873';
  const may = (origin?: string, over: { host?: string; url?: string } = {}, origins = originsFor()) =>
    mayUpgrade({ url: '/agent', host, origin, ...over }, 61873, origins);
  assert.equal(may(PUBLIC_PAGE), true);
  const local = originsFor('--page', LOCAL_ORIGIN);
  assert.equal(may(LOCAL_ORIGIN, {}, local), true);
  assert.equal(may(PUBLIC_PAGE, {}, local), true);
  assert.equal(may('http://localhost:5174', {}, local), false);
  assert.equal(may('http://127.0.0.1:5173', {}, local), false);
  for (const origin of [
    'http://localhost:5173',
    'http://127.0.0.1:8000',
    'http://localhost',
    undefined,
    '',
    'null',
    'https://evil.example',
    'http://devboy.github.io',
    'https://devboy.github.io.evil.example',
    'https://devboy.github.io/',
    'http://localhost.evil.example',
    'http://127.0.0.1.evil.example:80',
    'http://localhost:5173@example.com',
    'https://localhost:5173',
    'file://',
  ])
    assert.equal(may(origin), false, String(origin));
  for (const wrong of ['localhost:61873', 'evil.example:61873', '127.0.0.1', '127.0.0.1:80', '[::1]:61873', undefined])
    assert.equal(may(PUBLIC_PAGE, { host: wrong! }), false, String(wrong));
  for (const url of ['/', '/agent/', '/agent?code=1']) assert.equal(may(PUBLIC_PAGE, { url }), false, url);
  for (const port of AGENT_PORTS) assert.ok(agentUrl(port).startsWith(`${agentOrigin(port)}/`));
});

async function listening(t: TestContext) {
  const port = await freePort();
  const arrived: Channel[] = [];
  const listener = await loopbackListener(fakeClock(), [port], [LOCAL_ORIGIN])(channel => arrived.push(channel));
  t.after(() => listener.close());
  return { port, arrived, listener };
}

test('a refused upgrade gets 403 and nothing else', async t => {
  const { port, arrived } = await listening(t);
  for (const headers of [
    {},
    { origin: 'https://evil.example' },
    { origin: LOCAL_ORIGIN, Host: `rebound.example:${port}` },
    { origin: LOCAL_ORIGIN, Host: `localhost:${port}` },
  ])
    assert.equal(await knock(port, headers), 403, JSON.stringify(headers));
  assert.equal(arrived.length, 0);
});

test('no plain request is answered with anything', async t => {
  const { port } = await listening(t);
  for (const path of ['/', '/agent', '/json/version']) {
    const { promise, resolve } = Promise.withResolvers<[number | undefined, string]>();
    get({ host: '127.0.0.1', port, path, headers: { origin: LOCAL_ORIGIN } }, response => {
      let body = '';
      response.on('data', chunk => (body += chunk));
      response.on('end', () => resolve([response.statusCode, body]));
    });
    assert.deepEqual(await promise, [403, ''], path);
  }
});

test('one page at a time, and the next may come when it has gone', async t => {
  const { port, arrived } = await listening(t);
  const first = await knock(port);
  assert.ok(first instanceof WebSocket);
  assert.equal(await knock(port), 403);
  const gone = Promise.withResolvers<void>();
  arrived[0]!.listen({ frame: () => {}, closed: gone.resolve });
  first.close();
  await gone.promise;
  assert.ok((await knock(port)) instanceof WebSocket);
});

test('a frame over the limit or in binary ends the connection, and the limit grows only when allowed', async t => {
  const { port, arrived } = await listening(t);
  for (const [large, frame, code] of [
    [false, 'x'.repeat(MAX_UNPAIRED_FRAME_BYTES + 1), 1009],
    [true, 'x'.repeat(MAX_FRAME_BYTES + 1), 1009],
    [false, Buffer.from('{}'), 1003],
  ] as const) {
    const page = await knock(port);
    assert.ok(page instanceof WebSocket);
    const ended = Promise.withResolvers<number>();
    page.on('close', ended.resolve);
    page.on('error', () => {});
    const channel = arrived.at(-1)!;
    if (large) {
      channel.allowLargeFrames();
      const received = Promise.withResolvers<number>();
      channel.listen({ frame: text => received.resolve(text.length), closed: () => {} });
      page.send('x'.repeat(MAX_FRAME_BYTES));
      assert.equal(await received.promise, MAX_FRAME_BYTES);
    }
    page.send(frame);
    assert.equal(await ended.promise, code);
  }
});

test('a page that is turned away for its frame does not keep the place, even if it never reads why', async t => {
  for (const frame of ['x'.repeat(MAX_UNPAIRED_FRAME_BYTES + 1), Buffer.from('{}')]) {
    const { port } = await listening(t);
    const deaf = await knock(port);
    assert.ok(deaf instanceof WebSocket);
    deaf.on('error', () => {});
    deaf.pause();
    deaf.send(frame);
    let next: WebSocket | undefined;
    await until(async () => {
      const got = await knock(port);
      if (got instanceof WebSocket) next = got;
      return next !== undefined;
    });
    next!.terminate();
    deaf.terminate();
  }
});

test('the port is bound on 127.0.0.1 only and is free once closed', async t => {
  const { port, listener } = await listening(t);
  const reached = (host: string) => {
    const { promise, resolve } = Promise.withResolvers<boolean>();
    const socket = connect(port, host, () => resolve(true));
    socket.on('error', () => resolve(false));
    return promise.finally(() => socket.destroy());
  };
  assert.equal(await reached('127.0.0.1'), true);
  assert.equal(await reached('::1'), false);
  listener.close();
  assert.equal(await reached('127.0.0.1'), false);
});
