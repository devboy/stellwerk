import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, DeskOp, Project } from '../../generated/contracts.ts';
import { BackendError } from '../../backend/errors.ts';
import type { KeptHistory } from '../historyStore.ts';
import type { HeldRack, Racks } from '../session.ts';
import type { DeskHistory } from './deskDocument.ts';
import type { Stacks } from './journal.ts';
import { tagsOfDesk } from '../../model/desk/cableTags.ts';
import { namesOnCable, tagCables } from '../../model/tags.ts';
import { createEdits } from '../edits/createEdits.ts';
import { openLastRack } from '../inView/lastRack.ts';
import { createRacks, type Deletions, type DeskKeeping } from './racks.ts';

const project = (name: string): Project => ({
  version: 1,
  name,
  definitions: [],
  instances: [],
  case: { name: 'Case', banks: [], rows: [], placements: [], sourceNotes: [], geometryConfidence: 'unmeasured' },
  patch: { connections: [], paths: [] },
});

/** Desks as the core keeps them, for the few operations these tests need, and what is kept beside them. */
function deskShelf(): DeskKeeping {
  const desks = new Map<string, Desk>(),
    records = new Map<string, unknown>();
  const revision = (desk: Desk) => JSON.stringify(desk);
  return {
    store: {
      desksNow: async () => ({
        desks: [...desks.values()].map(desk => ({ desk: structuredClone(desk), revision: revision(desk) })),
        damaged: [],
      }),
      async changeDesk({ desk: id, base, ops }) {
        const before = desks.get(id) ?? { format: 1, id, things: [], cables: [] };
        if (base !== (desks.has(id) ? revision(before) : '')) throw new BackendError({ kind: 'conflict', error: 'no' });
        const next = structuredClone(before),
          back: DeskOp[] = [];
        const wear = (id: string, on: readonly string[]) => {
          for (const cable of next.cables)
            cable.tags = [...(cable.tags ?? []).filter(tag => tag !== id), ...(on.includes(cable.id) ? [id] : [])];
        };
        for (const { put, takeAway, connect, style, tag, dropTag } of ops) {
          if (put) {
            next.things.push(put.thing);
            back.unshift({ takeAway: { thing: put.thing.id } });
          } else if (takeAway) {
            const thing = next.things.find(item => item.id === takeAway.thing)!;
            next.things = next.things.filter(item => item !== thing);
            const plugged = next.cables.filter(({ from, to }) => [from.thing, to.thing].includes(thing.id));
            next.cables = next.cables.filter(cable => !plugged.includes(cable));
            back.unshift({ put: { thing } }, ...plugged.map(cable => ({ connect: { cable } })));
          } else if (connect) {
            next.cables.push(connect.cable);
            back.unshift({ disconnect: { cable: connect.cable.id } });
          } else if (style) {
            const cable = next.cables.find(item => item.id === style.cable)!;
            back.unshift({ style: { cable: cable.id, color: cable.color } });
            cable.color = style.color;
          } else if (tag) {
            const { connectionIds, ...said } = tag.tag,
              was = tagsOfDesk(next).find(({ id }) => id === said.id);
            back.unshift(was ? { tag: { tag: was } } : { dropTag: { tag: said.id } });
            next.tags = [...(next.tags ?? []).filter(({ id }) => id !== said.id), said];
            wear(said.id, connectionIds);
          } else if (dropTag) {
            back.unshift({ tag: { tag: tagsOfDesk(next).find(({ id }) => id === dropTag.tag)! } });
            wear(dropTag.tag, []);
            next.tags = next.tags!.filter(({ id }) => id !== dropTag.tag);
          }
        }
        // As the core does: a desk left with a rack by itself is not kept, and is made anew by what takes that back.
        if (next.things.every(thing => thing.rack) && next.things.length < 2) {
          desks.delete(id);
          const anew = before.things.map(thing => ({ put: { thing } }));
          return { desk: { ...next, things: [] }, revision: '', back: anew };
        }
        desks.set(id, next);
        return { desk: structuredClone(next), revision: revision(next), back };
      },
    },
    deletedRacks: async () => new Set((records.get('deleted') as string[] | undefined) ?? []),
    setDeleted: async (racks, deleted) => {
      const now = new Set((records.get('deleted') as string[] | undefined) ?? []);
      for (const rack of racks) deleted ? now.add(rack) : now.delete(rack);
      records.set('deleted', [...now]);
    },
    deletions: {
      read: async () => (records.get('deletions') as Deletions | undefined) ?? null,
      keep: async deletions => void records.set('deletions', structuredClone(deletions)),
    },
    histories: {
      read: async id => (records.get(id) as DeskHistory | undefined) ?? null,
      keep: async (id, history) => void records.set(id, structuredClone(history)),
    },
    journal: id => ({
      read: async () => (records.get(`journal ${id}`) as Stacks | undefined) ?? null,
      keep: async stacks => void records.set(`journal ${id}`, structuredClone(stacks)),
    }),
  };
}

