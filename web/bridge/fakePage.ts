/** For tests: a free port, and a stand-in for the page that pairs with a code and answers calls. */
import assert from 'node:assert/strict';
import { connect as connectTcp, createServer, type AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import type { PairingCode } from '../src/agent/wire/code.ts';
import { makeNonce, proofOf, sameProof } from '../src/agent/wire/proof.ts';
import {
  agentUrl,
  fromBridge,
  type BridgeMessage,
  type Farewell,
  type Outcome,
  type PageMessage,
} from '../src/agent/wire/protocol.ts';

export const LOCAL_ORIGIN = 'http://localhost:5173';

export async function freePort() {
  const server = createServer();
  const { promise, resolve } = Promise.withResolvers<void>();
  server.listen(0, '127.0.0.1', resolve);
  await promise;
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

/** The status the bridge answers an upgrade with, or the open socket. */
export function knock(port: number, headers: { origin?: string; Host?: string } = { origin: LOCAL_ORIGIN }) {
  const socket = new WebSocket(agentUrl(port), { headers });
  const { promise, resolve, reject } = Promise.withResolvers<WebSocket | number>();
  socket.on('open', () => resolve(socket));
  socket.on('unexpected-response', (_, response) => {
    resolve(response.statusCode!);
    socket.terminate();
  });
  socket.on('error', reject);
  return promise;
}

/** Whether something accepts connections on the port right now. */
export function reachable(port: number) {
  const { promise, resolve } = Promise.withResolvers<boolean>();
  const socket = connectTcp(port, '127.0.0.1', () => {
    socket.destroy();
    resolve(true);
  });
  socket.on('error', () => resolve(false));
  return promise;
}

/** Waits on a state the test can see, one event-loop turn at a time; it never waits for a duration. */
export async function until(holds: () => boolean | Promise<boolean>) {
  for (let turn = 0; turn < 10_000; turn++) {
    if (await holds()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  throw new Error('The awaited state never came');
}

/** Tries until the port is open, as the page does. */
async function reach(port: number) {
  let socket: WebSocket | undefined;
  await until(async () => {
    const got = await knock(port).catch(() => undefined);
    if (got instanceof WebSocket) socket = got;
    return socket !== undefined;
  });
  return socket!;
}

type Call = Extract<BridgeMessage, { t: 'call' }>;

export async function fakePage(port: number, code: PairingCode, answer?: (call: Call) => Outcome | undefined) {
  const socket = await reach(port);
  const paired = Promise.withResolvers<string | undefined>();
  const closed = Promise.withResolvers<Farewell | undefined>();
  const calls: Call[] = [];
  const pageNonce = makeNonce();
  let bridgeNonce = '';
  let farewell: Farewell | undefined;
  const send = (message: PageMessage) => socket.send(JSON.stringify(message));

  socket.on('message', async data => {
    const message = fromBridge(String(data));
    assert.ok(message, `not a frame of the bridge: ${String(data)}`);
    if (message.t === 'challenge') {
      bridgeNonce = message.bridgeNonce;
      send({ t: 'proof', proof: await proofOf(code, 'page', pageNonce, bridgeNonce) });
    } else if (message.t === 'paired') {
      assert.ok(sameProof(message.proof, await proofOf(code, 'bridge', pageNonce, bridgeNonce)));
      paired.resolve(message.client);
    } else if (message.t === 'call') {
      calls.push(message);
      const outcome = answer?.(message);
      if (outcome) send({ t: 'answer', id: message.id, outcome });
    } else farewell = message.why;
  });
  socket.on('close', () => closed.resolve(farewell));
  send({ t: 'hello', v: 1, pageNonce });

  return { socket, send, calls, paired: paired.promise, closed: closed.promise };
}
