import assert from 'node:assert/strict';
import test from 'node:test';
import { portsOfBuild } from '../src/agent/wire/protocol.ts';
import { contentSecurityPolicy } from './csp.ts';

test('the page may connect to its own origin and to the agent bridges on this device, and nowhere else', () => {
  const { handler } = contentSecurityPolicy(portsOfBuild(undefined, '1,2')).transformIndexHtml as unknown as {
    handler(html: string): { attrs: { content: string } }[];
  };
  const [meta] = handler('<!doctype html><html><head></head></html>');
  const connect = meta!.attrs.content.split('; ').filter(rule => rule.startsWith('connect-src '));
  const bridges = [61873, 61874, 61875, 61876].map(port => `ws://127.0.0.1:${port}`);
  assert.deepEqual(connect, [`connect-src 'self' blob: data: ${bridges.join(' ')}`]);
});
