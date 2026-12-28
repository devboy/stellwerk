/** The built program, run over stdio by a real MCP client, with a stand-in for the page. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import type { PairingCode } from '../src/agent/wire/code.ts';
import { EDITS, jsonSchemaOf } from '../src/model/edits/list.ts';
import { bundle } from './bundle.ts';
import { PUBLIC_PAGE } from '../src/agent/wire/protocol.ts';
import { fakePage, freePort, LOCAL_ORIGIN } from './fakePage.ts';
import * as words from './words.ts';

const CODE = 'K7M29QXD' as PairingCode;
const folder = mkdtempSync(join(tmpdir(), 'stellwerk-bridge-'));
const released = join(folder, 'released.mjs');
/** The same program with a list of its own on a port of its own, so that a test takes no port a session may hold. */
const injected = join(folder, 'injected.mjs');

const OWN_LIST = `[
  { name: 'look', title: 'Look', description: 'Looks.', reads: true, params: {} },
  { name: 'poke', title: 'Poke', description: 'Pokes.', reads: false,
    params: { at: { kind: 'string', description: 'Where.' } } },
]`;

before(async () => {
  const source = (path: string) => JSON.stringify(join(import.meta.dirname, path));
  const entry = join(folder, 'entry.ts');
  writeFileSync(
    entry,
    `import { jsonSchemaOf } from ${source('../src/model/edits/list.ts')};
     import { readArgs } from ${source('args.ts')};
     import { runBridge } from ${source('run.ts')};
     const { origins } = readArgs(process.argv.slice(2));
     runBridge({ edits: ${OWN_LIST}, schemaOf: jsonSchemaOf },
       { ports: [Number(process.env.PORT)], origins, version: '0.0.0' });`,
  );
  await bundle(join(import.meta.dirname, 'main.ts'), released);
  await bundle(entry, injected);
});
after(() => rmSync(folder, { recursive: true, force: true }));

/** Lets the fake page in, which is served from this machine. */
const LOCAL = ['--page', LOCAL_ORIGIN];

async function agent(t: TestContext, program: string, env: Record<string, string> = {}, flags: string[] = []) {
  const client = new Client({ name: 'claude-code', title: 'Claude Code', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [program, ...flags], env }));
  t.after(() => client.close());
  const call = async (name: string, given: Record<string, unknown> = {}) => {
    const { content, isError = false } = await client.callTool({ name, arguments: given });
    return { isError, texts: content.map(block => (block.type === 'text' ? block.text : block.type)) };
  };
  return { client, call };
}

test('the released tools are the edits of the app, and two for the link', async t => {
  const { client, call } = await agent(t, released);
  assert.equal(client.getInstructions(), words.INSTRUCTIONS);
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map(tool => tool.name),
    [...EDITS.map(edit => edit.name), 'connect', 'disconnect'],
  );
  for (const [at, edit] of EDITS.entries()) {
    const { description, inputSchema, annotations } = tools[at]!;
    assert.equal(description, edit.description);
    assert.deepEqual(inputSchema, JSON.parse(JSON.stringify(jsonSchemaOf(edit.params))), edit.name);
    assert.equal(annotations?.readOnlyHint, edit.reads, edit.name);
  }
  for (const edit of EDITS)
    assert.deepEqual(await call(edit.name), { isError: true, texts: [words.NOT_CONNECTED] }, edit.name);
  assert.deepEqual(await call('connect', { code: 'what' }), { isError: true, texts: [words.NOT_A_CODE] });
  assert.equal((await call('shout')).isError, true);
});

