import assert from 'node:assert/strict';
import test from 'node:test';
import { keepDeskRecord, keepHistory, readHistory, type KeptHistory } from './historyStore.ts';

/** Keeps what is put under "database/version/store/key", which is where earlier versions look for it. */
function rememberingWhere() {
  const kept = new Map<string, unknown>();
  const request = <Result extends object>(result: Result) => {
    const asked = { result } as { result: Result; onsuccess?: () => void };
    queueMicrotask(() => asked.onsuccess?.());
    return asked;
  };
  const open = (name: string, version: number) =>
    request({
      close() {},
      transaction() {
        const running: { oncomplete?: () => void; objectStore(store: string): object } = {
          objectStore: store => ({
            put: (value: unknown, key: string) => void kept.set([name, version, store, key].join(' '), value),
            get: (key: string) => ({ result: kept.get([name, version, store, key].join(' ')) }),
          }),
        };
        queueMicrotask(() => running.oncomplete?.());
        return running;
      },
    });
  Object.assign(globalThis, { indexedDB: { open } });
  return kept;
}

test('undo steps are kept where every version so far has kept them', async () => {
  const kept = rememberingWhere(),
    history = { etag: '1', past: [], future: [] } as unknown as KeptHistory;
  await keepHistory(undefined, history);
  await keepHistory('idea', history);
  await keepDeskRecord('journal/on-rack', {});
  assert.deepEqual(
    [...kept.keys()],
    [
      'stellwerk-history 1 history current',
      'stellwerk-history 1 history /api/planning/versions/idea/project',
      'stellwerk-history 1 history journal/on-rack',
    ],
  );
  assert.equal(await readHistory('idea'), history);
  assert.equal(await readHistory('other'), null);
});
