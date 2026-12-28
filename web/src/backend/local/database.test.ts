import assert from 'node:assert/strict';
import test from 'node:test';
import { transaction, type Database } from './database.ts';

/** Requests of the stand-in, which report their outcome after the code that made them has returned. */
type Pending = { result?: unknown; error?: unknown; onsuccess?: () => void; onerror?: () => void };

/**
 * A small stand-in for IndexedDB: enough to see which stores exist, whether a database was closed, and how a transaction
 * ends. Opening a database that is held by an older window reports it as blocked.
 */
function fakeIndexedDB(options: { blocked?: boolean; refuses?: boolean } = {}) {
  const stores = new Map<string, Map<string, unknown>>();
  const state = { created: [] as string[], closed: 0 };
  const open = (): Pending => {
    const request: Pending & { onupgradeneeded?: () => void; onblocked?: () => void } = {};
    queueMicrotask(() => {
      if (options.blocked) return request.onblocked?.();
      const database = {
        objectStoreNames: { contains: (store: string) => stores.has(store) },
        createObjectStore: (store: string) => {
          stores.set(store, new Map());
          state.created.push(store);
        },
        transaction: () => {
          const running: Pending & { oncomplete?: () => void; onabort?: () => void } = {};
          queueMicrotask(() => {
            if (options.refuses) {
              running.error = new Error('refused');
              return running.onerror?.();
            }
            running.oncomplete?.();
          });
          return Object.assign(running, {
            objectStore: (store: string) => ({ store: stores.get(store) }),
          });
        },
        close: () => {
          state.closed++;
        },
      };
      Object.assign(request, { result: database });
      request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  };
  return { indexedDB: { open } as unknown as IDBFactory, stores, state };
}

const SITE: Database = {
  name: 'site-test',
  version: 2,
  stores: ['records', 'pictures'],
  blocked: 'held by an older window',
};

test('a transaction creates only the stores that are missing, and closes the database after', async () => {
  const fake = fakeIndexedDB();
  fake.stores.set('records', new Map());
  globalThis.indexedDB = fake.indexedDB;

  await transaction(SITE, ['records'], 'readonly', () => undefined);

  assert.deepEqual(fake.state.created, ['pictures']);
  assert.equal(fake.state.closed, 1);
});

test('a transaction that fails rejects, and still closes the database', async () => {
  const fake = fakeIndexedDB({ refuses: true });
  globalThis.indexedDB = fake.indexedDB;

  await assert.rejects(
    transaction(SITE, ['records'], 'readwrite', () => undefined),
    /refused/,
  );
  assert.equal(fake.state.closed, 1);
});

test('a database held by an older window rejects with the words of the database', async () => {
  globalThis.indexedDB = fakeIndexedDB({ blocked: true }).indexedDB;

  await assert.rejects(
    transaction(SITE, ['records'], 'readonly', () => undefined),
    /held by an older window/,
  );
});
