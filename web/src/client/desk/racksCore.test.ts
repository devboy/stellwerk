/** The open racks over the real core: the Go server, started on a folder of its own. */
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { setImmediate, setTimeout } from 'node:timers/promises';
import { httpBackend } from '../../backend/http.ts';
import type { Project } from '../../generated/contracts.ts';
import { deskOfOne } from '../../model/desk/ownDesk.ts';
import { MONITOR_MODULE, speakerStep } from '../../model/desk/speakers.ts';
import type { KeptHistory } from '../historyStore.ts';
import type { Racks } from '../edits/createEdits.ts';
import { createDeskHolder } from '../store/deskHolder.ts';
import type { DeskHistory } from './deskDocument.ts';
import type { KeptDeletions, KeptJournal } from '../history/keptSteps.ts';
import { createRacks } from './racks.ts';

const root = new URL('../../../..', import.meta.url);
const shipped = (id: string) => JSON.parse(readFileSync(new URL(`data/library/${id}/module.json`, root), 'utf8'));

/** A rack from before every desk had speakers: the monitor lies on the desk, without a place, and has a cable. */
const old = {
  version: 1,
  name: 'With monitor',
  definitions: [shipped('make-noise/maths'), shipped(MONITOR_MODULE)],
  instances: [
    { id: 'maths', definitionId: 'make-noise/maths', status: 'owned', values: {} },
    { id: 'mon', definitionId: MONITOR_MODULE, status: 'owned', values: {} },
  ],
  case: {
    name: 'Case',
    banks: [{ id: 'bank', label: 'Bank', tiltDeg: 0, xMm: 0, yMm: 0, zMm: 0, wallDepthMm: 0 }],
    rows: [{ id: 'row', label: 'Row', bankId: 'bank', capacityHp: 84, pitchMm: 133.35, offsetMm: 0 }],
    placements: [{ instanceId: 'maths', rowId: 'row', xHp: 0 }],
    sourceNotes: [],
    geometryConfidence: 'unmeasured',
  },
  patch: {
    connections: [
      {
        id: 'c1',
        from: { instanceId: 'maths', portId: 'out3' },
        to: { instanceId: 'mon', portId: 'inputL' },
        color: '#e7bb68',
      },
    ],
    paths: [],
  },
};

function freePort(): Promise<number> {
  const { promise, resolve } = Promise.withResolvers<number>();
  const probe = createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as { port: number };
    probe.close(() => resolve(port));
  });
  return promise;
}

/** A server that can be started again, as a page of the browser mode starts its core anew with every operation. */
async function core(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'stellwerk-racks-')),
    program = join(folder, 'stellwerk'),
    seed = join(folder, 'seed.json'),
    port = await freePort(),
    base = `http://127.0.0.1:${port}`;
  writeFileSync(seed, JSON.stringify(old));
  execFileSync('go', ['build', '-o', program, './cmd/stellwerk'], { cwd: root });
  let server: ChildProcess | null = null;
  const stop = async () => {
    if (!server || server.exitCode !== null) return;
    const gone = once(server, 'exit');
    server.kill();
    await gone;
  };
  const start = async () => {
    await stop();
    server = spawn(
      program,
      ['-addr', `127.0.0.1:${port}`, '-data', join(folder, 'project.json'), '-cache-dir', folder, '-seed', seed],
      { stdio: 'ignore' },
    );
    for (;;) {
      assert.equal(server.exitCode, null, 'the server stopped');
      if (await fetch(base).catch(() => null)) return;
      // Another process: there is nothing here to await until it listens.
      await setTimeout(20);
    }
  };
  t.after(async () => {
    await stop();
    rmSync(folder, { recursive: true });
  });
  await start();
  return { start, backend: httpBackend((input, init) => fetch(`${base}${String(input)}`, init)) };
}

