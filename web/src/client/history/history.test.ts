import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Desk, DeskOp, Project } from '../../generated/contracts.ts';
import { BackendError } from '../../backend/errors.ts';
import { createDeskDocument } from '../desk/deskDocument.ts';
import { deskShelf, open } from '../desk/openRacks.testdata.ts';
import type { KeptHistory } from '../historyStore.ts';
import { createPage } from '../session/page.ts';
import { createSession } from '../session.ts';
import { pageOfBefore } from './before.testdata.ts';

/** Lets what was started behind a rack finish. */
const settled = () => new Promise(done => setImmediate(done));
const device = (id: string): DeskOp[] => [{ put: { thing: { id, gear: 'maker/box', place: { x: 500, z: 0 } } } }];
const rackThing = (id: string): DeskOp[] => [{ put: { thing: { id, rack: id, place: { x: 700, z: 0 } } } }];

/** What one browser keeps, for all its windows. */
function browser(
  desks = new Map<string, Desk>(),
  records = new Map<string, unknown>(),
  stored = new Map<string, { project: Project; revision: number }>(),
  kept = new Map<string | undefined, KeptHistory>(),
) {
  const shelf = deskShelf(desks, records),
    window = () => open(shelf, stored, kept);
  return {
    shelf,
    records,
    window,
    /** A window that has just been opened on this rack or desk. */
    async at(id: string) {
      const opened = window();
      await (id.startsWith('desk/') ? opened.racks.takeDesk(id.slice('desk/'.length)) : opened.take(id));
      await settled();
      return opened;
    },
    seen: () => ({
      racks: Object.fromEntries([...stored].map(([id, { project }]) => [id, project.name])),
      desks: Object.fromEntries([...desks].map(([id, { things }]) => [id, things.map(thing => thing.id).sort()])),
      deleted: (records.get('deleted') as string[] | undefined) ?? [],
    }),
  };
}
type Seen = ReturnType<ReturnType<typeof browser>['seen']>;

/** Recorded with the code from before there was one list: what it kept, and what each of its undos then led to. */
type Recorded = {
  opens: string;
  kept: {
    desks: Desk[];
    records: Record<string, unknown>;
    racks: Record<string, { project: Project; revision: number }>;
    histories: [
      string | null,
      Omit<KeptHistory, 'titles' | 'arrived'> & { titles: ['past' | 'future', number, string][] },
    ][];
  };
  undone: (Seen & { upcoming: [string, string][]; last: string | null })[];
};
const recorded: Record<string, Recorded> = JSON.parse(
  readFileSync(new URL('./before.testdata.json', import.meta.url), 'utf8'),
);
const browserOf = ({ kept }: Recorded) =>
  browser(
    new Map(kept.desks.map(desk => [desk.id, desk])),
    new Map(Object.entries(kept.records)),
    new Map(Object.entries(kept.racks)),
    new Map(
      kept.histories.map(([rack, { titles, ...history }]) => [
        rack ?? undefined,
        { ...history, titles: new Map(titles.map(([way, index, title]) => [history[way][index]!, title])) },
      ]),
    ),
  );

for (const [name, before] of Object.entries(recorded))
  test(`kept by an earlier Stellwerk: ${name}, taken back in the same order and made again`, async () => {
    const { at, seen } = browserOf(before),
      { racks } = await at(before.opens),
      start = seen();
    for (const { upcoming, last, ...then } of before.undone) {
      assert.equal(await racks.undo(), true, racks.state().error);
      await settled();
      assert.deepEqual(seen(), then);
      assert.equal(racks.state().lastChange?.title ?? null, last);
      assert.deepEqual(
        (await racks.upcoming('undo')).map(({ rack, then }) => [rack, then.name]),
        upcoming,
      );
    }
    assert.equal(await racks.undo(), false);
    for (const _ of before.undone) {
      assert.equal(await racks.redo(), true, racks.state().error);
      await settled();
    }
    assert.deepEqual(seen(), start);
  });

/** Two racks and a device on one desk. */
async function studio() {
  const all = browser(),
    first = await all.at('rack');
  await first.racks.changeDesk([...rackThing('b'), ...device('one')], 'Put b and a device on the desk');
  await settled();
  /** Deletes racks as the list of racks does it. */
  const remove = async (window: Awaited<ReturnType<typeof all.at>>, ...racks: string[]) => {
    await all.shelf.setDeleted(racks, true);
    await window.racks.deleted(racks);
  };
  return { ...all, first, remove };
}

