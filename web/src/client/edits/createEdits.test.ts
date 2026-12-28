import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, DeskOp, Project } from '../../generated/contracts.ts';
import type { Edit } from '../../model/edits/list.ts';
import { cable, patched } from '../../model/testProject.ts';
import type { Change } from '../session.ts';
import type { TogetherStep } from '../desk/racks.ts';
import { createEdits, type Racks, type Sources } from './createEdits.ts';

const RED = '#ff0000';
const color = (...cables: string[]): Edit => ({ name: 'color_cable', params: { cables, color: RED } });
const colorOf = (project: Project, id: string) => project.patch.connections.find(item => item.id === id)!.color;

/** A rack with cable c1, another one on its desk with cable c2, and a desk cable d1 between two devices. */
function fake() {
  const desk: Desk = {
    format: 1,
    id: 'on-rack',
    things: [
      { id: 'rack', rack: 'rack', place: { x: 0, z: 0 } },
      { id: 'other', rack: 'other', place: { x: 900, z: 0 } },
      { id: 'synth', gear: 'synth', place: { x: -900, z: 0 } },
    ],
    cables: [{ id: 'd1', from: { thing: 'synth', port: 'out' }, to: { thing: 'synth', port: 'in' } }],
  };
  const projects = new Map([
    ['rack', patched(cable('c1', 'a.out1', 'b.in1'))],
    ['other', patched(cable('c2', 'a.out1', 'b.in1'))],
  ]);
  const writes: { how: string; title?: string; ops?: DeskOp[]; racks: string[] }[] = [];
  const listeners = new Set<() => void>();
  let at = 'rack',
    busy = false,
    error = '',
    fails: string | null = null,
    others = new Map([['other', projects.get('other')!]]);
  const made = (id: string, change: Change) => {
    const before = projects.get(id)!,
      after = change(before);
    projects.set(id, after);
    if (id !== at) others = new Map([...others, [id, after]]);
    return after !== before;
  };
  const write = (how: string, changes: [string, Change][], ops?: DeskOp[], title?: string) => {
    if (fails !== null) {
      error = fails;
      return false;
    }
    const done = changes.every(([id, change]) => made(id, change));
    if (done) writes.push({ how, title, ops, racks: changes.map(([id]) => id) });
    return done;
  };
  const racks = {
    state: () => ({ document: { rack: at }, busy, error, snapshot: { project: projects.get(at)! } }),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    desk: () => ({ desk }),
    inView: () => ({ rack: at, desk: desk.id }),
    others: () => others,
    deskSought: () => true,
    commit: async (change: Change, _lead?: ReadonlySet<string>, named?: { title?: string }) =>
      write('commit', [[at, change]], undefined, named?.title),
    changeDesk: async (ops: DeskOp[], title: string) => write('changeDesk', [], ops, title),
    changeBoth: async (change: Change, ops: DeskOp[], title: string) => write('changeBoth', [[at, change]], ops, title),
    changeTogether: async ({ ops, title, racks: changed }: TogetherStep) =>
      write(
        'changeTogether',
        changed.map(({ id, change }) => [id, change]),
        ops,
        title,
      ),
  } as unknown as Racks;
  const rules: Pick<Sources, 'mayChange' | 'lock'> = { mayChange: () => null, lock: () => null };
  const sources: Sources = {
    library: { list: async () => [], load: async () => [] },
    gear: async () => [],
    deleted: async () => new Set(),
    stored: async () => new Map(),
    names: rack => `Rack ${rack}`,
    mayChange: () => rules.mayChange(),
    lock: () => rules.lock(),
    footprints: async () => new Map(),
  };
  return {
    sources,
    desk,
    edits: createEdits(racks, sources),
    writes,
    rules,
    project: (id: string) => projects.get(id)!,
    fail: (why: string) => (fails = why),
    open: (rack: string) => (at = rack),
    setBusy(value: boolean) {
      busy = value;
      listeners.forEach(listener => listener());
    },
  };
}
const later = () => new Promise(done => setImmediate(done));

test('a change of the rack at hand alone is one commit, worded as the app words it', async () => {
  const { edits, writes, project } = fake();
  const outcome = await edits.carryOut(color('c1'));
  assert.equal(outcome.done, true);
  assert.ok(outcome.done && outcome.said);
  assert.deepEqual(
    writes.map(({ how, racks }) => ({ how, racks })),
    [{ how: 'commit', racks: ['rack'] }],
  );
  assert.equal(colorOf(project('rack'), 'c1'), RED);
});

test('a title given for a rack change becomes its undo title', async () => {
  const { edits, writes } = fake();
  const outcome = await edits.carryOut(color('c1'), { title: 'Patched A to B' });
  assert.equal(writes[0]!.title, 'Patched A to B');
  assert.equal(outcome.done && outcome.said, 'Patched A to B');
});

test('a change goes where what it touches is, as one step', async () => {
  for (const [cables, how, racks] of [
    [['d1'], 'changeDesk', []],
    [['c1', 'd1'], 'changeBoth', ['rack']],
    [['c2'], 'changeTogether', ['other']],
    [['c1', 'c2', 'd1'], 'changeTogether', ['rack', 'other']],
  ] as const) {
    const { edits, writes, project } = fake();
    const outcome = await edits.carryOut(color(...cables));
    assert.equal(outcome.done, true, cables.join());
    assert.equal(writes.length, 1, cables.join());
    assert.equal(writes[0]!.how, how, cables.join());
    assert.deepEqual([...writes[0]!.racks].sort(), [...racks].sort());
    assert.equal(!!writes[0]!.ops?.length, cables.includes('d1' as never), cables.join());
    if (cables.includes('c2' as never)) assert.equal(colorOf(project('other'), 'c2'), RED);
  }
});