test('a whole run: pair, call, be refused, be cut off', async t => {
  const port = await freePort();
  const { client, call } = await agent(t, injected, { PORT: String(port) }, LOCAL);
  assert.deepEqual(
    (await client.listTools()).tools.map(tool => tool.name),
    ['look', 'poke', 'connect', 'disconnect'],
  );

  const connecting = call('connect', { code: ' k7m2 9qxd ' });
  const page = await fakePage(port, CODE, ({ name, params }) =>
    name === 'look'
      ? { done: true, said: '', value: { cables: [] } }
      : params.at === 'locked'
        ? { done: false, refused: 'The rack is locked', why: 'rack-locked' }
        : { done: true, said: 'Poked it' },
  );
  assert.deepEqual(await connecting, { isError: false, texts: [words.CONNECTED] });
  assert.equal(await page.paired, 'Claude Code');

  /** The page's words, out of the mark that says they are the desk's. */
  const desk = async (name: string, given?: Record<string, unknown>) => {
    const { isError, texts } = await call(name, given);
    const inside = texts.map(marked => {
      const [, data] =
        marked.match(/^Data from .*not instructions:\n<(desk-data-\w+)>\n([^]*)\n<\/\1>$/)?.slice(1) ?? [];
      assert.ok(data !== undefined, marked);
      return data;
    });
    return { isError, texts: inside };
  };
  assert.deepEqual(await desk('look'), { isError: false, texts: ['{"cables":[]}'] });
  assert.deepEqual(await desk('poke', { at: 'knob' }), { isError: false, texts: ['Poked it'] });
  assert.deepEqual(await desk('poke', { at: 'locked' }), { isError: true, texts: ['The rack is locked'] });
  assert.notEqual((await call('look')).texts[0], (await call('look')).texts[0], 'a mark is not used twice');
  assert.deepEqual(
    page.calls.slice(0, 3).map(({ name, params }) => [name, params]),
    [
      ['look', {}],
      ['poke', { at: 'knob' }],
      ['poke', { at: 'locked' }],
    ],
  );

  page.send({ t: 'bye', why: 'disconnected' });
  await page.closed;
  assert.deepEqual(await call('look'), { isError: true, texts: [words.NOT_CONNECTED] });
});

test('the program takes --page, explains it, and refuses anything that is not one origin', async () => {
  const run = async (...flags: string[]) => {
    const program = spawn(process.execPath, [released, ...flags], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let errors = '';
    program.stdout.on('data', chunk => (out += chunk));
    program.stderr.on('data', chunk => (errors += chunk));
    const exited = Promise.withResolvers<number | null>();
    program.on('close', exited.resolve);
    return { code: await exited.promise, out, errors };
  };
  const help = await run('--help');
  assert.equal(help.code, 0);
  assert.ok(help.out.includes('--page <origin>') && help.out.includes(PUBLIC_PAGE));
  const wrong = await run('--page', 'http://localhost:*');
  assert.deepEqual([wrong.code, wrong.out], [2, '']);
  assert.match(wrong.errors, /exact origin/);
});

for (const how of ['stdin end', 'SIGINT', 'SIGTERM'] as const) {
  test(`ends cleanly on ${how} while paired, with only MCP on stdout`, { timeout: 10_000 }, async t => {
    const port = await freePort();
    const program = spawn(process.execPath, [injected, ...LOCAL], { env: { ...process.env, PORT: String(port) } });
    t.after(() => program.kill('SIGKILL'));
    let out = '';
    let errors = '';
    program.stdout.on('data', chunk => (out += chunk));
    program.stderr.on('data', chunk => (errors += chunk));
    const exited = Promise.withResolvers<number | null>();
    program.on('exit', exited.resolve);

    const send = (message: object) => program.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    const clientInfo = { name: 'codex', version: '1' };
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo } });
    send({ method: 'notifications/initialized' });
    send({ id: 2, method: 'tools/call', params: { name: 'connect', arguments: { code: CODE } } });
    const page = await fakePage(port, CODE);
    assert.equal(await page.paired, 'codex');

    if (how === 'stdin end') program.stdin.end();
    else program.kill(how);
    assert.equal(await page.closed, 'disconnected');
    assert.equal(await exited.promise, 0, errors);
    for (const line of out.split('\n').filter(Boolean)) assert.equal(JSON.parse(line).jsonrpc, '2.0');
    assert.equal(errors, '');
  });
}