test('a deletion is taken back in its turn among the changes of racks and desk, also after a reload', async () => {
  const { at, seen, first, remove } = await studio();
  await first.racks.commit(first.rename('a1'));
  await remove(first, 'b');
  await first.racks.changeDesk(device('two'), 'Added a device');
  await first.racks.commit(first.rename('a2'));
  const states = [seen()];
  for (let window = first, left = 5; left; left--) {
    assert.equal(await window.racks.undo(), true, window.racks.state().error);
    states.push(seen());
    window = await at('rack');
  }
  assert.deepEqual(
    states.map(({ racks, desks, deleted }) => [racks.rack, desks['on-rack']?.length ?? 0, deleted]),
    [
      ['a2', 4, ['b']],
      ['a1', 4, ['b']],
      ['a1', 3, ['b']],
      ['a1', 3, []],
      ['rack 0', 3, []],
      ['rack 0', 0, []],
    ],
  );
  const again = await at('rack');
  for (const state of states.toReversed().slice(1)) {
    assert.equal(await again.racks.redo(), true, again.racks.state().error);
    await settled();
    assert.deepEqual(seen(), state);
  }
});

test('several deletions in a row are taken back one by one, wherever one is', async () => {
  const { at, seen, first, remove } = await studio();
  await remove(first, 'b');
  // The desk keeps the places of both.
  await remove(first, 'rack');
  assert.deepEqual(seen().desks, { 'on-rack': ['b', 'one', 'rack'] });
  const elsewhere = await at('c');
  assert.equal(await elsewhere.racks.undo(), true, elsewhere.racks.state().error);
  assert.deepEqual([seen().deleted, seen().desks['on-rack']], [['b'], ['b', 'one', 'rack']]);
  assert.equal(await elsewhere.racks.undo(), true);
  assert.deepEqual(seen().deleted, []);
  assert.equal(await elsewhere.racks.undo(), false, 'the rest is of the other desk');
  for (const deleted of [['b'], ['b', 'rack']]) {
    assert.equal(await elsewhere.racks.redo(), true);
    assert.deepEqual(seen().deleted, deleted);
  }
});

test('a deleted desk comes back after what was put there since is taken off', async () => {
  const { at, seen, first } = await studio();
  assert.notEqual(await first.racks.deleteDesk('on-rack', ['b', 'rack']), null);
  assert.deepEqual([seen().desks, seen().deleted], [{}, ['b', 'rack']]);
  const there = await at('desk/on-rack');
  await there.racks.changeDesk(device('two'), 'Added a device');
  const elsewhere = await at('c');
  assert.equal(await elsewhere.racks.undo(), false, 'its turn comes on the desk');
  await there.racks.takeDesk('on-rack');
  assert.equal(await there.racks.undo(), true);
  assert.deepEqual(seen().desks, {});
  assert.equal(await there.racks.undo(), true, there.racks.state().error);
  assert.deepEqual([seen().desks['on-rack'], seen().deleted], [['b', 'one', 'rack'], []]);
});

test('racks deleted here are the next Undo here, whatever another window did since; there its own change is', async () => {
  const { at, seen, first, remove } = await studio(),
    second = await at('rack');
  for (const window of [first, second]) {
    await remove(first, 'b');
    await second.racks.follow();
    await second.racks.changeDesk(device('two'), 'Added a device');
    await first.racks.follow();
    assert.equal(await window.racks.undo(), true, window.racks.state().error);
    assert.deepEqual(
      [seen().deleted, seen().desks['on-rack']!.includes('two')],
      window === first ? [[], true] : [['b'], false],
    );
    if (window === first) await first.racks.undo();
  }
});

test('something new on a desk leaves what can be made again on another one', async () => {
  const { at } = browser(),
    window = await at('rack');
  await window.racks.changeDesk(device('one'), 'Added a device');
  await window.racks.commit(window.rename('a1'));
  await window.racks.undo();
  await window.take('b');
  await settled();
  await window.racks.changeDesk(device('two'), 'Added a device');
  await window.racks.commit(window.rename('b1'));
  await window.racks.undo();
  await window.racks.changeDesk(device('three'), 'Added a device');
  assert.equal(await window.racks.redo(), false);
  await window.take('rack');
  await settled();
  assert.equal(await window.racks.redo(), true);
  assert.equal(window.name('rack'), 'a1');
});

