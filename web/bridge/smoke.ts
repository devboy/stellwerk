/**
 * Uses a packed bridge once, as an agent would install it: its version, its tools, one call relayed to a page.
 * `node --experimental-strip-types web/bridge/smoke.ts <stellwerk-mcp.tgz> <tag>`
 */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { makeCode, shownCode } from '../src/agent/wire/code.ts';
import { AGENT_PORTS } from '../src/agent/wire/protocol.ts';
import { EDITS } from '../src/model/edits/list.ts';
import { fakePage, LOCAL_ORIGIN } from './fakePage.ts';

const [file, tag] = process.argv.slice(2);
const timeout = 30_000;

test(`${file} is release ${tag}`, { timeout: 2 * timeout }, async t => {
  assert.ok(file && tag, 'usage: smoke.ts <stellwerk-mcp.tgz> <tag>');
  // Outside the repository and with an empty cache, so that npx installs this very file.
  const folder = mkdtempSync(join(tmpdir(), 'stellwerk-smoke-'));
  const client = new Client({ name: 'smoke', version: '1' });
  t.after(async () => {
    await client.close();
    rmSync(folder, { recursive: true, force: true });
  });
  await client.connect(
    new StdioClientTransport({
      command: 'npx',
      args: ['-y', `file:${resolve(file)}`, '--page', LOCAL_ORIGIN],
      cwd: folder,
      env: { npm_config_cache: join(folder, 'cache') },
    }),
    { timeout },
  );

  assert.equal(`v${client.getServerVersion()?.version}`, tag, 'the tag does not name the version in web/package.json');
  const { tools } = await client.listTools(undefined, { timeout });
  assert.deepEqual(
    tools.map(tool => tool.name),
    [...EDITS.map(edit => edit.name), 'connect', 'disconnect'],
  );

  const code = makeCode();
  const call = (name: string, given: Record<string, unknown>) =>
    client.callTool({ name, arguments: given }, { timeout });
  const connecting = call('connect', { code: shownCode(code) });
  const page = await fakePage(AGENT_PORTS[0]!, code, () => ({ done: true, said: 'relayed by the page' }));
  t.after(() => page.socket.terminate());
  assert.equal((await connecting).isError, false);
  const answer = await call('read_desk', {});
  assert.ok(!answer.isError && JSON.stringify(answer.content).includes('relayed by the page'));
  assert.deepEqual(
    page.calls.map(({ name }) => name),
    ['read_desk'],
  );
});
