import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edit } from '../../model/edits/list.ts';
import { readCode, type PairingCode } from '../wire/code.ts';
import { proofOf, sameProof } from '../wire/proof.ts';
import {
  AGENT_PORTS,
  fromPage,
  MAX_FRAME_BYTES,
  PAIRED_REPLY_MS,
  PAIRING_WAIT_MS,
  type BridgeMessage,
  type Outcome,
  type PageMessage,
} from '../wire/protocol.ts';
import {
  ASKING_AFTER_MS,
  createLink,
  MAX_WAITING_CALLS,
  QUIET_AFTER_MS,
  RETRY_MS,
  TURNED_AWAY_MS,
  type Permission,
  type Ports,
  type SocketEvents,
} from './machine.ts';

const CODES = ['2', '3', '4', '5'].map(symbol => readCode(symbol.repeat(8))!);
const PAGE_NONCE = 'a'.repeat(32);
const BRIDGE_NONCE = 'b'.repeat(32);

/** Lets everything that waits for no timer happen, the proofs included. */
async function settle() {
  for (let turn = 0; turn < 20; turn++) await new Promise(done => setTimeout(done, 0));
}

function fakeClock() {
  let now = 1_000;
  const timers = new Set<{ at: number; run(): void }>();
  return {
    clock: {
      now: () => now,
      after(ms: number, run: () => void) {
        const timer = { at: now + ms, run };
        timers.add(timer);
        return () => void timers.delete(timer);
      },
    },
    async pass(ms: number) {
      const until = now + ms;
      for (;;) {
        const [next] = [...timers].filter(timer => timer.at <= until).sort((a, b) => a.at - b.at);
        if (!next) break;
        timers.delete(next);
        now = next.at;
        next.run();
        await settle();
      }
      now = until;
    },
    pending: () => timers.size,
  };
}

type FakeSocket = SocketEvents & { port: number; sent: PageMessage[]; closedByPage: boolean };

function rig(over: Partial<Ports> = {}) {
  const sockets: FakeSocket[] = [];
  const calls: Edit[] = [];
  const time = fakeClock();
  let codes = 0;
  let permission: Permission = 'prompt';
  let answer: (edit: Edit) => Promise<Outcome> = async () => ({ done: true, said: 'Done it' });
  const link = createLink({
    dial(port, events) {
      const socket: FakeSocket = { ...events, port, sent: [], closedByPage: false };
      sockets.push(socket);
      return {
        send(frame) {
          const message = fromPage(frame);
          assert.ok(message, `not a frame of the page: ${frame}`);
          socket.sent.push(message);
        },
        close: () => void (socket.closedByPage = true),
      };
    },
    agentPorts: AGENT_PORTS,
    clock: time.clock,
    random: { code: () => CODES[codes++]!, nonce: () => PAGE_NONCE },
    permission: async () => permission,
    unreachable: null,
    edits: {
      carryOut(edit) {
        calls.push(edit);
        return answer(edit);
      },
    },
    ...over,
  });
  const socket = () => sockets.at(-1)!;
  const from = async (message: BridgeMessage) => {
    socket().frame(JSON.stringify(message));
    await settle();
  };
  const code = () => {
    const state = link.state();
    assert.ok('code' in state, state.state);
    return state.code as PairingCode;
  };
  /** Opens the socket and goes as far as the page's proof. */
  async function greeted() {
    socket().opened();
    await settle();
    await from({ t: 'challenge', bridgeNonce: BRIDGE_NONCE });
  }
  /** Nobody listens on any port of this round. */
  async function nobody() {
    for (let port = 0; port < AGENT_PORTS.length; port++) {
      socket().closed();
      await settle();
    }
  }
  const bridgeProof = () => proofOf(code(), 'bridge', PAGE_NONCE, BRIDGE_NONCE);
  async function paired() {
    link.switchOn();
    await greeted();
    await from({ t: 'paired', proof: await bridgeProof(), client: 'Claude Code' });
  }
  return {
    link,
    sockets,
    socket,
    calls,
    time,
    from,
    code,
    greeted,
    nobody,
    bridgeProof,
    paired,
    allow: (next: Permission) => (permission = next),
    answerWith: (next: typeof answer) => (answer = next),
  };
}

const call = (id: number, name = 'read_desk', params: Record<string, unknown> = {}): BridgeMessage => ({
  t: 'call',
  id,
  name,
  params,
});

test('nothing is attempted while the switch is off', async () => {
  const { link, sockets, time } = rig();
  await time.pass(PAIRING_WAIT_MS);
  assert.deepEqual(link.state(), { state: 'off' });
  assert.equal(sockets.length, 0);
});

