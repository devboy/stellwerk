import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { makeCode, readCode, shownCode, type PairingCode } from './code.ts';
import { makeNonce, proofOf, sameProof } from './proof.ts';
import { fromBridge, fromPage, MAX_BRIDGE_FRAME_LENGTH, MAX_FRAME_BYTES } from './protocol.ts';

const nonce = 'a'.repeat(32);
const proof = 'b'.repeat(64);

test('each side reads the frames of the other', () => {
  for (const message of [
    { t: 'hello', v: 1, pageNonce: nonce },
    { t: 'proof', proof },
    { t: 'answer', id: 1, outcome: { done: true, said: 'Patched A to B', value: { cables: [] } } },
    { t: 'answer', id: 2, outcome: { done: false, refused: 'The rack is locked', why: 'rack-locked' } },
    { t: 'bye', why: 'disconnected' },
  ])
    assert.deepEqual(fromPage(JSON.stringify(message)), message);
  for (const message of [
    { t: 'challenge', bridgeNonce: nonce },
    { t: 'paired', proof },
    { t: 'paired', proof, client: 'Claude Code' },
    { t: 'call', id: 1, name: 'read_desk', params: {} },
    { t: 'bye', why: 'other-code' },
  ])
    assert.deepEqual(fromBridge(JSON.stringify(message)), message);
});

test('a frame that is not exactly one of the messages is none', () => {
  for (const frame of [
    '',
    'not json',
    'null',
    '[]',
    '{}',
    '{"t":"nothing"}',
    '{"t":"__proto__"}',
    '{"t":"toString"}',
    `{"t":"hello","v":2,"pageNonce":"${nonce}"}`,
    `{"t":"hello","v":1,"pageNonce":"short"}`,
    `{"t":"hello","v":1,"pageNonce":"${nonce}","extra":1}`,
    `{"t":"proof","proof":"${proof}","__proto__":{}}`,
    '{"t":"proof","proof":1}',
    '{"t":"answer","id":0,"outcome":{"done":true,"said":""}}',
    '{"t":"answer","id":1,"outcome":{"done":true}}',
    '{"t":"answer","id":1,"outcome":{"done":false,"said":""}}',
    '{"t":"answer","id":1,"outcome":{"done":"yes","refused":""}}',
    '{"t":"bye","why":"because"}',
    `{"t":"challenge","bridgeNonce":"${nonce}"}`,
  ])
    assert.equal(fromPage(frame), null, frame);
  assert.equal(fromBridge('{"t":"call","id":1,"name":"read_desk","params":[]}'), null);
  assert.equal(fromBridge('{"t":"call","id":1.5,"name":"read_desk","params":{}}'), null);
  assert.equal(fromBridge(`{"t":"paired","proof":"${proof}","client":"${'x'.repeat(101)}"}`), null);
  const long = JSON.stringify({ t: 'answer', id: 1, outcome: { done: true, said: 'x'.repeat(MAX_FRAME_BYTES) } });
  assert.equal(fromPage(long), null);
});

test('a call from the bridge is taken only up to its bound, an answer of the page far beyond', () => {
  const call = (length: number) =>
    JSON.stringify({ t: 'call', id: 1, name: 'find_gear', params: { text: 'x'.repeat(length) } });
  assert.ok(fromBridge(call(MAX_BRIDGE_FRAME_LENGTH - 100)));
  assert.equal(fromBridge(call(MAX_BRIDGE_FRAME_LENGTH)), null);
  const answer = { t: 'answer', id: 1, outcome: { done: true, said: 'x'.repeat(MAX_BRIDGE_FRAME_LENGTH) } };
  assert.ok(fromPage(JSON.stringify(answer)));
});

test('a code is read however it is typed', () => {
  for (const written of ['K7M2-9QXD', 'k7m29qxd', ' k7m2 9qxd\n', 'K7M2 – 9QXD'])
    assert.equal(readCode(written), 'K7M29QXD', written);
  for (const written of ['', 'K7M2', 'K7M2-9QX', 'K7M2-9QXDD', 'K7M2-9QX0', 'K7M2_9QXD', 'K7M2-9QXD-4HTW'])
    assert.equal(readCode(written), null, written);
});

test('a made code is read back from how it is shown, and has no look-alikes', () => {
  const codes = Array.from({ length: 300 }, makeCode);
  for (const code of codes) {
    assert.match(shownCode(code), /^([2-9A-HJKMNP-TV-Z]{4}-)[2-9A-HJKMNP-TV-Z]{4}$/);
    assert.equal(readCode(shownCode(code)), code);
  }
  assert.equal(new Set(codes).size, codes.length);
});

test('a proof holds only for the same code, side and nonces', async () => {
  const code = 'K7M29QXD' as PairingCode;
  const [pageNonce, bridgeNonce] = [makeNonce(), makeNonce()];
  const page = await proofOf(code, 'page', pageNonce, bridgeNonce);
  assert.equal(page, createHmac('sha256', code).update(`page|${pageNonce}|${bridgeNonce}`).digest('hex'));
  assert.ok(sameProof(page, await proofOf(code, 'page', pageNonce, bridgeNonce)));
  for (const other of [
    await proofOf('K7M29QXE' as PairingCode, 'page', pageNonce, bridgeNonce),
    await proofOf(code, 'bridge', pageNonce, bridgeNonce),
    await proofOf(code, 'page', bridgeNonce, pageNonce),
    page.slice(0, -1),
    '',
  ])
    assert.equal(sameProof(other, page), false);
});
