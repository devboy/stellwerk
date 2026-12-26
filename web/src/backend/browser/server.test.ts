import assert from 'node:assert/strict';
import test from 'node:test';
import { BackendError } from '../errors.ts';
import { browserServer, FULL, type Core, type Storage } from './server.ts';

type Answered = { name: string; revision: string };

/** A database that takes over a commit whole or not at all, and can be full. */
function database() {
  const records = new Map<string, string>(),
    answers = new Map<string, Parameters<Storage['commit']>[0]['answers'][string]>();
  const state = { full: false };
  const storage: Storage = {
    record: async name => records.get(name),
    names: async () => [...records.keys()],
    picture: async () => undefined,
    answer: async key => answers.get(key),
    async commit(write) {
      if (state.full) throw Object.assign(new Error('no room'), { name: 'QuotaExceededError' });
      for (const [name, value] of Object.entries(write.records)) records.set(name, value);
      if (write.forget) answers.clear();
      for (const [key, value] of Object.entries(write.answers)) answers.set(key, value);
    },
  };
  return { storage, records, state };
}

/** A core with one rack that has a name, and the habit of refusing outdated saves. */
let runs = 0;
const core: Core = {
  async call(operation, params, _, host) {
    runs++;
    const stored = JSON.parse((await host.record('rack')) ?? '{"name":"shipped","revision":1}') as {
      name: string;
      revision: number;
    };
    const answer = (rack: typeof stored, records: Record<string, string> = {}) => ({
      records,
      pictures: {},
      value: JSON.stringify({ name: rack.name }),
      revision: `"${rack.revision}"`,
    });
    if (operation === 'loadRack') return answer(stored);
    const request = JSON.parse(params) as { revision: string; project: { name: string } };
    if (request.revision !== `"${stored.revision}"`)
      return { error: JSON.stringify({ kind: 'conflict', error: 'It has changed.' }) };
    const next = { name: request.project.name, revision: stored.revision + 1 };
    return answer(next, { rack: JSON.stringify(next) });
  },
};

/** The windows of one browser: one database and one lock. */
function windows(data = database(), library = 'first') {
  let turn: Promise<unknown> = Promise.resolve();
  const exclusive = <Result>(work: () => Promise<Result>) => {
    const done = turn.then(work);
    turn = done.catch(() => undefined);
    return done;
  };
  const open = () =>
    browserServer({
      storage: data.storage,
      core: async () => core,
      site: { library: async () => library, fresh: async () => ({ body: { name: 'shipped' }, revision: '"1"' }) },
      exclusive,
    });
  return { data, open };
}

const load = async (window: ReturnType<ReturnType<typeof windows>['open']>) =>
  (await window('loadRack', {})) as Answered;
const save = (window: ReturnType<ReturnType<typeof windows>['open']>, revision: string, name: string) =>
  window('saveRack', { revision, project: { name } }) as Promise<Answered>;

test('a first visit and a reload need no core', async () => {
  const { open } = windows(),
    one = open();
  runs = 0;
  assert.deepEqual(await load(one), { name: 'shipped', revision: '"1"' });
  assert.equal(runs, 0);
  await save(one, '"1"', 'mine');
  runs = 0;
  assert.deepEqual(await load(open()), { name: 'mine', revision: '"2"' });
  assert.equal(runs, 0);
});

test('someone who has saved nothing finds the desk the site begins with, and nobody else does', async () => {
  const { open, data } = windows();
  runs = 0;
  assert.deepEqual(await open()('loadDesks', {}), { name: 'shipped' });
  data.records.set('list', '{}');
  assert.deepEqual(await open()('loadDesks', {}), { desks: [], damaged: [] });
  assert.equal(runs, 0);
});

test('two windows never write over each other, and the other reads what was saved', async () => {
  const { open } = windows(),
    one = open(),
    two = open();
  const [a, b] = [await load(one), await load(two)];
  const results = await Promise.allSettled([save(one, a.revision, 'one'), save(two, b.revision, 'two')]);
  assert.deepEqual(
    results.map(({ status }) => status),
    ['fulfilled', 'rejected'],
  );
  assert.equal(((results[1] as PromiseRejectedResult).reason as BackendError).kind, 'conflict');
  assert.equal((await load(two)).name, 'one');
});

test('a full storage says so and keeps what was there', async () => {
  const { open, data } = windows(),
    one = open();
  await save(one, '"1"', 'kept');
  data.state.full = true;
  await assert.rejects(
    save(one, '"2"', 'lost'),
    (error: BackendError) => error.kind === 'storage' && error.message === FULL,
  );
  data.state.full = false;
  assert.equal((await load(open())).name, 'kept');
  assert.equal((await save(one, '"2"', 'again')).name, 'again');
});

test('a newer site works out the answers again', async () => {
  const data = database();
  await save(windows(data).open(), '"1"', 'mine');
  runs = 0;
  assert.equal((await load(windows(data, 'second').open())).name, 'mine');
  assert.equal(runs, 1);
});