/** What this browser keeps, and a window over it. */
function browser(backend: ReturnType<typeof httpBackend>) {
  const records = new Map<string, unknown>(),
    journals = new Map<string, KeptJournal>();
  const read = async <Kept>(key: string) => structuredClone((records.get(key) as Kept | undefined) ?? null);
  const keep = async (key: string, record: unknown) => void records.set(key, structuredClone(record));
  const desks = createDeskHolder(backend, () => () => {});
  return async () => {
    const racks = createRacks(
      backend,
      {
        read: rack => read<KeptHistory>(`rack ${rack}`),
        keep: (rack, history) => keep(`rack ${rack}`, history),
      },
      {
        store: desks,
        histories: { read: id => read<DeskHistory>(id), keep },
        deletedRacks: async () => new Set(),
        setDeleted: async () => {},
        steps: {
          journals: {
            read: async () => structuredClone(journals),
            keep: async (id, journal) => void journals.set(id, structuredClone(journal)),
          },
          deletions: { read: () => read<KeptDeletions>('deletions'), keep: kept => keep('deletions', kept) },
        },
      },
    );
    assert.equal(await racks.take(null), true);
    // The desk is looked for behind the rack.
    while (!racks.deskSought()) await setImmediate();
    return racks;
  };
}
const rackOf = (racks: Racks) => racks.state().snapshot!.project;
/** The monitor, the cables of the rack, and how many the desk has. */
const seen = (racks: Racks) => ({
  monitor: rackOf(racks).instances.find(({ id }) => id === 'mon')?.status ?? null,
  cables: rackOf(racks).patch.connections.map(({ id, color }) => `${id} ${color}`),
  onDesk: racks.desk()?.desk.cables.length ?? 0,
});

/** What "Use the speakers" does. */
function useSpeakers(racks: Racks) {
  const step = speakerStep(rackOf(racks), ['mon'], { thing: 'rack', cables: [] }, () => crypto.randomUUID())!;
  return racks.changeTogether({
    desk: { ownOf: 'rack' },
    title: 'Used the speakers instead of the stereo monitor',
    ops: [{ put: { thing: deskOfOne('rack').things[0]! } }, ...step.ops],
    members: ['rack'],
    racks: [{ id: 'rack', change: step.rack, arrived: [] }],
  });
}

const recolor =
  (color: string) =>
  (project: Project): Project => ({
    ...project,
    patch: { ...project.patch, connections: project.patch.connections.map(cable => ({ ...cable, color })) },
  });

test('“Use the speakers” is taken back and made again, and what was done before it after that', async t => {
  const { start, backend } = await core(t),
    open = browser(backend),
    first = await open();
  assert.equal(await first.commit(recolor('#ff0000')), true);
  assert.equal(await useSpeakers(first), true);
  const used = { monitor: null, cables: [], onDesk: 1 };
  assert.deepEqual(seen(first), used);

  // Another day: what is stored is all there is, and the core takes it over as it is.
  await start();
  const racks = await open(),
    back = { monitor: 'off-rack', cables: ['c1 #ff0000'], onDesk: 0 };
  assert.equal(await racks.undo(), true, racks.state().error);
  assert.deepEqual(seen(racks), back);
  assert.equal(await racks.redo(), true, racks.state().error);
  assert.deepEqual(seen(racks), used);
  await start();
  assert.equal(await racks.undo(), true, racks.state().error);
  assert.deepEqual(seen(racks), back);
  assert.equal(await racks.undo(), true, racks.state().error);
  assert.deepEqual(seen(racks), { ...back, cables: ['c1 #e7bb68'] });
});

test('a desk of devices is kept by the core, and a rack put on it comes into view', async t => {
  const { backend } = await core(t),
    racks = await browser(backend)();
  assert.equal(await racks.takeDesk('mine'), true);
  const view = () => [racks.inView().rack, racks.desk()!.desk.things.map(thing => thing.id)];
  const gear = { id: 'octa', gear: 'elektron/octatrack-mkii', place: { x: 20, z: 0 } };
  assert.equal(await racks.changeDesk([{ put: { thing: gear } }], 'Added'), true, racks.state().error);
  assert.deepEqual(view(), [null, ['octa']]);
  assert.equal(await racks.undo(), true, racks.state().error);
  assert.deepEqual(view(), [null, []]);
  assert.equal(await racks.redo(), true, racks.state().error);
  assert.deepEqual(view(), [null, ['octa']]);

  const rack = deskOfOne('rack').things[0]!;
  assert.equal(await racks.changeDesk([{ put: { thing: rack } }], 'Put the rack on'), true, racks.state().error);
  assert.deepEqual(view(), ['rack', ['octa', 'rack']]);
  assert.deepEqual(
    rackOf(racks).instances.map(({ id }) => id),
    ['maths', 'mon'],
  );
  assert.equal(await racks.undo(), true, racks.state().error);
  assert.deepEqual(view(), [null, ['octa']]);
});
