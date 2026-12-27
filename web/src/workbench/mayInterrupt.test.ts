import assert from 'node:assert/strict';
import test from 'node:test';
import { mayInterrupt, showsNow, type Interaction } from './mayInterrupt.ts';

const idle: Interaction = { hand: 'empty', pressing: false, helping: false };

test('a reminder shows only with empty hands, no drag and no other help', () => {
  assert.equal(mayInterrupt(idle), true);
  for (const busy of [{ hand: 'cable' }, { hand: 'modules' }, { hand: 'thing' }, { pressing: true }, { helping: true }])
    assert.equal(mayInterrupt({ ...idle, ...busy } as Interaction), false, JSON.stringify(busy));
});

test('only a notice nobody asked for waits', () => {
  assert.equal(showsNow({ uninvited: true }, false), false);
  assert.equal(showsNow({ uninvited: true }, true), true);
  assert.equal(showsNow({}, false), true);
});
