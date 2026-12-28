import assert from 'node:assert/strict';
import test from 'node:test';
import type { Document } from '../session';
import { openLastRack, rememberWhileShown } from './lastRack.ts';

const storage = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
};

/** A window of one browser, with what it takes to remember a rack in it and to start with one. */
function openWindow(localStorage: ReturnType<typeof storage>) {
  const window = Object.assign(new EventTarget(), { sessionStorage: storage(), localStorage });
  const inIt = <Result>(work: () => Result) => {
    Object.assign(globalThis, { window });
    return work();
  };
  return {
    remember(rack: Document) {
      const stop = inIt(() => rememberWhileShown(rack));
      return () => inIt(stop);
    },
    comeBack: () => inIt(() => window.dispatchEvent(new Event('focus'))),
    async startsWith() {
      let asked: Document | null = null;
      await inIt(() => openLastRack(async rack => ((asked = rack), true)));
      return asked;
    },
  };
}

test('a reload opens the rack this window had, a new window the one used last in the browser', async t => {
  const browser = storage(),
    one = openWindow(browser),
    other = openWindow(browser);
  t.after(() => void delete (globalThis as { window?: unknown }).window);
  assert.equal(await one.startsWith(), null);
  const stop = one.remember({ rack: 'b' });
  other.remember({ rack: 'c' });
  assert.deepEqual(await one.startsWith(), { rack: 'b' });
  assert.deepEqual(await other.startsWith(), { rack: 'c' });
  assert.deepEqual(await openWindow(browser).startsWith(), { rack: 'c' });
  one.comeBack();
  assert.deepEqual(await openWindow(browser).startsWith(), { rack: 'b' }, 'coming back to a window uses its rack');
  stop();
  other.comeBack();
  one.comeBack();
  assert.deepEqual(await openWindow(browser).startsWith(), { rack: 'c' }, 'no longer what is shown there');
});

test('what cannot be read counts as none, so that the app still opens', async t => {
  t.after(() => void delete (globalThis as { window?: unknown }).window);
  const browser = storage();
  browser.setItem('stellwerk.openRack', '{"rack":');
  assert.equal(await openWindow(browser).startsWith(), null);
});
