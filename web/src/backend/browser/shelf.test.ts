import assert from 'node:assert/strict';
import test from 'node:test';
import { createShelf, OUTDATED, UNREACHED } from './shelf.ts';

/** A published library of two modules to a file, which can be taken offline or published anew. */
function site() {
  const state = { format: 'one', ids: ['a', 'b', 'c'], offline: false, missing: new Set<string>() };
  const shelf = createShelf(async <Content>(name: string) => {
    if (state.offline) throw new TypeError('offline');
    if (state.missing.has(name.split('?')[0]!)) return null;
    const { format, ids } = state;
    const content =
      name === 'index.json'
        ? { format, size: 2, files: ['v', 'v'], modules: ids.map(id => ({ id })) }
        : {
            format,
            modules: ids
              .slice(Number.parseInt(name) * 2)
              .slice(0, 2)
              .map(id => ({ id })),
          };
    return content as Content;
  });
  const get = async (...ids: string[]) => {
    const { modules, problem } = await shelf.modules(ids);
    return { ids: modules.map(({ id }) => id), problem };
  };
  return { state, shelf, get };
}

test('offline, a module of one’s own is no problem and the list stays', async () => {
  const { state, shelf, get } = site();
  await shelf.index();
  state.offline = true;
  assert.deepEqual(await get('maker/own'), { ids: [], problem: undefined });
  assert.equal((await shelf.index()).length, 3);
  assert.deepEqual(await get('a'), { ids: [], problem: UNREACHED });
});

test('a file that is missing for a moment is asked for again', async () => {
  const { state, get } = site();
  state.missing.add('0.json');
  assert.deepEqual(await get('a'), { ids: [], problem: UNREACHED });
  state.missing.clear();
  assert.deepEqual(await get('a'), { ids: ['a'], problem: undefined });
});

test('a module that a new publication moved is found where it is now', async () => {
  const { state, shelf, get } = site();
  await shelf.index();
  state.ids = ['new', 'a', 'b', 'c'];
  assert.deepEqual(await get('b', 'new'), { ids: ['b', 'new'], problem: undefined });
});

test('what a publication wrote in another way is not taken over, and a reload is asked for', async () => {
  const { state, shelf, get } = site();
  assert.deepEqual(await get('a'), { ids: ['a'], problem: undefined });
  state.format = 'two';
  assert.deepEqual(await get('c'), { ids: [], problem: OUTDATED });
  assert.deepEqual(await get('a'), { ids: ['a'], problem: undefined });
  assert.equal((await shelf.index()).length, 3);
});