/** Several racks as a store keeps them, and their histories. */
function open(
  desks = deskShelf(),
  stored = new Map<string, { project: Project; revision: number }>(),
  kept = new Map<string | undefined, KeptHistory>(),
) {
  let loads = 0,
    offline = false;
  const lost = new Set<string>(),
    stalled = new Map<string, Promise<void>>(),
    /** How a save of the project of this name is answered. */
    faults = new Map<string, BackendError['kind']>();
  const at = (rack: string | undefined) => {
    const id = rack ?? 'rack';
    if (!stored.has(id)) stored.set(id, { project: project(`${id} 0`), revision: 0 });
    return stored.get(id)!;
  };
  const answer = (rack: string | undefined): HeldRack => ({
    project: structuredClone(at(rack).project),
    warnings: [],
    revision: `${at(rack).revision} ${at(rack).project.name}`,
  });
  const store: Racks = {
    async loadRack({ rack }) {
      await stalled.get(rack ?? 'rack');
      if (offline) throw new TypeError('offline');
      if (lost.has(rack ?? 'rack')) throw new BackendError({ kind: 'missing', error: 'It is gone.' });
      loads++;
      return answer(rack);
    },
    async saveRack({ rack, revision, project }) {
      if (revision !== answer(rack).revision) throw new BackendError({ kind: 'conflict', error: 'It has changed.' });
      const fault = faults.get(project.name);
      if (fault) throw new BackendError({ kind: fault, error: 'Not like that.' });
      stored.set(rack ?? 'rack', { project: structuredClone(project), revision: at(rack).revision + 1 });
      return answer(rack);
    },
    importModules: async () => answer(undefined),
    restatePassport: async () => {},
  };
  const racks = createRacks(
    store,
    {
      read: async rack => structuredClone(kept.get(rack) ?? null),
      keep: async (rack, history) => {
        kept.set(rack, structuredClone(history));
      },
    },
    desks,
  );
  return {
    racks,
    faults,
    loads: () => loads,
    cutOff: () => (offline = true),
    lose: (rack: string) => lost.add(rack),
    /** Holds back reading this rack until the function it gives is called. */
    stall(rack: string) {
      const { promise, resolve } = Promise.withResolvers<void>();
      stalled.set(rack, promise);
      return resolve;
    },
    name: (rack: string) => at(rack).project.name,
    rename: (name: string) => () => project(name),
    take: (id: string) => racks.take(id === 'rack' ? null : { rack: id }),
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

test('the desk comes into being with the first thing and is undone in turn with the rack, also after a reload', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  const first = open(desks, stored, kept);
  await first.take('rack');
  assert.equal(first.racks.desk(), null);
  await first.racks.commit(first.rename('a1'));
  const gear = { id: 'octa', gear: 'elektron/octatrack-mkii', place: { x: 500, z: 0 } };
  await first.racks.changeDesk([{ put: { thing: gear } }], 'Put the Octatrack MKII on the desk');
  await first.racks.commit(first.rename('a2'));
  const things = () => first.racks.desk()!.desk.things.map(thing => thing.gear ?? thing.rack);
  assert.deepEqual(things(), ['rack', 'elektron/octatrack-mkii']);

  const again = open(desks, stored, kept);
  await again.take('rack');
  await settled();
  const gearOn = () => again.racks.desk()!.desk.things.some(thing => thing.gear);
  await again.racks.undo();
  assert.deepEqual([again.name('rack'), gearOn()], ['a1', true]);
  await again.racks.undo();
  assert.deepEqual([again.name('rack'), gearOn()], ['a1', false]);
  assert.equal(again.racks.state().lastChange?.title, 'Put the Octatrack MKII on the desk');
  await again.racks.undo();
  assert.equal(again.name('rack'), 'rack 0');
  await again.racks.redo();
  await again.racks.redo();
  assert.deepEqual([again.name('rack'), gearOn()], ['a1', true]);
});

test('a rack taken off its desk in another window undoes on its own again', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  const here = open(desks, stored, kept);
  await here.take('rack');
  await here.racks.commit(here.rename('a1'));
  const gear = { id: 'octa', gear: 'elektron/octatrack-mkii', place: { x: 20, z: 0 } };
  await here.racks.changeDesk([{ put: { thing: gear } }], 'Put the Octatrack MKII on the desk');

  const there = open(desks, stored, kept);
  await there.take('rack');
  await settled();
  const rack = there.racks.desk()!.desk.things.find(thing => thing.rack)!;
  await there.racks.changeDesk([{ takeAway: { thing: rack.id } }], 'Took the rack off the desk');

  await here.racks.follow();
  assert.equal(here.racks.desk(), null);
  assert.equal(await here.racks.undo(), true);
  assert.equal(here.name('rack'), 'rack 0', 'the step of the rack, not the one of the desk that is gone');
});

test('what a lock has to judge is the rack’s next step, and nothing where the desk’s is next', async () => {
  const { racks, take, rename } = open();
  await take('rack');
  await racks.commit(rename('a1'));
  const gear = { id: 'octa', gear: 'elektron/octatrack-mkii', place: { x: 20, z: 0 } };
  await racks.changeDesk([{ put: { thing: gear } }], 'Put the Octatrack MKII on the desk');
  assert.deepEqual(await racks.upcoming('undo'), []);
  await racks.undo();
  const [next] = await racks.upcoming('undo');
  assert.deepEqual([next?.rack, next?.now.name, next?.then.name], ['rack', 'a1', 'rack 0']);
  assert.deepEqual(await racks.upcoming('redo'), []);
});

test('taking the last device off leaves no desk kept, and Undo brings it back, also after a reload', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  const first = open(desks, stored, kept);
  await first.take('rack');
  const gear = { id: 'octa', gear: 'elektron/octatrack-mkii', place: { x: 20, z: 0 } };
  await first.racks.changeDesk([{ put: { thing: gear } }], 'Put the Octatrack MKII on the desk');
  await first.racks.changeDesk([{ takeAway: { thing: 'octa' } }], 'Took the Octatrack MKII off the desk');
  assert.deepEqual((await desks.store.desksNow()).desks, []);

  const again = open(desks, stored, kept);
  await again.take('rack');
  await settled();
  await again.racks.undo();
  assert.deepEqual(
    (await desks.store.desksNow()).desks[0]?.desk.things.map(thing => thing.gear ?? thing.rack),
    ['rack', 'elektron/octatrack-mkii'],
  );
});