test('switched on, it tries the ports in turn about once a second with one code, and gives up with a note', async () => {
  const { link, sockets, socket, time, code, allow, nobody } = rig();
  allow('granted');
  link.switchOn();
  link.switchOn();
  const first = code();
  assert.equal(sockets.length, 1);
  for (let round = 1; round <= 3; round++) {
    await nobody();
    assert.equal(sockets.length, round * AGENT_PORTS.length);
    await time.pass(RETRY_MS);
    assert.equal(code(), first);
  }
  assert.deepEqual(
    sockets.slice(0, 2 * AGENT_PORTS.length).map(({ port }) => port),
    [...AGENT_PORTS, ...AGENT_PORTS],
  );
  await time.pass(PAIRING_WAIT_MS);
  assert.deepEqual(link.state(), { state: 'off', note: 'unanswered' });
  assert.ok(socket().closedByPage);
  const tried = sockets.length;
  await time.pass(PAIRING_WAIT_MS);
  assert.equal(sockets.length, tried);
  assert.equal(time.pending(), 0);
});

test('a waiting page says that no bridge answers, until one does', async () => {
  const { link, socket, code, time, nobody } = rig();
  link.switchOn();
  const first = code();
  const quiet = () => {
    const state = link.state();
    return state.state === 'waiting' && !!state.quiet;
  };
  /** Each try is refused: nobody listens. */
  async function refused(ms: number) {
    for (let passed = 0; passed < ms; passed += RETRY_MS) {
      await nobody();
      await time.pass(RETRY_MS);
    }
  }
  await refused(QUIET_AFTER_MS - RETRY_MS);
  assert.equal(quiet(), false);
  await refused(2 * RETRY_MS);
  assert.equal(quiet(), true);
  assert.equal(code(), first);
  socket().opened();
  await settle();
  assert.equal(quiet(), false);
});

test('the page proves first, and is connected once the bridge has proved the code back', async () => {
  const { link, socket, code, greeted, from, bridgeProof, time } = rig();
  link.switchOn();
  await greeted();
  const [hello, proof] = socket().sent;
  assert.deepEqual(hello, { t: 'hello', v: 1, pageNonce: PAGE_NONCE });
  assert.ok(proof?.t === 'proof' && sameProof(proof.proof, await proofOf(code(), 'page', PAGE_NONCE, BRIDGE_NONCE)));
  assert.equal(link.state().state, 'waiting');
  await from({ t: 'paired', proof: await bridgeProof(), client: 'Claude Code' });
  const connected = link.state();
  assert.deepEqual(connected, { state: 'connected', since: 1_000, client: 'Claude Code' });
  await time.pass(PAIRING_WAIT_MS * 2);
  assert.equal(link.state(), connected);
});

test('a wrong proof of the bridge spends the code, and no call of it is answered', async () => {
  const { link, sockets, socket, calls, code, greeted, time, bridgeProof } = rig();
  link.switchOn();
  const first = code();
  await greeted();
  const wrong = (await bridgeProof()).replace(/^./, digit => (digit === '0' ? '1' : '0'));
  const stranger = socket();
  stranger.frame(JSON.stringify({ t: 'paired', proof: wrong }));
  stranger.frame(JSON.stringify(call(1)));
  await settle();
  assert.notEqual(code(), first);
  assert.ok(stranger.closedByPage);
  assert.deepEqual(stranger.sent.at(-1), { t: 'bye', why: 'protocol' });
  assert.equal(calls.length, 0);
  await time.pass(RETRY_MS);
  assert.equal(sockets.length, 2);
});

test('a call or a proof that comes before the page has proved anything is refused', async () => {
  for (const early of [call(1), { t: 'paired', proof: '0'.repeat(64) } as const]) {
    const { link, socket, calls, code, from } = rig();
    link.switchOn();
    const first = code();
    socket().opened();
    await from(early);
    assert.notEqual(code(), first);
    assert.equal(calls.length, 0);
  }
});

test('a bridge that does not answer the handshake in time loses the code', async () => {
  for (const reached of ['opened', 'proved'] as const) {
    const { link, socket, code, greeted, time } = rig();
    link.switchOn();
    const first = code();
    if (reached === 'opened') socket().opened();
    else await greeted();
    await time.pass(PAIRED_REPLY_MS - 1);
    assert.equal(code(), first);
    await time.pass(1);
    assert.notEqual(code(), first);
    assert.ok(socket().closedByPage);
  }
});

