import assert from 'node:assert/strict';
import test from 'node:test';
import { matches } from './keys.ts';

const press = (
  key: string,
  code: string,
  held: Partial<Record<'shiftKey' | 'altKey' | 'metaKey' | 'ctrlKey', boolean>> = {},
) => ({ key, code, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...held });

test('letters go by what they print, with and without Caps Lock', () => {
  assert.equal(matches('z', press('z', 'KeyY')), true, 'German layout');
  assert.equal(matches('c', press('C', 'KeyC')), true, 'Caps Lock');
  assert.equal(matches('j', press('J', 'KeyJ', { shiftKey: true })), false);
  assert.equal(matches('shift+j', press('J', 'KeyJ', { shiftKey: true })), true);
});

test('digits with Shift go by their place, whatever they print', () => {
  assert.equal(matches('shift+1', press('!', 'Digit1', { shiftKey: true })), true);
  assert.equal(matches('shift+3', press('§', 'Digit3', { shiftKey: true })), true);
  assert.equal(matches('1', press('!', 'Digit1', { shiftKey: true })), false);
  assert.equal(matches('1', press('1', 'Digit1', { shiftKey: true })), true, 'French layout');
  assert.equal(matches('shift+1', press('1', 'Digit1', { shiftKey: true })), false, 'French layout');
});

test('signs may need Shift or not', () => {
  assert.equal(matches('?', press('?', 'Minus', { shiftKey: true })), true);
  assert.equal(matches('/', press('/', 'Digit7', { shiftKey: true })), true);
  assert.equal(matches('/', press('/', 'Slash')), true);
  assert.equal(matches('+', press('+', 'BracketRight')), true);
});

test('a browser shortcut is never taken for a plain key', () => {
  assert.equal(matches('c', press('c', 'KeyC', { metaKey: true })), false);
  assert.equal(matches('c', press('c', 'KeyC', { ctrlKey: true })), false);
  assert.equal(matches('0', press('0', 'Digit0', { metaKey: true })), false);
});