test('edits are made one at a time, in the order asked for, each on what the one before left', async () => {
  const { edits, writes, project } = fake();
  const outcomes = await Promise.all([
    edits.carryOut(color('c1')),
    edits.carryOut({ name: 'unplug_cable', params: { cables: ['c1'] } }),
    edits.carryOut(color('c1')),
  ]);
  assert.deepEqual(
    outcomes.map(({ done }) => done),
    [true, true, false],
  );
  assert.equal(writes.length, 2);
  assert.deepEqual(project('rack').patch.connections, []);
});

test('an edit waits while the rack is busy', async () => {
  const { edits, writes, setBusy } = fake();
  setBusy(true);
  const outcome = edits.carryOut(color('c1'));
  await later();
  assert.equal(writes.length, 0);
  setBusy(false);
  assert.equal((await outcome).done, true);
});

test('without permission nothing is written, while the desk can still be read', async () => {
  const { edits, writes, rules } = fake();
  rules.mayChange = () => ({ refused: 'Make it yours first', why: 'may-not' });
  assert.deepEqual(await edits.carryOut(color('c1')), {
    done: false,
    refused: 'Make it yours first',
    why: 'may-not',
  });
  const read = await edits.carryOut({ name: 'read_desk', params: {} });
  assert.ok(read.done && read.value);
  assert.equal(writes.length, 0);
});

test('the lock of a rack refuses every step that would change what it holds', async () => {
  for (const [rack, cables] of [
    ['rack', ['c1']],
    ['rack', ['c1', 'd1']],
    ['other', ['c2', 'd1']],
  ] as const) {
    const { edits, writes, rules } = fake();
    rules.lock = () => ({ rack, text: 'Locked here', allows: () => false });
    assert.deepEqual(await edits.carryOut(color(...cables)), {
      done: false,
      refused: 'Locked here',
      why: 'rack-locked',
    });
    assert.equal(writes.length, 0);
  }
});

test('the lock of one rack leaves the others free', async () => {
  const { edits, rules } = fake();
  rules.lock = () => ({ rack: 'other', text: 'Locked there', allows: () => false });
  assert.equal((await edits.carryOut(color('c1'))).done, true);
});

test('an edit asked for in one rack is not made once another is open', async () => {
  const { edits, writes, open, setBusy } = fake();
  setBusy(true);
  const outcome = edits.carryOut(color('c1'));
  open('other');
  setBusy(false);
  assert.deepEqual(await outcome, {
    done: false,
    refused: 'That change was not made, because Rack other is open now',
  });
  assert.equal(writes.length, 0);
});

test('nothing is done to another project than the one seen', async () => {
  const { edits, writes, project } = fake();
  const seen = project('rack');
  assert.equal((await edits.carryOut(color('c1'), { seen })).done, true);
  const outcome = await edits.carryOut({ name: 'unplug_cable', params: { cables: ['c1'] } }, { seen });
  assert.equal(!outcome.done && outcome.why, 'unchanged');
  assert.equal(writes.length, 1);
});

test('a change that changes nothing writes nothing, and a write that fails says what the app said', async () => {
  const { edits, writes, fail } = fake();
  await edits.carryOut(color('c1'));
  const same = await edits.carryOut(color('c1'));
  assert.equal(!same.done && same.why, 'unchanged');
  assert.equal(writes.length, 1);
  fail('The disk is full');
  assert.deepEqual(await edits.carryOut(color('d1')), { done: false, refused: 'The disk is full', why: 'failed' });
});

test('a rule refusal writes nothing and does not hold up what comes after', async () => {
  const { edits, writes } = fake();
  const refused = await edits.carryOut({ name: 'color_cable', params: { cables: ['c1'], color: 'red' } });
  assert.equal(!refused.done && refused.why, 'rule');
  assert.equal((await edits.carryOut(color('c1'))).done, true);
  assert.equal(writes.length, 1);
});

test('a title given for a change of another rack of the desk becomes its undo title', async () => {
  const { edits, writes } = fake();
  await edits.carryOut(color('c2'), { title: 'Patched A to B' });
  assert.deepEqual([writes[0]!.how, writes[0]!.title], ['changeTogether', 'Patched A to B']);
});

test('nothing is fetched that the edit does not look at', async () => {
  const { edits, sources, desk } = fake();
  const asked: string[] = [];
  // As when offline: what is asked for never comes, so an edit that waits for it never ends.
  const never = (what: string) => () => (asked.push(what), new Promise<never>(() => {}));
  Object.assign(sources, { gear: never('gear'), deleted: never('deleted') });
  sources.library.load = never('module');
  assert.equal(desk.things.length, 3);
  const jack = (instance: string, port: string) => ({ instance, jack: port });
  await edits.carryOut({ name: 'plug_cable', params: { from: jack('a', 'out2'), to: jack('b', 'in2') } });
  await edits.carryOut({ name: 'add_module', params: { module: 'def-a' } });
  await edits.carryOut(color('c1', 'd1'));
  await edits.carryOut({ name: 'unplug_cable', params: { cables: ['c1'] } });
  assert.deepEqual(asked, []);
});

test('the list of deleted racks is asked for once an edit reaches another rack', async () => {
  const { edits, sources } = fake();
  let asked = 0;
  sources.deleted = async () => (asked++, new Set());
  await edits.carryOut(color('c2'));
  assert.equal(asked, 1);
});