test('a deletion of a rack that has been brought back otherwise is no step any more', async () => {
  const { shelf, seen, first, remove } = await studio();
  await first.racks.commit(first.rename('a1'));
  await remove(first, 'b');
  await shelf.setDeleted(['b'], false);
  assert.equal(await first.racks.undo(), true);
  assert.equal(seen().racks.rack, 'rack 0');
});

test('two windows take steps back in turn, each what is latest of both', async () => {
  const { at, seen, first, remove } = await studio(),
    second = await at('b');
  await first.racks.commit(first.rename('a1'));
  await second.racks.commit(second.rename('b1'));
  await second.racks.changeDesk(device('two'), 'Added a device');
  await first.racks.follow();
  await remove(first, 'c');
  const states: unknown[] = [];
  for (const window of [second, first, second, first]) {
    await window.racks.follow();
    assert.equal(await window.racks.undo(), true, window.racks.state().error);
    states.push([seen().racks.rack, seen().racks.b, seen().desks['on-rack']!.length, seen().deleted]);
  }
  assert.deepEqual(states, [
    ['a1', 'b1', 4, []],
    ['a1', 'b1', 3, []],
    ['a1', 'b 0', 3, []],
    ['rack 0', 'b 0', 3, []],
  ]);
});

test('a page of before and one of now take steps of the same desk in turn', async () => {
  const { at, seen, shelf, records, first, remove } = await studio();
  await first.racks.commit(first.rename('a1'));
  const page = createPage(),
    documents = new Map<string, ReturnType<typeof createSession> | ReturnType<typeof createDeskDocument>>();
  const document = async (id: string) => {
    let held = documents.get(id);
    if (!held) {
      held = id.startsWith('desk/')
        ? createDeskDocument(id.slice('desk/'.length), shelf.store, shelf.histories, page)
        : createSession(id === 'rack' ? undefined : id, first.store, first.histories, page);
      documents.set(id, held);
      await held.load();
    }
    await held.follow();
    return held;
  };
  const openBefore = () =>
    pageOfBefore('on-rack', 'rack', records, document, shelf.setDeleted, () => shelf.deletedRacks());
  const before = openBefore();
  const rackHere = (await document('rack')) as ReturnType<typeof createSession>;
  assert.equal(await before.make('rack', () => rackHere.commit(first.rename('a2'))), true);

  const now = await at('rack');
  await now.racks.commit(now.rename('a3'));
  assert.equal(await before.step('undo'), true);
  assert.equal(seen().racks.rack, 'a2');
  await now.racks.follow();
  assert.equal(await now.racks.undo(), true, now.racks.state().error);
  assert.equal(seen().racks.rack, 'a1');
  assert.equal(await before.step('redo'), true);
  await now.racks.follow();
  assert.equal(await now.racks.redo(), true, now.racks.state().error);
  assert.equal(seen().racks.rack, 'a3');

  // A desk deleted now with its racks is brought back by a page of before, and deleted again here.
  await now.racks.deleteDesk('on-rack', ['b', 'rack']);
  assert.deepEqual([seen().deleted, seen().desks], [['b', 'rack'], {}]);
  const later = openBefore();
  assert.equal(await later.step('undo'), true);
  assert.deepEqual([seen().deleted, seen().desks['on-rack']], [[], ['b', 'one', 'rack']]);
  const last = await at('rack');
  assert.equal(await last.racks.redo(), true, last.racks.state().error);
  assert.deepEqual([seen().deleted, seen().desks], [['b', 'rack'], {}]);
  assert.equal(await last.racks.undo(), true, last.racks.state().error);
  for (const rack of ['a2', 'a1', 'rack 0']) {
    assert.equal(await last.racks.undo(), true, last.racks.state().error);
    assert.equal(seen().racks.rack, rack);
  }
  assert.equal(await last.racks.undo(), true);
  assert.deepEqual(seen().desks, {});
});

