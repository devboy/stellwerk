import assert from 'node:assert/strict';
import test from 'node:test';
import { NO_ROOM_ON_DESK } from '../model/edits/words.ts';
import { editNotice } from './editNotice.ts';

test('a refusal is said as the click used to say it; nothing to do and a failed write say nothing here', () => {
  const said = (refused: string, why?: 'rule' | 'module-locked' | 'unchanged' | 'failed') =>
    editNotice({ done: false, refused, why });
  assert.deepEqual(said(NO_ROOM_ON_DESK, 'rule'), { text: NO_ROOM_ON_DESK });
  for (const why of ['rule', 'module-locked', undefined] as const)
    assert.deepEqual(said('No', why), { text: 'No', tone: 'problem' });
  assert.deepEqual([said('No', 'unchanged'), said('No', 'failed')], [null, null]);
});
