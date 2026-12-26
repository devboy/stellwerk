import assert from 'node:assert/strict';
import test from 'node:test';
import { BackendError } from './errors.ts';
import { httpBackend } from './http.ts';

test('a change to a version goes to its own address with its revision and proof of intent', async () => {
  const asked: { url: string; init: RequestInit }[] = [];
  const backend = httpBackend(async (input, init = {}) => {
    asked.push({ url: String(input), init });
    return new Response(JSON.stringify({ project: {}, warnings: [] }), { headers: { ETag: '"next"' } });
  });
  const saved = await backend.saveRack({ rack: 'idea', revision: '"first"', madeIn: 'idea', project: {} as never });
  assert.equal(saved.revision, '"next"');
  const [{ url, init }] = asked as [(typeof asked)[number]],
    headers = new Headers(init.headers);
  assert.equal(url, '/api/planning/versions/idea/project');
  assert.equal(init.method, 'PUT');
  assert.equal(headers.get('If-Match'), '"first"');
  assert.equal(headers.get('X-Stellwerk-Version'), 'idea');
  assert.equal(headers.get('X-Stellwerk-Write'), '1');
});

test('a refusal keeps its kind, and a guard answering in plain text its words', async () => {
  const answering = (body: string, status: number) =>
    httpBackend(async () => new Response(body, { status })).loadRack({});
  await assert.rejects(
    answering(JSON.stringify({ kind: 'conflict', error: 'It has changed.' }), 412),
    (error: BackendError) => error.kind === 'conflict' && error.message === 'It has changed.',
  );
  await assert.rejects(
    answering('same-origin loopback request required', 403),
    /same-origin loopback request required/,
  );
});