test('a desk from a file is one step: two racks, one of them not at hand, and the desk are taken back at once', async () => {
  const { racks, take, name, rename } = open();
  await take('rack');
  await take('b');
  await take('rack');
  await settled();
  const thing = (id: string) => ({ put: { thing: { id, rack: id, place: { x: 0, z: 0 } } } });
  const step = {
    desk: 'theirs',
    title: 'Took Night Shift from the file',
    ops: [thing('rack'), thing('b')],
    members: ['rack', 'b'],
    racks: [
      { id: 'rack', change: rename('new low end'), arrived: [] },
      { id: 'b', change: rename('new drums'), arrived: [] },
    ],
  };
  assert.equal(await racks.changeTogether(step), true);
  assert.deepEqual([name('rack'), name('b')], ['new low end', 'new drums']);
  await take('rack');
  await settled();
  assert.equal(await racks.undo(), true);
  await settled();
  assert.deepEqual([name('rack'), name('b'), racks.desk()?.desk.things.length ?? 0], ['rack 0', 'b 0', 0]);
});

const beside = (id: string): DeskOp => ({ put: { thing: { id: `thing-${id}`, rack: id, place: { x: 700, z: 0 } } } });

test('with a second rack on the desk, undo goes back in the order things were done, wherever one is', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  const first = open(desks, stored, kept);
  await first.take('rack');
  await first.racks.commit(first.rename('a1'));
  await first.racks.changeDesk([beside('b')], 'Put b on the desk');
  await first.take('b');
  await settled();
  await first.racks.commit(first.rename('b1'));
  await first.take('rack');
  await settled();
  await first.racks.commit(first.rename('a2'));

  const names = (racks: ReturnType<typeof open>) => [racks.name('rack'), racks.name('b')];
  await first.racks.undo();
  assert.deepEqual(names(first), ['a1', 'b1']);
  assert.equal(first.racks.others().get('b')?.name, 'b1', 'shown as it is, from the other rack');
  await first.racks.undo();
  assert.deepEqual(names(first), ['a1', 'b 0'], 'the step of the other rack, without going there');
  assert.equal(first.racks.others().get('b')?.name, 'b 0');
  assert.equal(first.racks.state().lastChange?.in, 'b');

  const again = open(desks, stored, kept);
  await again.take('rack');
  await settled();
  await again.racks.undo();
  assert.deepEqual(again.racks.desk()?.desk.things, [], 'the desk with the second rack is gone again');
  await again.racks.undo();
  assert.deepEqual(names(again), ['rack 0', 'b 0']);
  for (let step = 0; step < 4; step++) await again.racks.redo();
  assert.deepEqual(names(again), ['a2', 'b1']);
});

test('a lock judges the step of the rack it holds, also while another one is at hand', async () => {
  const { racks, take, rename } = open();
  await take('rack');
  await racks.changeDesk([beside('b')], 'Put b on the desk');
  await take('b');
  await settled();
  await racks.commit(rename('b1'));
  await take('rack');
  await settled();
  assert.deepEqual(
    (await racks.upcoming('undo')).map(({ rack, then }) => [rack, then.name]),
    [['b', 'b 0']],
  );
});

test('a step of a rack that was changed elsewhere is past, and what came before it can still be taken back', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  const here = open(desks, stored, kept);
  await here.take('rack');
  await here.racks.commit(here.rename('a1'));
  await here.racks.changeDesk([beside('b')], 'Put b on the desk');
  await here.take('b');
  await settled();
  await here.racks.commit(here.rename('b1'));
  await here.take('rack');
  await settled();
  stored.set('b', { project: project('theirs'), revision: 9 });

  await here.racks.follow();
  assert.equal(await here.racks.undo(), true);
  assert.equal(here.name('b'), 'theirs', 'left as it is');
  assert.deepEqual(here.racks.desk()?.desk.things, []);
});

test('a rack taken off a desk gets another one, and the desk it left stays as it is', async () => {
  const { racks, take } = open();
  const gear = (id: string): DeskOp[] => [{ put: { thing: { id, gear: 'x/y', place: { x: 9, z: 0 } } } }];
  const onDesk = () => racks.desk()!.desk.things.map(thing => thing.rack ?? thing.id);
  await take('rack');
  await racks.changeDesk(gear('one'), 'gear');
  await racks.changeDesk([{ put: { thing: { id: 't-b', rack: 'b', place: { x: -9, z: 0 } } } }], 'rack b');
  await take('b');
  await settled();
  await racks.changeDesk([{ takeAway: { thing: 'rack' } }], 'took it off');
  await take('rack');
  await settled();
  assert.equal(racks.desk(), null);
  await racks.changeDesk(gear('two'), 'gear for the rack alone');
  assert.equal(racks.desk()!.desk.id, 'on-rack-2');
  assert.deepEqual(onDesk(), ['rack', 'two']);
  await take('b');
  await settled();
  assert.deepEqual(onDesk(), ['one', 'b']);
});

