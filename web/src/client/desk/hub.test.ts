import assert from 'node:assert/strict';
import test from 'node:test';
import { createHub, type HeldDocument } from './hub.ts';
import type { Taken } from '../history/history.ts';
import type { Way } from '../history/steps.ts';

/** A document that holds one word. Like a desk it keeps, of each step, what takes it back. */
function fake(id: string) {
  const past: string[] = [],
    future: string[] = [];
  let value = '';
  const document = {
    value: () => value,
    set(next: string) {
      past.push(value);
      future.length = 0;
      value = next;
      return Promise.resolve(true);
    },
    elsewhere(next: string) {
      value = next;
    },
    broken: false,
    name: () => id,
    has: (way: Way) => (way === 'undo' ? past : future).length > 0,
    revision: () => value,
    obstacle: async () => null,
    async step(way: Way): Promise<Taken> {
      if (document.broken) return 'failed';
      const [from, to] = way === 'undo' ? [past, future] : [future, past];
      to.push(value);
      value = from.pop()!;
      return 'done';
    },
    drop(way: Way) {
      (way === 'undo' ? past : future).pop();
    },
    load: async () => true,
    ready: () => true,
    busy: () => false,
    follow: async () => {},
    subscribe: () => () => {},
  } satisfies HeldDocument & Record<string, unknown>;
  return document;
}

async function desk() {
  const documents = new Map<string, ReturnType<typeof fake>>(),
    refusals: string[] = [];
  const at = (id: string) => documents.get(id) ?? documents.set(id, fake(id)).get(id)!;
  const trouble = { last: '' },
    deleted = new Set<string>();
  const hub = createHub({
    create: at,
    warm: 4,
    refuse: why => refusals.push(why),
    trouble: () => trouble.last,
    list: { deleted: async () => deleted, setDeleted: async () => {} },
  });
  hub.share('desk/1', ['desk/1', 'low', 'high']);
  await hub.take('low');
  const set = (id: string, value: string) => ({ id, make: (document: ReturnType<typeof fake>) => document.set(value) });
  const values = () => ['desk/1', 'low', 'high'].map(id => at(id).value());
  return { hub, at, set, values, refusals, trouble, deleted };
}

test('on a desk steps are taken back in the order they were made, whichever document is at hand', async () => {
  const { hub, set, values } = await desk();
  await hub.together([set('low', 'a')]);
  await hub.together([set('desk/1', 'moved')]);
  await hub.together([set('high', 'b')]);
  await hub.step('undo');
  assert.deepEqual(values(), ['moved', 'a', '']);
  await hub.take('high');
  await hub.step('undo');
  await hub.step('undo');
  assert.deepEqual(values(), ['', '', '']);
  await hub.step('redo');
  await hub.step('redo');
  assert.deepEqual(values(), ['moved', 'a', '']);
});

test('after something new nothing on the desk can be made again', async () => {
  const { hub, set, values } = await desk();
  await hub.together([set('low', 'a')]);
  await hub.together([set('high', 'b')]);
  await hub.step('undo');
  await hub.take('high');
  await hub.together([set('low', 'c')]);
  assert.equal(await hub.step('redo'), false);
  assert.deepEqual(values(), ['', 'c', '']);
});

test('a step of two parts is one step', async () => {
  const { hub, set, values } = await desk();
  await hub.together([set('high', 'newer'), set('desk/1', 'replugged')]);
  await hub.step('undo');
  assert.deepEqual(values(), ['', '', '']);
  await hub.step('redo');
  assert.deepEqual(values(), ['replugged', '', 'newer']);
});

test('nothing is taken back if one part cannot be saved, and it says why', async () => {
  const { hub, at, set, values, refusals } = await desk();
  await hub.together([set('high', 'newer'), set('desk/1', 'replugged')]);
  // The rack is taken back after the desk; its failure brings the desk's part back.
  at('high').broken = true;
  assert.equal(await hub.step('undo'), false);
  assert.deepEqual(values(), ['replugged', '', 'newer']);
  assert.deepEqual(refusals, ['high could not be saved, so nothing was changed']);
  at('high').broken = false;
  assert.equal(await hub.step('undo'), true);
});

test('a step of which one part was changed elsewhere is said once, and the next one goes further back', async () => {
  const { hub, at, set, values, refusals } = await desk();
  await hub.together([set('low', 'a')]);
  await hub.together([set('high', 'newer'), set('desk/1', 'replugged')]);
  at('high').elsewhere('theirs');
  assert.equal(await hub.step('undo'), false);
  assert.deepEqual(values(), ['replugged', 'a', 'theirs']);
  assert.deepEqual(refusals, ['high was changed elsewhere since, so nothing was changed']);
  assert.equal(await hub.step('undo'), true);
  assert.deepEqual(values(), ['replugged', '', 'theirs']);
});

test('a deleted rack is passed over without being saved, and is next again once it is back', async () => {
  const { hub, at, set, values, deleted } = await desk();
  await hub.together([set('low', 'a')]);
  await hub.together([set('high', 'b')]);
  deleted.add('high');
  at('high').broken = true;
  assert.equal(await hub.step('undo'), true);
  assert.deepEqual(values(), ['', '', 'b']);
  assert.equal(await hub.step('undo'), false);
  deleted.clear();
  at('high').broken = false;
  assert.equal(await hub.step('undo'), true);
  assert.deepEqual(values(), ['', '', '']);
});

test('a step of two parts with a deleted rack is refused once and leaves the older ones reachable', async () => {
  const { hub, set, values, refusals, deleted } = await desk();
  await hub.together([set('low', 'a')]);
  await hub.together([set('high', 'newer'), set('desk/1', 'replugged')]);
  deleted.add('high');
  assert.equal(await hub.step('undo'), false);
  assert.deepEqual(refusals, ['A rack of this step was deleted, so nothing was changed']);
  assert.equal(await hub.step('undo'), true);
  assert.deepEqual(values(), ['replugged', '', 'newer']);
});

test('a step whose second part cannot be made leaves nothing behind', async () => {
  const { hub, set, values, refusals, trouble } = await desk();
  const refused = {
    id: 'desk/1',
    make: async () => {
      trouble.last = 'no room on the desk';
      return false;
    },
  };
  assert.equal(await hub.together([set('high', 'newer'), refused]), false);
  assert.deepEqual(values(), ['', '', '']);
  assert.equal(await hub.step('redo'), false);
  assert.deepEqual(refusals, ['no room on the desk'], 'said again after the parts were taken back');
});
