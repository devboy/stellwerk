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

/** The storage of a window or browser that also forgets, with what it holds. */
function forgetting(held: Record<string, string> = {}) {
  const kept = new Map(Object.entries(held));
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
    held: () => Object.fromEntries(kept),
  };
}
const RACK = 'stellwerk.openRack',
  DESK = 'stellwerk.openDesk';

async function startsWith(session: Record<string, string>, local: Record<string, string>, readable = true) {
  Object.assign(globalThis, { window: { sessionStorage: forgetting(session), localStorage: forgetting(local) } });
  const asked: unknown[] = [];
  await openLastRack(
    async rack => (asked.push(rack), true),
    async desk => (asked.push(`desk ${desk}`), readable),
  );
  return asked;
}

test('a window starts with the desk or rack it had, a new one with what the browser had last', async t => {
  t.after(() => void delete (globalThis as { window?: unknown }).window);
  const rack = (id: string) => JSON.stringify({ rack: id }),
    desk = (id: string) => JSON.stringify(id);
  assert.deepEqual(await startsWith({ [DESK]: desk('own'), [RACK]: rack('a') }, {}), ['desk own']);
  assert.deepEqual(await startsWith({ [RACK]: rack('a') }, { [DESK]: desk('other') }), [{ rack: 'a' }]);
  assert.deepEqual(await startsWith({}, { [DESK]: desk('other'), [RACK]: rack('b') }), ['desk other']);
  assert.deepEqual(await startsWith({}, { [RACK]: rack('b') }), [{ rack: 'b' }], 'kept by an older version');
  assert.deepEqual(await startsWith({ [RACK]: 'null' }, { [DESK]: desk('other') }), [null], 'the first rack');
  assert.deepEqual(await startsWith({ [DESK]: '"own' }, { [RACK]: rack('b') }), [{ rack: 'b' }]);
  assert.deepEqual(await startsWith({ [DESK]: desk('own') }, {}, false), ['desk own', null], 'else the first rack');
});

test('a desk by itself is kept beside the last rack, and a rack taken after it takes its place', t => {
  const session = forgetting(),
    local = forgetting();
  Object.assign(globalThis, {
    window: Object.assign(new EventTarget(), { sessionStorage: session, localStorage: local }),
  });
  t.after(() => void delete (globalThis as { window?: unknown }).window);
  rememberWhileShown({ rack: 'b' })();
  const stop = rememberWhileShown({ desk: 'own' });
  const both = { [RACK]: '{"rack":"b"}', [DESK]: '"own"' };
  assert.deepEqual([session.held(), local.held()], [both, both], 'older tabs still find their rack');
  stop();
  rememberWhileShown(null)();
  assert.deepEqual([session.held(), local.held()], [{ [RACK]: 'null' }, { [RACK]: 'null' }]);
});
