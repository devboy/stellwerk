import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import manifest from '../../package.json' with { type: 'json' };
import { UNDO_STEPS } from '../model/limits.ts';
import { readCode } from './wire/code.ts';
import {
  agentName,
  bridgeCommand,
  clientsFor,
  CONNECTED_WHAT,
  CONNECTED_WHERE,
  NOTHING_ASKED,
  releaseUrl,
  sentenceFor,
} from './words.ts';

test('a build with a bridge file of its own offers that file for its own page, and no release anywhere', () => {
  const local = clientsFor(bridgeCommand('/tmp/stellwerk-mcp.tgz', 'http://127.0.0.1:4817', manifest.version));
  for (const { value, install } of local) {
    assert.ok(install.endsWith('-- npx -y file:/tmp/stellwerk-mcp.tgz --page http://127.0.0.1:4817'), value);
    assert.ok(!install.includes('github.com'), value);
  }
});

const releasedUrl = `https://github.com/devboy/stellwerk/releases/download/v${manifest.version}/stellwerk-mcp.tgz`;
const releasedFor = (origin: string) => clientsFor(bridgeCommand(undefined, origin, manifest.version));

test('the public page installs the bridge of its own version, never whatever is latest', () => {
  for (const { value, install } of releasedFor('https://devboy.github.io'))
    assert.ok(install.endsWith(`-- npx -y ${releasedUrl}`), value);
});

test('any other page names itself to the released bridge, by the address it is open at', () => {
  for (const origin of ['http://127.0.0.1:8123', 'http://localhost:8123', 'https://patch.example.org'])
    for (const { value, install } of releasedFor(origin))
      assert.ok(install.endsWith(`-- npx -y ${releasedUrl} --page ${origin}`), `${value} at ${origin}`);
});

test('the release notes name the same pinned file, and only a commit of main is released', () => {
  const workflow = readFileSync(new URL('../../../.github/workflows/release.yml', import.meta.url), 'utf8');
  assert.ok(workflow.includes(`npx -y ${releaseUrl('$GITHUB_REF_NAME', '$GH_REPO')}`));
  assert.ok(!workflow.includes('releases/latest'));
  assert.match(workflow, /fetch-depth: 0[\s\S]*git merge-base --is-ancestor "\$GITHUB_SHA" origin\/main/);
});

test('the sentence to copy carries the code in two fours', () => {
  assert.match(sentenceFor(readCode('k7m29qxd')!), /code K7M2-9QXD$/);
});

test('undo is promised only as far as it reaches', () => {
  assert.ok(CONNECTED_WHAT.includes(`undo keeps the last ${UNDO_STEPS}.`));
});

test('an agent is called by a readable name where its handshake name is known', () => {
  for (const [sent, shown] of [
    ['claude-code', 'Claude Code'],
    ['codex-mcp-client', 'Codex'],
    ['omp-coding-agent', 'omp'],
    ['pi', 'pi'],
    ['pi-mcp-adapter', 'pi'],
    ['pilot', 'pilot'],
  ] as const)
    assert.equal(agentName(sent), shown, sent);
});

test('an unknown name is shown as sent, but trimmed, short and without characters that reorder text', () => {
  assert.equal(agentName('  Some Agent \n'), 'Some Agent');
  assert.equal(agentName('evil\u202Ename\u0007'), 'evilname');
  assert.equal(agentName('x'.repeat(500)), `${'x'.repeat(31)}…`);
  assert.equal(agentName(' \u200B '), null);
  assert.equal(agentName(undefined), null);
});

test('silence on the port is not called a missing bridge, and the sheet says where the agent works', () => {
  assert.match(NOTHING_ASKED, /^No agent has asked to connect yet\. If the bridge is not installed/);
  assert.match(CONNECTED_WHERE, /rack or desk is open here/);
});