test('a deletion is undone and redone before anything older, also after a reload', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  const gone = async () => [...(await desks.deletedRacks())];
  const first = open(desks, stored, kept);
  await first.take('rack');
  await first.racks.changeDesk([beside('b')], 'Put b on the desk');
  await first.racks.commit(first.rename('a1'));
  await desks.setDeleted(['b'], true);
  first.racks.deleted(['b']);
  assert.deepEqual(await first.racks.upcoming('undo'), []);

  const again = open(desks, stored, kept);
  await again.take('rack');
  await settled();
  await again.racks.undo();
  assert.deepEqual([await gone(), again.name('rack')], [[], 'a1']);
  const third = open(desks, stored, kept);
  await third.take('rack');
  await settled();
  await third.racks.redo();
  assert.deepEqual(await gone(), ['b']);
  await third.racks.undo();
  assert.deepEqual(await gone(), [], 'delete, undo, redo, undo: it goes and comes as often as asked');
  await third.racks.redo();
  await third.racks.undo();
  await third.racks.undo();
  assert.deepEqual([await gone(), third.name('rack')], [[], 'rack 0'], 'then the steps before it');
  await desks.setDeleted(['b'], true);
  third.racks.deleted(['b']);
  await third.racks.commit(third.rename('a2'));
  await third.racks.undo();
  assert.deepEqual([await gone(), third.name('rack')], [['b'], 'rack 0'], 'anything done since comes first');
});

test('taking another rack of the desk to hand never leaves the desk, not even the first time after a load', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  const before = open(desks, stored, kept);
  await before.take('rack');
  await before.racks.changeDesk([beside('b')], 'Put b on the desk');
  const { racks, take } = open(desks, stored, kept);
  await take('rack');
  await settled();
  const seen: number[] = [];
  const unheard = racks.subscribe(() => seen.push(racks.desk()?.desk.things.length ?? 0));
  await take('b');
  await settled();
  unheard();
  assert.ok(seen.length > 0);
  assert.deepEqual(
    seen.filter(things => things !== 2),
    [],
  );
});

test('tagging a cable of the rack and one of the desk is one step, taken back and made again as one', async () => {
  const stored = new Map([
    [
      'rack',
      {
        project: {
          ...project('rack 0'),
          patch: {
            connections: [{ id: 'r', from: { instanceId: 'a', portId: 'out' }, to: { instanceId: 'b', portId: 'in' } }],
            paths: [],
          },
        },
        revision: 0,
      },
    ],
  ]);
  const { racks, take } = open(deskShelf(), stored);
  await take('rack');
  const place = { x: 0, z: 0 },
    end = (port: string) => ({ thing: 'box', port });
  await racks.changeDesk(
    [
      { put: { thing: { id: 'box', gear: 'maker/box', place } } },
      { connect: { cable: { id: 'd', from: end('out'), to: end('in') } } },
    ],
    'Added a box',
  );
  const labels = () => [
    namesOnCable(racks.state().snapshot!.project, 'r'),
    tagsOfDesk(racks.desk()!.desk).map(({ label, connectionIds }) => [label, connectionIds]),
  ];
  const both = [['Gate'], [['Gate', ['d']]]],
    none = [[], []];
  assert.equal(await racks.changeTags(now => tagCables(now, ['r', 'd'], ['Gate'])), true);
  assert.deepEqual(labels(), both);
  assert.equal(racks.state().lastChange?.title, 'Tagged 2 cables Gate');
  assert.equal(await racks.undo(), true);
  assert.deepEqual(labels(), none);
  assert.equal(await racks.redo(), true);
  assert.deepEqual(labels(), both);

  // Two changes sent off at once are made one after the other, on what the first one left.
  await Promise.all([
    racks.changeTags(now => tagCables(now, ['d'], ['Low'])),
    racks.changeTags(now => tagCables(now, ['r'], ['High'])),
  ]);
  assert.equal(racks.desk()!.desk.things.length, 2);
  await racks.undo();
  await racks.undo();
  assert.deepEqual(labels(), both);
});

const gearOnly = (id: string): DeskOp[] => [{ put: { thing: { id, gear: 'x/y', place: { x: 9, z: 0 } } } }];
const standing = (racks: ReturnType<typeof open>['racks']) =>
  racks.desk()?.desk.things.map(thing => thing.rack ?? thing.id) ?? null;

test('a last rack that is gone at the start gives way to the first one, with its desk', async t => {
  const desks = deskShelf();
  const before = open(desks);
  await before.take('rack');
  await before.racks.changeDesk(gearOnly('box'), 'gear');
  const { racks, shown, lose } = open(desks);
  lose('b');
  const storage = { getItem: () => JSON.stringify({ rack: 'b' }) };
  Object.assign(globalThis, { window: { sessionStorage: storage } });
  t.after(() => void delete (globalThis as { window?: unknown }).window);
  assert.equal(await openLastRack(racks.take), true);
  await settled();
  assert.deepEqual([shown(), racks.state().document, standing(racks)], ['rack 0', null, ['rack', 'box']]);
});

test('of two racks taken one after the other only the last is in view, with its desk', async () => {
  const desks = deskShelf();
  const before = open(desks);
  for (const id of ['b', 'c']) {
    await before.take(id);
    await before.racks.changeDesk(gearOnly(`of-${id}`), 'gear');
  }
  const { racks, take, shown } = open(desks);
  await take('rack');
  await Promise.all([take('b'), take('c')]);
  await settled();
  assert.deepEqual([shown(), standing(racks), [...racks.others()]], ['c 0', ['c', 'of-c'], []]);
  assert.equal(racks.state().busy, false);
});

test('a rack another window puts on a desk is shown on it, with what else stands there', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>();
  const here = open(desks, stored);
  await here.take('rack');
  await settled();
  assert.equal(here.racks.desk(), null);
  const there = open(desks, stored);
  await there.take('rack');
  await there.racks.changeDesk([beside('b')], 'Put b on the desk');

  await here.racks.follow();
  assert.deepEqual(standing(here.racks), ['rack', 'b']);
  assert.equal(here.racks.others().get('b')?.name, 'b 0');
});