test('a pairing that breaks, by a bad frame, the bridge complaining of one or closing, gets a new code', async () => {
  for (const end of [
    (socket: FakeSocket) => socket.frame(JSON.stringify({ t: 'bye', why: 'protocol' })),
    (socket: FakeSocket) => socket.frame('{"t":"nonsense"}'),
    (socket: FakeSocket) => socket.closed(),
  ]) {
    const { link, socket, code, greeted } = rig();
    link.switchOn();
    const first = code();
    await greeted();
    end(socket());
    await settle();
    assert.equal(link.state().state, 'waiting');
    assert.notEqual(code(), first);
  }
});

test('calls are checked, carried out one after the other and answered', async () => {
  const { socket, calls, from, paired, answerWith } = rig();
  const done: (() => void)[] = [];
  answerWith(edit => new Promise(resolve => done.push(() => resolve({ done: true, said: edit.name }))));
  await paired();
  await from(call(1));
  await from(call(2, 'find_gear', { text: 'mixer' }));
  await from(call(3, 'find_gear', {}));
  assert.equal(calls.length, 1);
  done[0]!();
  await settle();
  assert.equal(calls.length, 2);
  done[1]!();
  await settle();
  assert.equal(calls.length, 2);
  assert.deepEqual(socket().sent.slice(2), [
    { t: 'answer', id: 1, outcome: { done: true, said: 'read_desk' } },
    { t: 'answer', id: 2, outcome: { done: true, said: 'find_gear' } },
    { t: 'answer', id: 3, outcome: { done: false, refused: 'text is missing', why: 'rule' } },
  ]);
});

test('a call that comes right behind the bridge’s proof waits for it to be checked', async () => {
  const { link, socket, calls, greeted, bridgeProof } = rig();
  link.switchOn();
  await greeted();
  const proof = await bridgeProof();
  socket().frame(JSON.stringify({ t: 'paired', proof }));
  socket().frame(JSON.stringify(call(1)));
  assert.equal(calls.length, 0);
  await settle();
  assert.equal(calls.length, 1);
});

test('an answer too large for a frame is refused in its place', async () => {
  const { socket, from, paired, answerWith } = rig();
  answerWith(async () => ({ done: true, said: '', value: 'é'.repeat(MAX_FRAME_BYTES / 2) }));
  await paired();
  await from(call(1));
  const answer = socket().sent.at(-1);
  assert.ok(answer?.t === 'answer' && !answer.outcome.done);
});

test('cutting off says goodbye, closes and switches off; nothing queued is carried out any more', async () => {
  const { link, sockets, socket, calls, from, paired, time, answerWith } = rig();
  let finish!: () => void;
  answerWith(() => new Promise(resolve => (finish = () => resolve({ done: true, said: '' }))));
  await paired();
  await from(call(1));
  await from(call(2));
  link.cutOff();
  assert.deepEqual(link.state(), { state: 'off' });
  assert.deepEqual(socket().sent.at(-1), { t: 'bye', why: 'disconnected' });
  assert.ok(socket().closedByPage);
  finish();
  socket().closed();
  await time.pass(PAIRING_WAIT_MS);
  assert.equal(calls.length, 1);
  assert.equal(socket().sent.at(-1)!.t, 'bye');
  assert.equal(sockets.length, 1);
});

test('switching off while waiting stops the trying', async () => {
  const { link, sockets, time } = rig();
  link.switchOn();
  link.switchOff();
  await time.pass(PAIRING_WAIT_MS);
  assert.deepEqual(link.state(), { state: 'off' });
  assert.equal(sockets.length, 1);
  assert.equal(time.pending(), 0);
});

test('when the bridge leaves, the switch goes off with a note', async () => {
  for (const leave of [
    (socket: FakeSocket) => socket.frame(JSON.stringify({ t: 'bye', why: 'disconnected' })),
    (socket: FakeSocket) => socket.closed(),
    (socket: FakeSocket) => socket.frame('not a frame'),
  ]) {
    const { link, sockets, socket, time, paired } = rig();
    await paired();
    leave(socket());
    await settle();
    assert.deepEqual(link.state(), { state: 'off', note: 'left' });
    await time.pass(PAIRING_WAIT_MS);
    assert.equal(sockets.length, 1);
  }
});

test('an attempt that stays pending shows that the browser is asking, until it gets through', async () => {
  const { link, socket, time, code } = rig();
  link.switchOn();
  await time.pass(ASKING_AFTER_MS);
  assert.deepEqual(link.state(), { state: 'asking', code: code() });
  socket().opened();
  assert.deepEqual(link.state(), { state: 'waiting', code: code() });
});

