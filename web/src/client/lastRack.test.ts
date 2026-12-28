import assert from 'node:assert/strict';
import test from 'node:test';
import { lastRack, rememberRack } from './lastRack.ts';

const storage = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
};

test('a reload opens the rack this window had, a new window the one used last in the browser', t => {
  const localStorage = storage(),
    one = { sessionStorage: storage(), localStorage },
    other = { sessionStorage: storage(), localStorage };
  const inWindow = <Result>(window: typeof one, work: () => Result) => {
    Object.assign(globalThis, { window });
    return work();
  };
  t.after(() => void delete (globalThis as { window?: unknown }).window);
  assert.equal(inWindow(one, lastRack), null);
  inWindow(one, () => rememberRack({ rack: 'b' }));
  inWindow(other, () => rememberRack({ rack: 'c' }));
  assert.deepEqual(inWindow(one, lastRack), { rack: 'b' });
  assert.deepEqual(inWindow(other, lastRack), { rack: 'c' });
  assert.deepEqual(inWindow({ sessionStorage: storage(), localStorage }, lastRack), { rack: 'c' });
});