test('until its desk has been looked for a rack says so, and a change made meanwhile lands on that desk', async () => {
  const desks = deskShelf();
  const gear = gearOnly('box')[0]!;
  await desks.store.changeDesk({
    id: 'seed',
    desk: 'theirs',
    base: '',
    ops: [{ put: { thing: { id: 'rack', rack: 'rack', place: { x: 0, z: 0 } } } }, gear],
  });
  const { promise, resolve: find } = Promise.withResolvers<void>(),
    { desksNow } = desks.store;
  let looks = 0;
  desks.store.desksNow = async () => {
    if (!looks++) await promise;
    return desksNow();
  };
  const { racks, take } = open(desks);
  await take('rack');
  await settled();
  assert.deepEqual([racks.deskSought(), racks.desk()], [false, null]);
  assert.equal(await racks.changeDesk(gearOnly('second'), 'more gear'), true);
  assert.equal(racks.desk()?.desk.id, 'theirs');
  find();
  await settled();
  assert.equal(racks.deskSought(), true);
  assert.deepEqual(standing(racks), ['rack', 'box', 'second']);
  assert.equal((await desksNow()).desks.length, 1);
});

test('the rack in view stays, with its desk, until the next one has been read', async () => {
  const desks = deskShelf();
  const before = open(desks);
  await before.take('rack');
  await before.racks.changeDesk([beside('b')], 'Put b on the desk');
  const { racks, take, shown, stall } = open(desks);
  await take('rack');
  await settled();
  const read = stall('c'),
    seen = () => [shown(), standing(racks), racks.others().get('b')?.name],
    here = ['rack 0', ['rack', 'b'], 'b 0'];
  const taken = take('c');
  assert.equal(racks.state().busy, true);
  await settled();
  assert.deepEqual(seen(), here);
  read();
  await taken;
  await settled();
  assert.deepEqual([shown(), racks.desk(), racks.others().size], ['c 0', null, 0]);
});

const dropped = (past: string) => `That step cannot be ${past} any more, so it was dropped: Not like that.`;

test('a step a rule refuses is said once and goes, also from the history kept for another window', async () => {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    kept = new Map<string | undefined, KeptHistory>();
  const first = open(desks, stored, kept);
  await first.take('rack');
  for (const name of ['a1', 'a2', 'a3']) await first.racks.commit(first.rename(name));

  const again = open(desks, stored, kept);
  await again.take('rack');
  again.faults.set('a2', 'invalid');
  assert.equal(await again.racks.undo(), false);
  assert.deepEqual([again.name('rack'), again.racks.state().error], ['a3', dropped('undone')]);
  assert.deepEqual(
    kept.get(undefined)!.past.map(({ name }) => name),
    ['rack 0', 'a1'],
  );
  assert.equal(await again.racks.undo(), true);
  assert.equal(again.name('rack'), 'a1');

  again.faults.set('a3', 'invalid');
  assert.equal(await again.racks.redo(), false);
  assert.deepEqual([again.name('rack'), again.racks.state().error], ['a1', dropped('redone')]);
  assert.equal(await again.racks.redo(), false, 'nothing is left to make again');
});

test('a step of rack and desk that a rule refuses leaves both as they are, and the one below is next', async () => {
  const { racks, take, rename, name, faults } = open();
  await take('rack');
  const box = (id: string, x: number) => [{ put: { thing: { id, gear: 'maker/box', place: { x, z: 0 } } } }];
  const boxes = () => racks.desk()!.desk.things.flatMap(thing => (thing.gear ? [thing.id] : []));
  await racks.changeBoth(rename('a1'), box('one', 500), 'Put a box on the desk');
  await racks.changeBoth(rename('a2'), box('two', 900), 'Put another box on the desk');
  faults.set('a1', 'invalid');
  // The desk is taken back first, and comes again when the rack cannot follow.
  assert.equal(await racks.undo(), false);
  assert.deepEqual([name('rack'), boxes(), racks.state().error], ['a2', ['one', 'two'], dropped('undone')]);
  assert.equal(await racks.undo(), true, racks.state().error);
  assert.deepEqual([name('rack'), boxes()], ['rack 0', ['two']]);
});

test('a step of the desk that a rule refuses is said once and goes', async () => {
  const desks = deskShelf(),
    { changeDesk } = desks.store;
  let ruled = false;
  desks.store.changeDesk = async change => {
    if (ruled) throw new BackendError({ kind: 'invalid', error: 'Not like that.' });
    return changeDesk(change);
  };
  const { racks, take } = open(desks);
  await take('rack');
  for (const [id, x] of [
    ['one', 500],
    ['two', 900],
  ] as const)
    await racks.changeDesk([{ put: { thing: { id, gear: 'maker/box', place: { x, z: 0 } } } }], `Put ${id} there`);
  const boxes = () => racks.desk()!.desk.things.flatMap(thing => (thing.gear ? [thing.id] : []));
  ruled = true;
  assert.equal(await racks.undo(), false);
  assert.deepEqual([boxes(), racks.state().error], [['one', 'two'], dropped('undone')]);
  ruled = false;
  // Further back is the step that put the first one there; the second one stays.
  assert.equal(await racks.undo(), true, racks.state().error);
  assert.deepEqual(boxes(), ['two']);
});

