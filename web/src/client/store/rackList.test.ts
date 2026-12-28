import assert from 'node:assert/strict';
import test from 'node:test';
import { BackendError } from '../../backend/errors.ts';
import type { PlanningState, PlanningWorkspace, RackVersion } from '../../generated/contracts.ts';
import { rackNameOf } from '../rackNames.ts';
import { createRackList, type ListOperations } from './rackList.ts';

const rack = (id: string, name = id) => ({ id, name }) as RackVersion;
const listOf = (...racks: RackVersion[]) => ({ versions: racks, patches: [] }) as unknown as PlanningWorkspace;
const ids = (workspace: PlanningWorkspace | null) => workspace?.versions.map(({ id }) => id);
const withRack = (id: string) => (workspace: PlanningWorkspace) => listOf(...workspace.versions, rack(id));

/** A stored list that refuses a save on a state that is no longer the latest, as every backend does. */
function stored(...racks: RackVersion[]) {
  const disk = { state: { workspace: listOf(...racks), revision: '1' }, broken: false, saves: 0, reads: 0 };
  const answer = (): PlanningState => structuredClone(disk.state);
  const write = (workspace: PlanningWorkspace) => {
    disk.state = { workspace: structuredClone(workspace), revision: String(Number(disk.state.revision) + 1) };
    return answer();
  };
  const unreachable = () => Promise.reject(new Error('not asked for'));
  const operations: ListOperations = {
    loadPlanning: async () => {
      disk.reads++;
      if (disk.broken) throw new Error('the list is damaged');
      return answer();
    },
    savePlanning: async ({ workspace, revision }) => {
      disk.saves++;
      if (revision !== disk.state.revision) throw new BackendError({ kind: 'conflict', error: 'changed meanwhile' });
      return write(workspace);
    },
    addVersion: unreachable,
    restorePlanning: unreachable,
    openRackFile: unreachable,
  };
  const news = { heard: 0, look: () => {} };
  const list = createRackList(operations, look => {
    news.heard++;
    news.look = look;
    return () => void news.heard--;
  });
  return { disk, write, list, news };
}

test('a list read again in the same revision is the same value and tells nobody', async () => {
  const { list } = stored(rack('a'));
  await list.refresh();
  const before = list.held();
  let told = 0;
  list.subscribe(() => told++);
  await list.refresh();
  assert.equal(list.held(), before);
  assert.equal(told, 0);
});

test('it hears news and reads only while somebody reads it', async () => {
  const { list, news, disk, write } = stored(rack('a'));
  assert.deepEqual([news.heard, disk.reads], [0, 0]);
  const first = list.subscribe(() => {}),
    second = list.subscribe(() => {});
  assert.equal(news.heard, 1);
  write(listOf(rack('a'), rack('b')));
  news.look();
  await list.change(workspace => workspace);
  assert.deepEqual(ids(list.held().value), ['a', 'b']);
  first();
  assert.equal(news.heard, 1);
  second();
  assert.equal(news.heard, 0);
});

test('two changes at once are made in order, the second on the result of the first', async () => {
  const { list, disk } = stored(rack('a'));
  const [, last] = await Promise.all([list.change(withRack('b')), list.change(withRack('c'))]);
  assert.deepEqual(ids(last), ['a', 'b', 'c']);
  assert.equal(disk.saves, 2);
});

test('after a conflict the change is made once more on the new list, whose names are learned', async () => {
  const { list, disk, write } = stored(rack('a'));
  await list.refresh();
  write(listOf(rack('a'), rack('elsewhere', 'Drums')));
  const saved = await list.change(withRack('b'));
  assert.deepEqual(ids(saved), ['a', 'elsewhere', 'b']);
  assert.equal(disk.saves, 2);
  assert.equal(rackNameOf('elsewhere'), 'Drums');
});

test('any other failure is passed on, after the list was read again', async () => {
  const { list, write } = stored(rack('a'));
  await list.refresh();
  write(listOf(rack('a'), rack('b')));
  const failure = new Error('no room');
  await assert.rejects(
    list.change(() => {
      throw failure;
    }),
    failure,
  );
  assert.deepEqual(ids(list.held().value), ['a', 'b']);
});

test('a list that cannot be read keeps the last one, or none, and says why', async () => {
  const { list, disk } = stored(rack('a'));
  disk.broken = true;
  await list.refresh();
  assert.deepEqual(list.held(), { value: null, revision: '', trouble: 'the list is damaged' });
  disk.broken = false;
  await list.refresh();
  assert.equal(list.held().trouble, null);
  disk.broken = true;
  await list.refresh();
  assert.deepEqual(ids(list.held().value), ['a']);
  assert.equal(list.held().trouble, 'the list is damaged');
});

test('a deletion is taken back although another window has saved the list meanwhile', async () => {
  const { list, write } = stored({ ...rack('a'), deletedAt: 'earlier' }, rack('b'));
  await list.refresh();
  write(listOf({ ...rack('a'), deletedAt: 'earlier' }, rack('b'), rack('elsewhere')));
  await list.setDeleted(['a'], false);
  assert.deepEqual(ids(list.held().value), ['a', 'b', 'elsewhere']);
  assert.deepEqual([...(await list.deletedRacks())], []);
});

test('which racks are deleted is read now, not taken from the list held, and fails if it cannot be read', async () => {
  const { list, disk, write } = stored(rack('a'));
  await list.refresh();
  write(listOf({ ...rack('a'), deletedAt: 'elsewhere' }));
  assert.deepEqual([...(await list.deletedRacks())], ['a']);
  disk.broken = true;
  await assert.rejects(list.deletedRacks(), /damaged/);
});
