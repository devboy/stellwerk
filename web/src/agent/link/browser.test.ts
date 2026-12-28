import assert from 'node:assert/strict';
import test from 'node:test';
import { loopbackPermission, unreachableFrom } from './browser.ts';

const APPLE = 'Apple Computer, Inc.';

test('Safari cannot connect from an https page; other browsers can, and Safari can from a page of this device', () => {
  const from = (protocol: string, vendor: string, capable = true) => unreachableFrom({ protocol, vendor, capable });
  assert.equal(from('https:', APPLE), 'safari');
  assert.equal(from('https:', 'Google Inc.'), null);
  // Firefox names no vendor.
  assert.equal(from('https:', ''), null);
  assert.equal(from('http:', APPLE), null);
  assert.equal(from('http:', 'Google Inc.', false), 'browser');
});

test('the permission is asked for under the name the browser knows, and not at all for a page of this device', async () => {
  const knows = (name: string) => async (asked: string) => {
    if (asked !== name) throw new TypeError('no such permission');
    return { state: 'denied' as const };
  };
  assert.equal(await loopbackPermission('devboy.github.io', knows('loopback-network')), 'denied');
  assert.equal(await loopbackPermission('devboy.github.io', knows('local-network-access')), 'denied');
  assert.equal(await loopbackPermission('devboy.github.io', knows('something-else')), 'unknown');
  assert.equal(await loopbackPermission('127.0.0.1', knows('loopback-network')), 'granted');
});