test('a step that fails for a passing reason is still the next one afterwards', async () => {
  for (const kind of ['locked', 'storage', 'missing', 'conflict'] as const) {
    const { racks, take, rename, name, faults } = open();
    await take('rack');
    await racks.commit(rename('a1'));
    await racks.commit(rename('a2'));
    faults.set('a1', kind);
    assert.equal(await racks.undo(), false);
    faults.clear();
    racks.discardRecovery();
    assert.equal(await racks.undo(), true, kind);
    assert.equal(name('rack'), 'a1', kind);
  }
});

const box = (id: string): DeskOp[] => [{ put: { thing: { id, gear: 'maker/box', place: { x: 500, z: 0 } } } }];
const putRack = (id: string): DeskOp[] => [{ put: { thing: { id, rack: id, place: { x: -500, z: 0 } } } }];
const kept = async (desks: DeskKeeping) =>
  (await desks.store.desksNow()).desks.map(({ desk }) => desk.things.map(thing => thing.rack ?? thing.id));
/** A window with what a browser keeps for all of its windows. */
function shared() {
  const desks = deskShelf(),
    stored = new Map<string, { project: Project; revision: number }>(),
    histories = new Map<string | undefined, KeptHistory>();
  return { desks, window: () => open(desks, stored, histories) };
}
const seen = ({ racks }: ReturnType<typeof open>) => [racks.inView().rack, racks.inView().desk, standing(racks)];

test('a desk nobody has stored is edited, survives a reload and is never listed', async () => {
  const { desks, window } = shared();
  const first = window(),
    { racks } = first;
  assert.equal(await racks.takeDesk('mine'), true);
  assert.deepEqual(seen(first), [null, 'mine', []]);
  assert.deepEqual([racks.state().snapshot, racks.state().busy, racks.deskSought()], [null, false, true]);
  assert.equal(await racks.commit(first.rename('a1')), false, 'there is no rack to change');

  const busy: boolean[] = [];
  const unheard = racks.subscribe(() => busy.push(racks.state().busy));
  assert.equal(await racks.changeDesk(box('one'), 'Added a box'), true);
  unheard();
  assert.ok(busy.includes(true), 'the next edit waits for the desk to be saved');
  assert.equal(racks.state().busy, false);
  assert.equal(racks.state().lastChange?.title, 'Added a box');
  assert.equal(await racks.undo(), true);
  assert.deepEqual([seen(first), await kept(desks)], [[null, 'mine', []], []]);
  await racks.reload();
  assert.deepEqual(seen(first), [null, 'mine', []], 'not left for being unstored');
  await racks.follow();
  assert.deepEqual(seen(first), [null, 'mine', []]);
  assert.equal(await racks.redo(), true);
  assert.deepEqual(standing(racks), ['one']);
  assert.equal(await racks.undo(), true);

  const again = window();
  await again.racks.takeDesk('mine');
  assert.equal(await again.racks.redo(), true);
  assert.deepEqual(standing(again.racks), ['one']);
  await again.racks.undo();
  await again.take('rack');
  await settled();
  assert.deepEqual([seen(again), await kept(desks)], [['rack', null, null], []]);
});

test('on a desk by itself nothing is made again after something new, whatever the desk still holds', async () => {
  const { desks, window } = shared();
  const { racks } = window();
  await racks.takeDesk('mine');
  await racks.changeDesk(box('one'), 'Added a box');
  await racks.undo();
  // As the journal is after something new: it has nothing left to make again.
  await desks.journal('mine').keep({ undo: [], redo: [], recorded: true });
  assert.equal(await racks.redo(), false);
  assert.deepEqual(standing(racks), []);
});

test('opening a desk takes a rack of it to hand, one that is there', async () => {
  const { desks, window } = shared();
  const before = window();
  await before.take('rack');
  await before.racks.changeDesk([...putRack('b'), ...box('one')], 'Put b and a box there');

  const first = window();
  assert.equal(await first.racks.takeDesk('on-rack'), true);
  assert.deepEqual(seen(first), ['rack', 'on-rack', ['rack', 'b', 'one']]);
  assert.equal(first.shown(), 'rack 0');

  await desks.setDeleted(['rack'], true);
  const second = window();
  await second.racks.takeDesk('on-rack');
  assert.deepEqual([second.racks.inView().rack, second.shown()], ['b', 'b 0']);
  await desks.setDeleted(['b'], true);
  const third = window();
  await third.racks.takeDesk('on-rack');
  assert.deepEqual(seen(third), [null, 'on-rack', ['rack', 'b', 'one']]);
});

test('with its last rack deleted the desk stays, and Undo brings the rack back into view', async () => {
  const { desks, window } = shared();
  const here = window(),
    { racks } = here;
  await here.take('rack');
  await racks.changeDesk(box('one'), 'Added a box');
  await desks.setDeleted(['rack'], true);
  racks.deleted(['rack']);
  await settled();
  assert.deepEqual([seen(here), racks.state().snapshot], [[null, 'on-rack', ['rack', 'one']], null]);
  assert.equal(await racks.undo(), true);
  assert.deepEqual([seen(here), here.shown()], [['rack', 'on-rack', ['rack', 'one']], 'rack 0']);
  assert.equal(await racks.redo(), true);
  assert.deepEqual(seen(here), [null, 'on-rack', ['rack', 'one']]);
  assert.equal(await racks.undo(), true);
  assert.equal(racks.inView().rack, 'rack');
});

/** Deletes racks as the list of racks does it. */
async function remove(desks: DeskKeeping, { racks }: ReturnType<typeof open>, ...ids: string[]) {
  await desks.setDeleted(ids, true);
  await racks.deleted(ids);
}

