import assert from 'node:assert/strict';
import test from 'node:test';
import type { Gear } from '../../generated/contracts.ts';
import { createGearShelf } from './gearShelf.ts';

const gear = [{ id: 'boum' }] as Gear[];

/** A backend whose requests for the gear are answered by hand. */
function shelved() {
  const requests: PromiseWithResolvers<{ gear: Gear[] }>[] = [];
  const shelf = createGearShelf({
    loadGear: () => {
      requests.push(Promise.withResolvers());
      return requests.at(-1)!.promise;
    },
  });
  return { shelf, requests };
}

test('gear asked for by three callers is fetched once, and not again later', async () => {
  const { shelf, requests } = shelved();
  shelf.subscribe(() => {});
  const callers = [shelf.wait(), shelf.ask(), shelf.wait()];
  assert.equal(requests.length, 1);
  requests[0]!.resolve({ gear });
  assert.deepEqual(await Promise.all(callers), [gear, gear, gear]);
  assert.equal(await shelf.ask(), gear);
  assert.equal(shelf.held().value, gear);
  assert.equal(requests.length, 1);
});

test('gear that does not come fails who asked, while who waits gets it on a later try', async t => {
  t.mock.method(console, 'warn', () => {});
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { shelf, requests } = shelved();
  const waited = shelf.wait(),
    asked = shelf.ask();
  requests[0]!.reject(new Error('no network'));
  await assert.rejects(asked, /no network/);
  assert.equal(shelf.held().trouble, 'no network');
  await new Promise(setImmediate);
  t.mock.timers.tick(1_000);
  requests[1]!.resolve({ gear });
  assert.equal(await waited, gear);
  assert.equal(shelf.held().trouble, null);
});