test('a slow attempt is no question once the browser has allowed it', async () => {
  const { link, time, allow } = rig();
  allow('granted');
  link.switchOn();
  await time.pass(ASKING_AFTER_MS * 5);
  assert.equal(link.state().state, 'waiting');
});

test('an attempt the browser was told to deny ends as refused, and can be switched on again', async () => {
  const { link, sockets, socket, time, allow, code } = rig();
  link.switchOn();
  allow('denied');
  socket().closed();
  await settle();
  assert.deepEqual(link.state(), { state: 'unreachable', reason: 'refused' });
  await time.pass(PAIRING_WAIT_MS);
  assert.equal(sockets.length, 1);
  allow('prompt');
  link.switchOn();
  assert.equal(link.state().state, 'waiting');
  assert.equal(code(), CODES[1]);
});

test('a browser that cannot connect says so from the start and never tries', () => {
  for (const unreachable of ['safari', 'browser'] as const) {
    const { link, sockets } = rig({ unreachable });
    link.switchOn();
    assert.deepEqual(link.state(), { state: 'unreachable', reason: unreachable });
    assert.equal(sockets.length, 0);
  }
});

test('the views hear of every change', async () => {
  const { link, paired } = rig();
  const seen: string[] = [];
  const stop = link.subscribe(() => seen.push(link.state().state));
  await paired();
  link.cutOff();
  stop();
  link.switchOn();
  assert.deepEqual([...new Set(seen)], ['waiting', 'connected', 'off']);
});

test('a bridge that wants another page leaves the code, is not counted and is left alone for a while', async () => {
  for (const why of ['other-code', 'disconnected', 'expired'] as const) {
    const { link, sockets, socket, code, greeted, from, time } = rig();
    /** Nobody listens on the ports after the first; then comes the rest before the next round. */
    async function restOfRound() {
      for (;;) {
        const last = socket().port === AGENT_PORTS.at(-1);
        socket().closed();
        await settle();
        if (last) return time.pass(RETRY_MS);
      }
    }
    link.switchOn();
    const first = code();
    for (let turn = 1; turn <= 5; turn++) {
      assert.equal(socket().port, AGENT_PORTS[0]);
      await greeted();
      await from({ t: 'bye', why });
      assert.deepEqual(link.state(), { state: 'waiting', code: first });
      // The next port is tried at once.
      assert.equal(socket().port, AGENT_PORTS[1]);
      const before = sockets.length;
      for (let passed = 0; passed < TURNED_AWAY_MS; passed += RETRY_MS) await restOfRound();
      const tried = sockets.slice(before).map(({ port }) => port);
      assert.equal(tried.filter(port => port === AGENT_PORTS[0]).length, 1);
    }
  }
});

test('a page turned away on one port pairs on the next', async () => {
  const { link, socket, greeted, from, bridgeProof } = rig();
  link.switchOn();
  await greeted();
  await from({ t: 'bye', why: 'other-code' });
  assert.equal(socket().port, AGENT_PORTS[1]);
  await greeted();
  await from({ t: 'paired', proof: await bridgeProof() });
  assert.equal(link.state().state, 'connected');
});

test('three pairings that break switch the page off', async () => {
  const { link, sockets, from, greeted, time } = rig();
  link.switchOn();
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.equal(link.state().state, 'waiting');
    await greeted();
    await from({ t: 'bye', why: 'protocol' });
    await time.pass(RETRY_MS);
  }
  assert.deepEqual(link.state(), { state: 'off', note: 'failed' });
  assert.equal(sockets.length, 3);
  assert.equal(time.pending(), 0);
});

test('more waiting calls than the page takes cut the agent off, and none of them is carried out later', async () => {
  const { link, socket, calls, from, paired, answerWith } = rig();
  await paired();
  let release!: (outcome: Outcome) => void;
  answerWith(() => new Promise(resolve => (release = resolve)));
  for (let id = 1; id <= MAX_WAITING_CALLS; id++) await from(call(id));
  assert.equal(link.state().state, 'connected');
  await from(call(MAX_WAITING_CALLS + 1));
  assert.deepEqual(link.state(), { state: 'off', note: 'flooded' });
  assert.deepEqual(socket().sent.at(-1), { t: 'bye', why: 'protocol' });
  release({ done: true, said: 'late' });
  await settle();
  assert.equal(calls.length, 1);
});

test('answered calls do not count as waiting', async () => {
  const { link, from, paired } = rig();
  await paired();
  for (let id = 1; id <= 2 * MAX_WAITING_CALLS; id++) await from(call(id));
  assert.equal(link.state().state, 'connected');
});