const wired = (id: string): DeskOp[] => [
  ...box(id),
  {
    connect: {
      cable: { id: `to-${id}`, from: { thing: 'rack', instance: 'm', port: 'out' }, to: { thing: id, port: 'in' } },
    },
  },
];

for (const inView of [true, false])
  for (const reloads of [false, true])
    test(`a deleted rack is back on its desk with its cable, ${inView ? 'in view' : 'with another desk in view'}${reloads ? ', also after reloads' : ''}`, async () => {
      for (const edits of [false, true])
        for (const back of ['undo here', 'brought back there'] as const) {
          const { desks, window } = shared();
          let here = window(),
            there = window();
          await here.take('rack');
          await here.racks.changeDesk(wired('one'), 'Added a box');
          await there.take('rack');
          await settled();
          if (!inView) for (const each of [here, there]) await each.take('b');
          await settled();
          const show = async (each: typeof here) => {
            if (inView) await each.racks.takeDesk('on-rack');
            else await each.take('b');
            await settled();
          };

          await remove(desks, here, 'rack');
          await there.racks.follow();
          assert.equal(there.racks.deletedElsewhere(), inView ? 'rack' : null);
          if (inView) for (const { racks } of [here, there]) assert.equal(racks.inView().rack, null);
          assert.deepEqual(
            [here, there].map(({ racks }) => racks.inView().desk),
            inView ? ['on-rack', 'on-rack'] : [null, null],
          );
          if (reloads) {
            there = window();
            await show(there);
          }
          if (edits) {
            await there.racks.takeDesk('on-rack');
            assert.equal(
              await there.racks.changeDesk(box('two'), 'Added another box'),
              true,
              there.racks.state().error,
            );
            await here.racks.follow();
          }
          if (reloads && !edits) {
            here = window();
            await show(here);
          }

          if (back === 'undo here') {
            assert.equal(await here.racks.undo(), true, here.racks.state().error);
            await there.racks.follow();
          } else {
            await desks.setDeleted(['rack'], false);
            await there.racks.broughtBack();
            await here.racks.follow();
          }
          await settled();
          const desk = (await desks.store.desksNow()).desks.find(({ desk }) => desk.id === 'on-rack')!.desk;
          assert.deepEqual([...(await desks.deletedRacks())], []);
          assert.deepEqual(
            [desk.things.map(({ id }) => id), desk.cables.map(({ id }) => id)],
            [['rack', 'one', ...(edits ? ['two'] : [])], ['to-one']],
          );
          if (inView) for (const each of [here, there]) assert.deepEqual(seen(each).slice(0, 2), ['rack', 'on-rack']);
          assert.equal(there.racks.deletedElsewhere(), null);
        }
    });

test('a deletion that was taken back in another way is not the next Undo any more', async () => {
  const { desks, window } = shared();
  const here = window();
  await here.take('rack');
  await here.racks.changeDesk(box('one'), 'Added a box');
  await here.racks.commit(here.rename('a1'));
  await remove(desks, here, 'rack');
  await desks.setDeleted(['rack'], false);
  await here.racks.broughtBack();
  await settled();
  assert.equal(await here.racks.undo(), true);
  assert.equal(here.name('rack'), 'rack 0');
});

test('a rack that goes again gives way to one that is there, not to another deleted one', async () => {
  const { desks, window } = shared();
  const here = window();
  await here.take('rack');
  await here.racks.changeDesk([...putRack('b'), ...putRack('c')], 'Put b and c on the desk');
  await desks.setDeleted(['b'], true);
  await remove(desks, here, 'rack');
  await here.racks.undo();
  await here.take('rack');
  await settled();
  assert.equal(await here.racks.redo(), true, here.racks.state().error);
  assert.equal(here.racks.inView().rack, 'c');
});

test('a tag that is changed while a rack is deleted stays on its cable', async () => {
  const { desks, window } = shared();
  const here = window(),
    { racks } = here;
  await here.take('rack');
  await racks.changeDesk(
    [
      ...wired('one'),
      { connect: { cable: { id: 'own', from: { thing: 'one', port: 'a' }, to: { thing: 'one', port: 'b' } } } },
    ],
    'Added a box',
  );
  await racks.changeTags(now => tagCables(now, ['to-one', 'own'], ['Gate']));
  await remove(desks, here, 'rack');
  const { id } = racks.desk()!.desk.tags![0]!;
  await racks.changeDesk([{ dropTag: { tag: id } }], 'Deleted the tag Gate');
  assert.deepEqual(
    tagsOfDesk(racks.desk()!.desk).map(tag => tag.connectionIds),
    [['to-one']],
  );
});

test('a deletion that cannot be undone in the list stays the next step', async () => {
  const { desks, window } = shared();
  const here = window(),
    { racks } = here;
  await here.take('rack');
  await racks.changeDesk(box('one'), 'Added a box');
  await remove(desks, here, 'rack');
  const real = desks.setDeleted;
  desks.setDeleted = async () => {
    throw new Error('full');
  };
  assert.equal(await racks.undo(), false);
  assert.equal(racks.state().error, 'full');
  desks.setDeleted = real;
  assert.equal(await racks.undo(), true);
  assert.deepEqual([...(await desks.deletedRacks())], []);
});

