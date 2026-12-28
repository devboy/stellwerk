import assert from 'node:assert/strict';
import test from 'node:test';
import type { Desk, DeskChange } from '../../generated/contracts.ts';
import { createDeskDocument } from '../desk/deskDocument.ts';
import { createPage } from '../session/page.ts';
import { createDeskHolder } from './deskHolder.ts';

const desk = (id: string, ...things: string[]): Desk => ({
  format: 1,
  id,
  things: things.map(thing => ({ id: thing, gear: thing, place: { x: 0, z: 0 } })),
  cables: [],
});

/** Desks as stored, each with a revision that names its things; a change puts things on one. */
function stored(...kept: Desk[]) {
  const disk = { desks: new Map(kept.map(item => [item.id, item])), damaged: [] as string[], reads: 0 };
  const news = { look: () => {} };
  const revision = (item: Desk) => item.things.map(({ id }) => id).join();
  const holder = createDeskHolder(
    {
      async loadDesks() {
        disk.reads++;
        const desks = [...disk.desks.values()].map(item => ({ desk: item, revision: revision(item) }));
        // Slower than a change, as a read of all desks may be.
        await new Promise(resolve => setImmediate(resolve));
        return { desks, damaged: [...disk.damaged] };
      },
      async changeDesk({ desk: id, base, ops }: DeskChange) {
        const before = disk.desks.get(id);
        if (base !== (before ? revision(before) : '')) throw new Error('The desk was changed elsewhere.');
        const next = desk(id);
        next.things = [...(before?.things ?? []), ...ops.flatMap(({ put }) => (put ? [put.thing] : []))];
        disk.desks.set(id, next);
        return { desk: next, revision: revision(next), back: [] };
      },
    },
    look => {
      news.look = look;
      return () => (news.look = () => {});
    },
  );
  const thingsOf = (item: Desk | undefined) => item?.things.map(({ id }) => id);
  const heldThings = (id: string) => thingsOf(holder.held().value?.desks.find(state => state.desk.id === id)?.desk);
  const settled = () => new Promise(resolve => setTimeout(resolve, 10));
  return { disk, news, holder, thingsOf, heldThings, settled };
}

const documentOf = (holder: ReturnType<typeof stored>['holder']) => {
  const page = createPage();
  const histories = { read: async () => null, keep: async () => {} };
  return { document: createDeskDocument('a', holder, histories, page), page };
};

test('a desk changed in another window reaches its document once', async () => {
  const { disk, holder, thingsOf } = stored(desk('a', 'one'));
  const { document } = documentOf(holder);
  await document.follow();
  let told = 0;
  document.subscribe(() => told++);
  disk.desks.set('a', desk('a', 'one', 'two'));
  // As after coming back to the window and then hearing of the save.
  await document.follow();
  await document.follow();
  assert.deepEqual([told, thingsOf(document.state().desk)], [1, ['one', 'two']]);
});

test('news while a document saves its change does not overwrite it', async () => {
  const { disk, holder, thingsOf } = stored(desk('a', 'one'));
  const { document } = documentOf(holder);
  await document.follow();
  const reads = disk.reads;
  const saving = document.apply([{ put: { thing: desk('a', 'mine').things[0]! } }], 'Put mine on the desk');
  await document.follow();
  assert.equal(await saving, true);
  assert.equal(disk.reads, reads);
  assert.deepEqual(thingsOf(document.state().desk), ['one', 'mine']);
});

test('those who ask at once share a read, and nobody gets one that was already under way', async () => {
  const { disk, holder, thingsOf } = stored(desk('a', 'one'));
  const first = holder.desksNow(),
    second = holder.desksNow();
  await Promise.resolve();
  assert.equal(disk.reads, 1);
  disk.desks.set('a', desk('a', 'two'));
  const later = holder.desksNow();
  assert.equal(await first, await second);
  assert.deepEqual(thingsOf((await later).desks[0]!.desk), ['two']);
});

test('what is saved is held at once, and a read under way does not bring back what was before', async () => {
  const { holder, news, heldThings, settled } = stored(desk('a', 'one'));
  holder.subscribe(() => {});
  await settled();
  news.look();
  await Promise.resolve();
  await holder.changeDesk({ id: '1', desk: 'a', base: 'one', ops: [{ put: { thing: desk('a', 'two').things[0]! } }] });
  assert.deepEqual(heldThings('a'), ['one', 'two']);
  await settled();
  assert.deepEqual(heldThings('a'), ['one', 'two']);
});

test('an arriving desk whose id is taken is refused and the kept one stays as it was', async () => {
  const { disk, holder, thingsOf } = stored(desk('a', 'mine'));
  await holder.desksNow();
  await assert.rejects(holder.bringDesk(desk('a', 'theirs')));
  assert.deepEqual(thingsOf(disk.desks.get('a')), ['mine']);
  await holder.bringDesk(desk('b', 'theirs'));
  assert.deepEqual(thingsOf(disk.desks.get('b')), ['theirs']);
});

test('a damaged desk is listed apart, also after a change of another, and is not written', async () => {
  const { disk, holder, heldThings } = stored(desk('b', 'one'));
  disk.damaged = ['a'];
  holder.subscribe(() => {});
  const { document, page } = documentOf(holder);
  await document.follow();
  assert.equal(page.state().error, 'The desk cannot be read. It was left as it is.');
  await holder.bringDesk(desk('c', 'two'));
  assert.deepEqual([holder.held().value!.damaged, heldThings('a'), heldThings('c')], [['a'], undefined, ['two']]);
  assert.equal(disk.desks.has('a'), false);
});
