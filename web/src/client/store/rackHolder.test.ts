import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project, RackState } from '../../generated/contracts.ts';
import { createRackHolder } from './rackHolder.ts';

/** Racks as stored, each with the number of its cables, which changes with its revision. */
function stored() {
  const disk = { cables: new Map<string | undefined, number>([['b', 1]]), broken: false, reads: 0 };
  const news = { look: () => {} },
    due = new Set<() => void>();
  const holder = createRackHolder(
    {
      loadRack: async ({ rack }) => {
        disk.reads++;
        const cables = disk.cables.get(rack)!;
        await Promise.resolve();
        if (disk.broken) throw new Error('the rack is damaged');
        return { project: { cables } as unknown as Project, revision: String(cables) } as RackState;
      },
    },
    look => {
      news.look = look;
      return () => (news.look = () => {});
    },
    run => {
      due.add(run);
      return () => void due.delete(run);
    },
  );
  const cablesOf = (project: Project | null | undefined) => (project as unknown as { cables: number })?.cables;
  const settled = () => new Promise(resolve => setImmediate(resolve));
  const timePasses = () => due.forEach(run => run());
  return { disk, news, holder, cablesOf, settled, timePasses };
}

test('a rack changed in another window is read anew for those who read it', async () => {
  const { disk, news, holder, cablesOf, settled } = stored();
  const offers = holder.many(['b']);
  let told = 0;
  offers.subscribe(() => told++);
  await settled();
  const before = offers.held();
  news.look();
  await settled();
  assert.equal(offers.held(), before);
  disk.cables.set('b', 2);
  news.look();
  await settled();
  assert.equal(cablesOf(offers.held().value!.get('b')), 2);
  assert.equal(told, 2);
});

test('news that comes while a rack is being read makes it be read once more', async () => {
  const { disk, news, holder, cablesOf, settled } = stored();
  holder.rack('b').subscribe(() => {});
  disk.cables.set('b', 2);
  news.look();
  await settled();
  assert.equal(cablesOf(holder.rack('b').held().value), 2);
});

test('two readers of a rack cause one read', async () => {
  const { disk, holder, settled } = stored();
  holder.rack('b').subscribe(() => {});
  holder.many(['b']).subscribe(() => {});
  await settled();
  assert.equal(disk.reads, 1);
});

test('a rack that cannot be read keeps its last value and says why', async () => {
  const { disk, news, holder, cablesOf, settled } = stored();
  holder.rack('b').subscribe(() => {});
  await settled();
  disk.broken = true;
  news.look();
  await settled();
  const { value, trouble } = holder.rack('b').held();
  assert.deepEqual([cablesOf(value), trouble], [1, 'the rack is damaged']);
});

test('a rack nobody reads is not read on news, and is let go of after a while', async () => {
  const { disk, news, holder, cablesOf, settled, timePasses } = stored();
  holder.rack('c').subscribe(() => {});
  const stop = holder.rack('b').subscribe(() => {});
  await settled();
  stop();
  news.look();
  // Two first reads and one on the news, of the rack that is still read.
  assert.equal(disk.reads, 3);
  assert.equal(cablesOf(holder.rack('b').held().value), 1);
  timePasses();
  assert.equal(holder.rack('b').held().value, null);
});

test('a rack that is wanted again before it is let go of is there at once and read again', async () => {
  const { disk, holder, cablesOf, settled, timePasses } = stored();
  holder.rack('b').subscribe(() => {})();
  await settled();
  disk.cables.set('b', 2);
  holder.rack('b').subscribe(() => {});
  timePasses();
  assert.equal(cablesOf(holder.rack('b').held().value), 1);
  await settled();
  assert.equal(cablesOf(holder.rack('b').held().value), 2);
});

test('a rack read now is read, however lately it was, and is not kept for nobody', async () => {
  const { disk, holder, cablesOf, settled, timePasses } = stored();
  holder.rack('b').subscribe(() => {})();
  await settled();
  disk.cables.set('b', 2);
  assert.equal(cablesOf((await holder.refresh('b')).value), 2);
  timePasses();
  assert.equal(holder.rack('b').held().value, null);
});