test('a desk that goes with its racks comes back with them, or stays if the list cannot be saved', async () => {
  const { desks, window } = shared();
  const here = window(),
    { racks } = here;
  await here.take('b');
  await racks.changeDesk(box('one'), 'Added a box');
  await here.take('rack');
  await settled();
  const real = desks.setDeleted;
  desks.setDeleted = async () => {
    throw new Error('full');
  };
  assert.equal(await racks.deleteDesk('on-b', ['b']), false);
  assert.equal(racks.state().error, 'full');
  assert.deepEqual(
    (await kept(desks)).map(things => things.sort()),
    [['b', 'one']],
  );
  desks.setDeleted = real;
  assert.equal(await racks.deleteDesk('on-b', ['b']), true);
  assert.deepEqual([await kept(desks), [...(await desks.deletedRacks())]], [[], ['b']]);
  assert.equal(await racks.undo(), true, racks.state().error);
  assert.deepEqual(
    [(await kept(desks)).map(things => things.sort()), [...(await desks.deletedRacks())]],
    [[['b', 'one']], []],
  );
});

test('a deletion kept by an older tab is still taken back, and what is kept here stays a list to it', async () => {
  const { desks, window } = shared();
  await desks.setDeleted(['b'], true);
  await desks.deletions.keep({ undo: ['b'] });
  const here = window(),
    { racks } = here;
  await here.take('rack');
  assert.equal(await racks.undo(), true);
  assert.deepEqual([...(await desks.deletedRacks())], []);
  await racks.changeDesk(box('one'), 'Added a box');
  await remove(desks, here, 'rack');
  const kept = (await desks.deletions.read())!;
  assert.deepEqual(kept.undo, ['rack']);
});

test('a desk deleted from the list, in view or not, is brought back by the next Undo', async () => {
  const { window } = shared();
  const here = window(),
    { racks } = here;
  await racks.takeDesk('mine');
  await racks.changeDesk(box('one'), 'Added a box');
  await here.take('rack');
  await settled();
  assert.equal(await racks.deleteDesk('mine'), true);
  assert.equal(await racks.undo(), true);
  await racks.takeDesk('mine');
  assert.deepEqual(standing(racks), ['one']);
  assert.equal(await racks.deleteDesk('mine'), true);
  assert.deepEqual(standing(racks), []);
  assert.equal(await racks.undo(), true);
  assert.deepEqual(standing(racks), ['one']);
});

test('a rack deleted in another window leaves its desk here, and comes back when that is undone there', async () => {
  const { desks, window } = shared();
  const here = window(),
    there = window();
  await here.take('rack');
  await here.racks.changeDesk(box('one'), 'Added a box');
  await there.take('b');
  await desks.setDeleted(['rack'], true);
  there.racks.deleted(['rack']);
  await here.racks.follow();
  assert.deepEqual(seen(here), [null, 'on-rack', ['rack', 'one']]);
  await there.racks.undo();
  await here.racks.follow();
  assert.deepEqual([seen(here), here.shown()], [['rack', 'on-rack', ['rack', 'one']], 'rack 0']);
});

test('a rack put on a desk by itself comes into view, and leaves the desk behind when that is undone', async () => {
  const { window } = shared();
  const here = window(),
    there = window(),
    { racks } = here;
  await racks.takeDesk('mine');
  await racks.changeDesk(box('one'), 'Added a box');
  await there.racks.takeDesk('mine');
  assert.equal(await racks.changeDesk(putRack('b'), 'Put b on the desk'), true);
  assert.deepEqual([seen(here), here.shown()], [['b', 'mine', ['one', 'b']], 'b 0']);
  await there.racks.follow();
  assert.deepEqual([seen(there), there.shown()], [['b', 'mine', ['one', 'b']], 'b 0']);

  assert.equal(await racks.undo(), true);
  assert.deepEqual([seen(here), racks.state().snapshot], [[null, 'mine', ['one']], null]);
  assert.equal(await racks.redo(), true);
  assert.deepEqual(seen(here), ['b', 'mine', ['one', 'b']]);
});

test('without a rack an edit is carried out on the desk, or says that there is no rack', async () => {
  const { desks, window } = shared();
  const { racks } = window();
  await racks.takeDesk('mine');
  const end = (port: string) => ({ thing: 'one', port });
  await racks.changeDesk(
    [...box('one'), { connect: { cable: { id: 'd', from: end('out'), to: end('in') } } }],
    'Added a box',
  );
  const edits = createEdits(racks, {
    library: { list: async () => [], load: async () => [] },
    gear: async () => [],
    deleted: desks.deletedRacks,
    names: rack => rack,
    mayChange: () => null,
    lock: () => null,
    footprints: async () => new Map(),
  });
  const cables = () => racks.desk()!.desk.cables;
  const colored = await edits.carryOut({ name: 'color_cable', params: { cables: ['d'], color: '#ff0000' } });
  assert.equal(colored.done, true, colored.done ? '' : colored.refused);
  assert.equal(cables()[0]!.color, '#ff0000');
  const read = await edits.carryOut({ name: 'read_desk', params: {} });
  assert.deepEqual(read.done && (read.value as { racks: unknown[] }).racks, []);
  assert.deepEqual(await edits.carryOut({ name: 'add_module', params: { module: 'maker/model' } }), {
    done: false,
    refused: 'There is no rack on this desk',
    why: 'rule',
  });
  const tagged = await edits.carryOut({ name: 'tag_cable', params: { cables: ['d'], tags: ['Gate'] } });
  assert.equal(tagged.done, true);
  assert.equal(await racks.changeTags(now => tagCables(now, ['d'], ['Low'])), true);
  assert.deepEqual(
    tagsOfDesk(racks.desk()!.desk).map(({ label, connectionIds }) => [label, connectionIds]),
    [
      ['Gate', ['d']],
      ['Low', ['d']],
    ],
  );
  assert.deepEqual(
    (await desks.store.desksNow()).desks[0]!.desk.tags?.map(({ label }) => label),
    ['Gate', 'Low'],
  );
});
