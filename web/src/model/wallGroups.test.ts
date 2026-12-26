import assert from 'node:assert/strict';
import test from 'node:test';
import { groupByName } from './wallGroups.ts';

test('files of the folder belong together by the name before their last part', () => {
  assert.equal(groupByName('1-tresor-25-years-front.jpg'), groupByName('2-tresor-25-years-lineup.jpg'));
  assert.equal(groupByName('3-tresor-25-years-front.jpg'), 'tresor-25-years');
  assert.equal(groupByName('poster.png'), undefined);
});
