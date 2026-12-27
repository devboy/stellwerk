import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allOrNothing } from './allOrNothing.ts';
import { proposed, type Member } from './deskArrival.ts';

const further = { found: { relation: 'further' } } as Member;

test('a locked rack is not offered to be overwritten by the newer one', () => {
  assert.equal(proposed(further, false), 'take');
  assert.equal(proposed(further, true), 'variation');
});

test('work that fails part way is taken back, the last step first', async () => {
  const back: string[] = [];
  const failing = allOrNothing(async did => {
    did(() => back.push('rack'));
    did(() => back.push('note'));
    throw new Error('refused');
  });
  await assert.rejects(failing, /refused/);
  assert.deepEqual(back, ['note', 'rack']);
  assert.equal(
    await allOrNothing(async did => {
      did(() => back.push('kept'));
      return true;
    }),
    true,
  );
  assert.equal(back.length, 2);
});
