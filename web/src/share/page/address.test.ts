import assert from 'node:assert/strict';
import test from 'node:test';
import { readAddress } from './address.ts';

test('an address always ends where the files of the page begin', () => {
  for (const [typed, url] of [
    ['stellwerk.example.com', 'https://stellwerk.example.com/'],
    ['https://a.example/patches/night', 'https://a.example/patches/night/'],
    ['https://a.example/p/index.html?x=1#top', 'https://a.example/p/'],
    ['http://a.example//', 'http://a.example/'],
  ])
    assert.equal(readAddress(typed!).url, url);
});

test('addresses that lead nowhere for others are refused', () => {
  for (const typed of [
    'http://127.0.0.1:8123',
    '192.168.1.2',
    'http://2130706433/',
    'http://[::1]/',
    'http://localhost./',
    'mybox.local',
    'nas.lan.',
    'mybox',
  ])
    assert.ok(readAddress(typed).problem, typed);
});

test('what is no address on the web is refused, and nothing typed is no mistake', () => {
  assert.deepEqual(readAddress('  '), { url: null });
  for (const typed of ['javascript:alert(1)', 'file:///Users/me', 'localhost:8000', 'my page', 'ftp://a.example'])
    assert.ok(readAddress(typed).problem, typed);
});
