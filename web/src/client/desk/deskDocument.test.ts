import assert from 'node:assert/strict';
import test from 'node:test';
import { BackendError } from '../../backend/errors.ts';
import type { ChangedDesk, DeskChange, DeskOp } from '../../generated/contracts.ts';
import { createPage } from '../session/page.ts';
import { createDeskDocument } from './deskDocument.ts';
import { deskShelf, project } from './openRacks.testdata.ts';

const put = (id: string): DeskOp[] => [{ put: { thing: { id, gear: 'maker/box', place: { x: 0, z: 0 } } } }];

/** A desk over what a browser keeps, and ways to make the saving misbehave. `window` is one more page on it. */
async function opened() {
  const shelf = deskShelf(),
    { changeDesk } = shelf.store,
    sent: DeskChange[] = [],
    answers = new Map<string, ChangedDesk>();
  const faults: { save?: BackendError['kind'] | 'offline' | 'lose-answer' } = {};
  shelf.store.changeDesk = async change => {
    sent.push(change);
    // One that was made already is only answered again.
    const made = answers.get(change.id);
    if (made) return made;
    if (faults.save === 'lose-answer') {
      delete faults.save;
      answers.set(change.id, await changeDesk(change));
      throw new TypeError('connection lost');
    }
    if (faults.save === 'offline') throw new TypeError('offline');
    if (faults.save) throw new BackendError({ kind: faults.save, error: 'Not like that.' });
    return changeDesk(change);
  };
  const window = async () => {
    const page = createPage(),
      document = createDeskDocument('a', shelf.store, shelf.histories, page);
    assert.equal(await document.load(), true);
    return { page, document, things: () => document.state().desk.things.map(({ id }) => id) };
  };
  return { shelf, faults, sent, window, ...(await window()) };
}

test('a desk change and its undo and redo are saved, also after a reload', async () => {
  const { document, things, window } = await opened();
  assert.equal(await document.apply(put('one'), 'Put one'), true);
  assert.equal(await document.apply(put('two'), 'Put two'), true);
  assert.equal(await document.step('undo'), 'done');
  assert.deepEqual(things(), ['one']);
  const again = await window();
  assert.deepEqual([again.things(), again.document.has('undo'), again.document.has('redo')], [['one'], true, true]);
  assert.equal(await again.document.step('redo'), 'done');
  assert.deepEqual(again.things(), ['one', 'two']);
  assert.equal(await again.document.step('undo'), 'done');
  // The step that leaves it bare, and so not kept, can be taken back as well.
  assert.equal(await again.document.step('undo'), 'done');
  const bare = await window();
  assert.deepEqual([bare.things(), bare.document.revision()], [[], '']);
  assert.equal(await bare.document.step('redo'), 'done');
  assert.deepEqual(bare.things(), ['one']);
});

test('the steps of a desk are kept as they always were', async () => {
  const { document, shelf } = await opened();
  await document.apply(put('one'), 'Put one');
  await document.apply(put('two'), 'Put two');
  await document.step('undo');
  assert.deepEqual(await shelf.histories.read('a'), {
    etag: document.revision(),
    undo: [{ ops: [{ takeAway: { thing: 'one' } }], title: 'Put one' }],
    redo: [{ ops: put('two'), title: 'Put two' }],
  });
});

test('a desk keeps as many steps as a rack does', async () => {
  const { document, shelf } = await opened();
  for (let index = 0; index < 62; index++) await document.apply(put(`${index}`), `Put ${index}`);
  const { undo } = (await shelf.histories.read('a'))!;
  assert.deepEqual([undo.length, undo[0]!.title], [60, 'Put 2']);
});

test('what another window did to the desk is taken over with its steps, or with none if it kept none', async () => {
  const { document, things, window, shelf } = await opened();
  const other = await window();
  await other.document.apply(put('theirs'), 'Put theirs');
  await document.follow();
  assert.deepEqual([things(), document.has('undo')], [['theirs'], true]);
  shelf.histories.keep = async () => {};
  await other.document.apply(put('more'), 'Put more');
  await document.follow();
  assert.deepEqual([things(), document.has('undo')], [['theirs', 'more'], false]);
});

test('a desk that cannot be read says why, stays as it is and is not changed', async () => {
  const { document, things, page, shelf } = await opened();
  await document.apply(put('one'), 'Put one');
  shelf.store.desksNow = () => Promise.reject(new Error('No answer.'));
  assert.equal(await document.load(), false);
  assert.deepEqual([things(), page.state().error], [['one'], 'No answer.']);
  assert.equal(await document.obstacle(), 'The desk cannot be read.');
});

test('a desk change whose answer was lost is sent again as the same one, and counts once', async () => {
  const { document, things, faults, sent, page } = await opened();
  faults.save = 'lose-answer';
  assert.equal(await document.apply(put('one'), 'Put one'), true);
  assert.deepEqual([sent.length, sent[0]!.id === sent[1]!.id, things(), page.state().error], [2, true, ['one'], '']);
  assert.equal(await document.step('undo'), 'done');
  assert.deepEqual([things(), document.has('undo')], [[], false]);
});

