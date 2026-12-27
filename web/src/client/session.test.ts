import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { BackendError } from '../backend/errors.ts';
import type { KeptHistory } from './historyStore.ts';
import { createSession, type HeldRack, type Racks } from './session.ts';
import { createPage } from './session/page.ts';

const project = (name: string): Project => ({
  version: 1,
  name,
  definitions: [],
  instances: [],
  case: { name: 'Case', banks: [], rows: [], placements: [], sourceNotes: [], geometryConfidence: 'unmeasured' },
  patch: { connections: [], paths: [] },
});

/** A stored rack with the server's habits, and ways to make it misbehave. */
function rackServer() {
  let stored = project('start'),
    revision = 1;
  const faults: { save?: 'refuse' | 'lose-answer' | 'offline'; load?: 'offline' } = {};
  let held: Promise<void> | null = null,
    release = () => {};
  const passport: string[] = [];
  const answer = (): HeldRack => ({ project: structuredClone(stored), warnings: [], revision: `"${revision}"` });
  const racks: Racks = {
    async loadRack() {
      if (faults.load) throw new TypeError('offline');
      return answer();
    },
    async saveRack(request) {
      await held;
      if (faults.save === 'offline') throw new TypeError('offline');
      if (request.revision !== `"${revision}"`) throw new BackendError({ kind: 'conflict', error: 'It has changed.' });
      if (faults.save === 'refuse') throw new BackendError({ kind: 'invalid', error: 'The modules overlap.' });
      stored = structuredClone(request.project);
      revision++;
      if (faults.save === 'lose-answer') throw new TypeError('connection lost');
      return answer();
    },
    importModules: async () => answer(),
    restatePassport: async ({ states, present }) => {
      passport.push(`${present ? 'in' : 'out'} ${states.join()}`);
    },
  };
  return {
    racks,
    passport,
    faults,
    stored: () => stored.name,
    elsewhere(name: string) {
      stored = project(name);
      revision++;
    },
    hold() {
      held = new Promise(done => {
        release = () => {
          held = null;
          done();
        };
      });
      return () => release();
    },
  };
}

async function opened() {
  const server = rackServer(),
    kept = new Map<string | undefined, KeptHistory>();
  const page = createPage();
  const session = createSession(
    undefined,
    server.racks,
    {
      read: async rack => kept.get(rack) ?? null,
      keep: async (rack, history) => {
        kept.set(rack, history);
      },
    },
    page,
  );
  await session.load();
  return { server, session, kept, page };
}
const rename = (name: string) => () => project(name);

test('a change and its undo and redo are saved', async () => {
  const { server, session } = await opened();
  assert.equal(await session.commit(rename('one')), true);
  assert.equal(await session.step('undo'), true);
  assert.equal(server.stored(), 'start');
  assert.equal(await session.step('redo'), true);
  assert.equal(server.stored(), 'one');
  assert.deepEqual(
    session.state().past.map(({ name }) => name),
    ['start'],
  );
});

test('what a file brought goes out of the passport with Undo and back with Redo, also after a reload', async () => {
  const { server, session } = await opened();
  await session.commit(rename('theirs'), undefined, { title: 'Took it', arrived: ['b1'] });
  await session.commit(rename('mine'));
  await session.load();
  await session.step('undo');
  assert.deepEqual(server.passport, []);
  await session.step('undo');
  assert.equal(session.state().lastChange?.title, 'Took it', 'the step keeps its name over a reload');
  await session.load();
  await session.step('redo');
  await session.step('redo');
  assert.deepEqual(server.passport, ['out b1', 'in b1']);
});

test('nothing else is saved while a save runs, and undo waits for it', async () => {
  const { server, session } = await opened();
  await session.commit(rename('one'));
  const release = server.hold(),
    saving = session.commit(rename('two'));
  assert.equal(session.state().saveState, 'saving');
  assert.equal(await session.commit(rename('three')), false);
  assert.equal(await session.step('undo'), false);
  release();
  assert.equal(await saving, true);
  assert.equal(server.stored(), 'two');
  assert.equal(await session.step('undo'), true);
  assert.equal(server.stored(), 'one');
});

test('a conflict keeps the unsaved change and asks for a reload', async () => {
  const { server, session, page } = await opened();
  server.elsewhere('theirs');
  assert.equal(await session.commit(rename('mine')), false);
  const state = session.state();
  assert.equal(server.stored(), 'theirs');
  assert.equal(state.needsReload, true);
  assert.equal(state.recoveryDraft?.name, 'mine');
  assert.equal(state.snapshot?.project.name, 'theirs');
  page.set({ recoveryDraft: null });
  assert.equal(await session.commit(rename('again')), false, 'not before the reload');
  await session.load();
  assert.equal(await session.commit(rename('again')), true);
});

test('a refused change leaves everything as it was and keeps the copy', async () => {
  const { server, session } = await opened();
  server.faults.save = 'refuse';
  assert.equal(await session.commit(rename('one')), false);
  const state = session.state();
  assert.deepEqual(
    [state.saveState, state.needsReload, state.error, state.recoveryDraft?.name, state.past.length],
    ['rejected', false, 'The modules overlap.', 'one', 0],
  );
  assert.equal(await session.commit(rename('two')), false, 'the copy is dealt with first');
});

test('a lost answer to a save that arrived counts as saved', async () => {
  const { server, session } = await opened();
  server.faults.save = 'lose-answer';
  assert.equal(await session.commit(rename('one')), true);
  assert.equal(session.state().past.length, 1);
  assert.equal(session.state().recoveryDraft, null);
});

test('without a connection the change is kept and nothing is claimed', async () => {
  const { server, session } = await opened();
  server.faults.save = 'offline';
  server.faults.load = 'offline';
  assert.equal(await session.commit(rename('one')), false);
  const state = session.state();
  assert.deepEqual([state.saveState, state.needsReload, state.recoveryDraft?.name], ['uncertain', true, 'one']);
  assert.equal(state.snapshot?.project.name, 'start');
});

test('what another window saved is taken over with its history, but never over a change of one’s own', async () => {
  const { server, session, kept } = await opened();
  server.elsewhere('theirs');
  kept.set(undefined, { etag: '"2"', project: project('theirs'), past: [project('before theirs')], future: [] });
  await session.follow();
  assert.equal(session.state().snapshot?.project.name, 'theirs');
  assert.deepEqual(
    session.state().past.map(({ name }) => name),
    ['before theirs'],
  );

  const release = server.hold(),
    saving = session.commit(rename('mine'));
  await session.follow();
  release();
  assert.equal(await saving, true);
  assert.equal(server.stored(), 'mine');
});
