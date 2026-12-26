import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project, RackState } from '../../generated/contracts.ts';
import { BackendError } from '../../backend/errors.ts';
import type { KeptHistory } from '../historyStore.ts';
import type { Racks } from '../session.ts';
import { createRacks } from './racks.ts';

const project = (name: string): Project => ({
  version: 1,
  name,
  definitions: [],
  instances: [],
  case: { name: 'Case', banks: [], rows: [], placements: [], sourceNotes: [], geometryConfidence: 'unmeasured' },
  patch: { connections: [], paths: [] },
});

/** Several racks as a store keeps them, and their histories. */
function open() {
  const stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  let loads = 0,
    offline = false;
  const at = (rack: string | undefined) => {
    const id = rack ?? 'rack';
    if (!stored.has(id)) stored.set(id, { project: project(`${id} 0`), revision: 0 });
    return stored.get(id)!;
  };
  const answer = (rack: string | undefined): RackState => ({
    project: structuredClone(at(rack).project),
    warnings: [],
    revision: `${at(rack).revision} ${at(rack).project.name}`,
  });
  const store: Racks = {
    async loadRack({ rack }) {
      if (offline) throw new TypeError('offline');
      loads++;
      return answer(rack);
    },
    async saveRack({ rack, revision, project }) {
      if (revision !== answer(rack).revision) throw new BackendError({ kind: 'conflict', error: 'It has changed.' });
      stored.set(rack ?? 'rack', { project: structuredClone(project), revision: at(rack).revision + 1 });
      return answer(rack);
    },
    importModules: async () => answer(undefined),
    restatePassport: async () => {},
  };
  const racks = createRacks(store, {
    read: async rack => structuredClone(kept.get(rack) ?? null),
    keep: async (rack, history) => {
      kept.set(rack, structuredClone(history));
    },
  });
  return {
    racks,
    loads: () => loads,
    cutOff: () => (offline = true),
    name: (rack: string) => at(rack).project.name,
    rename: (name: string) => () => project(name),
    take: (id: string) => racks.take(id === 'rack' ? null : { rack: id, name: id }),
    shown: () => racks.state().snapshot!.project.name,
  };
}
/** Lets what was started behind a warm rack finish. */
const settled = () => new Promise(done => setImmediate(done));

test('each rack keeps its own undo, also with racks switched in between', async () => {
  const { racks, take, rename, name } = open();
  await take('rack');
  await racks.commit(rename('a1'));
  await take('b');
  await racks.commit(rename('b1'));
  await take('rack');
  await settled();
  assert.equal(await racks.undo(), true);
  assert.deepEqual([name('rack'), name('b')], ['rack 0', 'b1']);
  assert.equal(await racks.undo(), false, 'nothing of the other rack');
  await take('b');
  await settled();
  assert.equal(await racks.undo(), true);
  assert.equal(name('b'), 'b 0');
});

test('a warm rack is at hand at once and brought up to date behind it, a change waits for that', async () => {
  const { racks, take, shown, rename } = open();
  await take('rack');
  await racks.commit(rename('a1'));
  await take('b');
  const back = take('rack');
  assert.equal(shown(), 'a1');
  assert.equal(racks.state().busy, true);
  assert.equal(await racks.commit(rename('too soon')), false);
  await back;
  await settled();
  assert.equal(await racks.commit(rename('a2')), true);
});

test('a rack that was let go is read again with its history', async () => {
  const { racks, take, rename, name, shown, loads } = open();
  await take('rack');
  await racks.commit(rename('a1'));
  for (const id of ['b', 'c', 'd', 'e']) await take(id);
  const before = loads();
  const warm = take('rack');
  assert.equal(shown(), 'a1', 'four others stay');
  await warm;
  await settled();
  for (const id of ['b', 'c', 'd', 'e', 'f']) await take(id);
  await settled();
  const late = take('rack');
  assert.equal(shown(), 'f 0', 'the fifth other one pushed it out');
  await late;
  assert.equal(shown(), 'a1');
  assert.ok(loads() > before);
  assert.equal(await racks.undo(), true);
  assert.equal(name('rack'), 'rack 0');
});

test('a warm rack that cannot be read gives way to the one before, and says why', async () => {
  const { racks, take, shown, cutOff } = open();
  await take('rack');
  await take('b');
  cutOff();
  assert.equal(await take('rack'), false, 'so that nothing is done to it as if it were there');
  assert.equal(shown(), 'b 0');
  assert.equal(racks.state().error, 'offline');
});

test('taking the rack at hand again while it cannot be read leaves it there', async () => {
  const { racks, take, shown, cutOff } = open();
  await take('rack');
  await take('b');
  cutOff();
  assert.equal(await take('b'), false);
  assert.equal(shown(), 'b 0');
  assert.equal(racks.state().error, 'offline');
});