test('a desk change made on an old state is not made: what is stored is shown with its steps, and one goes on', async () => {
  const { document, things, window, page } = await opened();
  await document.apply(put('one'), 'Put one');
  const other = await window();
  await other.document.apply(put('theirs'), 'Put theirs');
  assert.equal(await document.apply(put('mine'), 'Put mine'), false);
  assert.deepEqual(
    [things(), page.state().error, page.state().recoveryDraft, document.state().busy],
    [['one', 'theirs'], 'The desk was changed elsewhere. Your change was not made.', null, false],
  );
  assert.equal(await document.apply(put('mine'), 'Put mine'), true);
  assert.equal(page.state().error, '', 'what was said is past');
  await document.step('undo');
  await document.step('undo');
  assert.deepEqual(things(), ['one'], 'the step of the other window is the one before');
});

test('a step of a desk against the rules says so and stays until it is let go', async () => {
  const { document, things, faults, shelf, page } = await opened();
  await document.apply(put('one'), 'Put one');
  await document.apply(put('two'), 'Put two');
  faults.save = 'invalid';
  assert.equal(await document.apply(put('three'), 'Put three'), false);
  assert.deepEqual(await document.step('undo'), { refused: 'Not like that.' });
  assert.deepEqual([things(), page.state().error, document.has('undo')], [['one', 'two'], 'Not like that.', true]);
  document.drop('undo');
  assert.deepEqual(
    (await shelf.histories.read('a'))!.undo.map(({ title }) => title),
    ['Put one'],
  );
  assert.equal(document.state().lastChange?.title, 'Put two', 'what was last said is still so');
});

test('a step of a desk that cannot be saved now is still there afterwards', async () => {
  const { document, things, faults, page } = await opened();
  await document.apply(put('one'), 'Put one');
  for (const [fault, why] of [
    ['storage', 'Not like that.'],
    ['locked', 'Not like that.'],
    ['offline', 'offline'],
  ] as const) {
    faults.save = fault;
    assert.equal(await document.step('undo'), 'failed');
    assert.deepEqual([things(), page.state().error, document.state().busy], [['one'], why, false]);
  }
  delete faults.save;
  assert.equal(await document.step('undo'), 'done');
});

test('the unsaved copy of a rack does not hold up its desk', async () => {
  const { document, page } = await opened();
  page.set({ recoveryDraft: project('unsaved') });
  assert.equal(await document.apply(put('one'), 'Put one'), true);
  assert.equal(page.state().recoveryDraft?.name, 'unsaved');
});

test('a second change of a desk while the first is saved is refused aloud', async () => {
  const { document, things, page } = await opened();
  const first = document.apply(put('one'), 'Put one'),
    second = document.apply(put('two'), 'Put two');
  assert.equal(document.state().busy, true);
  assert.deepEqual([await first, await second], [true, false]);
  assert.deepEqual(
    [things(), page.state().error, document.state().busy],
    [['one'], 'The desk was changed elsewhere. Your change was not made.', false],
  );
});

test('the last change of a desk is told with its title, whichever way it went', async () => {
  const { document } = await opened();
  const told = () => {
    const { how, title } = document.state().lastChange!;
    return [how, title];
  };
  await document.apply(put('one'), 'Put one');
  const { serial } = document.state().lastChange!;
  assert.deepEqual(told(), ['done', 'Put one']);
  await document.step('undo');
  assert.deepEqual(told(), ['undone', 'Put one']);
  await document.step('redo');
  assert.deepEqual(told(), ['redone', 'Put one']);
  assert.ok(document.state().lastChange!.serial > serial);
  await document.load();
  assert.deepEqual(told(), ['redone', 'Put one'], 'also when nothing new is read');
  document.dismissLastChange();
  assert.equal(document.state().lastChange, null);
});

test('a desk that was read before a change was made here is not brought back to that', async () => {
  const { document, things, window, shelf } = await opened();
  const other = await window();
  await other.document.apply(put('theirs'), 'Put theirs');
  const { read } = shelf.histories;
  let release = () => {},
    reads = 0;
  const slow = new Promise<void>(resolve => (release = resolve));
  shelf.histories.read = async id => {
    const kept = await read(id);
    if (++reads === 2) await slow;
    return kept;
  };
  // Told twice, as after coming back to the window and hearing of the save.
  const first = document.follow(),
    second = document.follow();
  await first;
  await document.apply(put('mine'), 'Put mine');
  release();
  await second;
  assert.deepEqual([things(), document.has('undo')], [['theirs', 'mine'], true]);
});

test('a desk that is read while a change of it is being saved keeps the step, so that Undo takes it back', async () => {
  const { document, things, shelf } = await opened();
  await document.apply(put('one'), 'Put one');
  const { desksNow, changeDesk } = shelf.store;
  let answer = () => {},
    read = () => {};
  const answered = new Promise<void>(resolve => (answer = resolve)),
    mayRead = new Promise<void>(resolve => (read = resolve));
  shelf.store.changeDesk = async change => {
    const made = await changeDesk(change);
    await answered;
    return made;
  };
  shelf.store.desksNow = async () => {
    await mayRead;
    return desksNow();
  };
  // Asked for before the change, the read brings what the change has stored, before the change has its answer.
  const followed = document.follow(),
    made = document.apply(put('two'), 'Put two');
  await new Promise(resolve => setTimeout(resolve));
  read();
  await followed;
  answer();
  assert.equal(await made, true);
  assert.deepEqual([things(), document.has('undo')], [['one', 'two'], true]);
  assert.equal(await document.step('undo'), 'done');
  assert.equal(await document.step('undo'), 'done', 'the step before it is still there as well');
});