test('a change by a page of before after a deletion is taken back before it', async () => {
  const { at, seen, records, first, remove } = await studio();
  await first.racks.deleteDesk('on-rack', ['b', 'rack']);
  // That page was open before the deletion, so it lists its step on top and leaves the deletion as it is.
  const desk = await at('desk/on-rack'),
    kept = structuredClone(records.get('deletions'));
  await desk.racks.changeDesk(device('two'), 'Added a device');
  const journal = records.get('journal on-rack') as { undo: { at?: number }[][] };
  delete journal.undo.at(-1)![0]!.at;
  records.set('deletions', kept);
  const now = await at('desk/on-rack');
  assert.equal(await now.racks.undo(), true, now.racks.state().error);
  assert.deepEqual([seen().desks, seen().deleted], [{}, ['b', 'rack']]);
  assert.equal(await now.racks.undo(), true, now.racks.state().error);
  assert.deepEqual([seen().desks['on-rack'], seen().deleted], [['b', 'one', 'rack'], []]);
});

test('what a page of before does on a new desk is taken back before what its rack did alone here', async () => {
  const { at, seen, records } = browser(),
    first = await at('rack');
  await first.racks.commit(first.rename('a1'));
  await first.racks.changeBoth(first.rename('a2'), device('one'), 'Moved a cable to the desk');
  // As that page lists it: without a time.
  const journal = records.get('journal on-rack') as { undo: { at?: number }[][] };
  delete journal.undo[0]![0]!.at;
  const again = await at('rack');
  assert.equal(await again.racks.undo(), true, again.racks.state().error);
  assert.deepEqual([seen().racks.rack, seen().desks], ['a1', {}]);
  assert.equal(await again.racks.undo(), true);
  assert.equal(seen().racks.rack, 'rack 0');
});

test('closed in the middle of taking back rack and desk, the step is refused once and what is older stays', async () => {
  const { at, seen, first } = await studio();
  await first.racks.commit(first.rename('a1'));
  await first.racks.changeBoth(first.rename('a2'), device('two'), 'Moved a cable to the desk');
  const save = first.store.saveRack;
  first.store.saveRack = () => new Promise(() => {});
  void first.racks.undo();
  await settled();
  first.store.saveRack = save;
  assert.deepEqual([seen().racks.rack, seen().desks['on-rack']], ['a2', ['b', 'one', 'rack']], 'half of it');

  const again = await at('rack');
  assert.equal(await again.racks.undo(), false);
  assert.equal(again.racks.state().error, 'the desk was changed elsewhere since, so nothing was changed');
  assert.deepEqual([seen().racks.rack, seen().desks['on-rack']], ['a2', ['b', 'one', 'rack']]);
  assert.equal(await again.racks.undo(), true, 'not stuck');
});

test('a deletion that cannot be taken back now stays the next step, and nothing of it is done', async () => {
  const { shelf, seen, first } = await studio();
  await first.racks.deleteDesk('on-rack', ['b', 'rack']);
  const deleted = seen(),
    { changeDesk } = shelf.store,
    { setDeleted } = shelf;
  shelf.store.changeDesk = async () => {
    throw new BackendError({ kind: 'storage', error: 'The disk is full.' });
  };
  assert.equal(await first.racks.undo(), false);
  assert.deepEqual([seen(), first.racks.state().error], [deleted, 'The disk is full.']);
  shelf.store.changeDesk = changeDesk;
  shelf.setDeleted = async () => {
    throw new Error('The list cannot be saved.');
  };
  assert.equal(await first.racks.undo(), false);
  assert.deepEqual([seen(), first.racks.state().error], [deleted, 'The list cannot be saved.']);
  shelf.setDeleted = setDeleted;
  assert.equal(await first.racks.undo(), true, first.racks.state().error);
  assert.deepEqual(seen().deleted, []);
});

test('a deletion a rule refuses to take back is said once and dropped, and the step below is next', async () => {
  const { shelf, seen, first, remove } = await studio();
  await first.racks.commit(first.rename('a1'));
  await first.racks.deleteDesk('on-rack', ['b', 'rack']);
  const deleted = seen(),
    { changeDesk } = shelf.store;
  shelf.store.changeDesk = async () => {
    throw new BackendError({ kind: 'invalid', error: 'Not like that.' });
  };
  assert.equal(await first.racks.undo(), false);
  assert.deepEqual(
    [seen(), first.racks.state().error],
    [deleted, 'That step cannot be undone any more, so it was dropped: Not like that.'],
  );
  shelf.store.changeDesk = changeDesk;
  await shelf.setDeleted(['rack', 'b'], false);
  await first.take('rack');
  await settled();
  assert.equal(await first.racks.undo(), true, first.racks.state().error);
  assert.equal(seen().racks.rack, 'rack 0');
});
