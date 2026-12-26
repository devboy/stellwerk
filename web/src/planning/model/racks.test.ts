import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PlanningWorkspace, RackVersion } from '../../generated/contracts.ts';
import {
  besideDeleted,
  canDelete,
  deletedGroups,
  duplicateName,
  goesWith,
  instead,
  rackFamilies,
  rackOf,
} from './racks.ts';
import { deleteVersions, detachVersion, restoreVersions, RACK_ID } from './workspace.ts';

const version = (id: string, fromId?: string): RackVersion => ({ id, name: id, createdAt: '', fromId });
const list = (...all: RackVersion[]): PlanningWorkspace => ({ format: 1, versions: all, patches: [] });
const shown = (workspace: PlanningWorkspace) =>
  rackFamilies(workspace).map(({ rack, variations }) => [rack.id, ...variations.map(({ id }) => id)]);

test('a list saved before shows copies under their rack and racks started empty on their own', () => {
  // One rack with a copy of it, and one rack started empty.
  const saved = list(version(RACK_ID), version('copy', RACK_ID), version('empty'));
  assert.deepEqual(shown(saved), [[RACK_ID, 'copy'], ['empty']]);
});

test('a copy of a variation is a variation of the same rack', () => {
  const workspace = list(version(RACK_ID), version('a', RACK_ID), version('b', 'a'), version('c', 'b'));
  assert.deepEqual(shown(workspace), [[RACK_ID, 'a', 'b', 'c']]);
  assert.equal(rackOf(workspace, workspace.versions[3]!).id, RACK_ID);
});

test('a variation whose rack is deleted is still there, as a rack of its own', () => {
  const gone = { ...version('dub'), deletedAt: '2026-01-01T00:00:00Z' };
  assert.deepEqual(shown(list(version(RACK_ID), gone, version('copy', 'dub'), version('more', 'copy'))), [
    [RACK_ID],
    ['copy', 'more'],
  ]);
});

test('made a rack of its own, a variation takes its own copies along', () => {
  const workspace = list(version(RACK_ID), version('a', RACK_ID), version('b', 'a'));
  assert.deepEqual(shown(detachVersion(workspace, 'a')), [[RACK_ID], ['a', 'b']]);
});

test('a rack goes with its variations and comes back with them', () => {
  const workspace = list(version(RACK_ID), version('dub'), version('dub 2', 'dub'), version('dub 3', 'dub 2'));
  const ids = goesWith(workspace, 'dub').map(({ id }) => id);
  assert.deepEqual(ids, ['dub', 'dub 2', 'dub 3']);
  const without = deleteVersions(workspace, ids);
  assert.deepEqual(shown(without), [[RACK_ID]]);
  const [group] = deletedGroups(without);
  assert.equal(group!.rack.id, 'dub');
  assert.deepEqual(
    shown(
      restoreVersions(
        without,
        [group!.rack, ...group!.variations].map(({ id }) => id),
      ),
    ),
    shown(workspace),
  );
  assert.deepEqual(
    goesWith(workspace, 'dub 2').map(({ id }) => id),
    ['dub 2'],
  );
});

test('the only rack cannot be deleted, but its variations can, and so can the first one once there is another', () => {
  const alone = list(version(RACK_ID), version('a', RACK_ID));
  assert.equal(canDelete(alone, RACK_ID), false);
  assert.equal(canDelete(alone, 'a'), true);
  assert.equal(canDelete(list(version(RACK_ID), version('dub')), RACK_ID), true);
});

test('after deleting, the rack of the variation is opened, or else the rack before or after', () => {
  const workspace = list(version(RACK_ID), version('dub'), version('dub 2', 'dub'), version('pluck'));
  assert.equal(besideDeleted(workspace, 'dub 2').id, 'dub');
  assert.equal(besideDeleted(workspace, 'dub').id, RACK_ID);
  assert.equal(besideDeleted(workspace, RACK_ID).id, 'dub');
});

test('in the place of a deleted rack opens the one it was a variation of, or else the first', () => {
  const workspace = list(version(RACK_ID), version('dub'), version('dub 2', 'dub'), version('pluck'));
  const opened = (id: string, ...gone: string[]) => {
    const deleted = deleteVersions(workspace, gone);
    return instead(
      deleted,
      deleted.versions.find(item => item.id === id)!,
    ).id;
  };
  assert.equal(opened('dub 2', 'dub 2'), 'dub');
  assert.equal(opened('dub 2', 'dub', 'dub 2'), RACK_ID);
  assert.equal(opened(RACK_ID, RACK_ID), 'dub');
});

test('a duplicate is counted up from the rack it is of', () => {
  const names = (...all: string[]) => all.map(name => ({ name }));
  assert.equal(duplicateName('Night Shift', names('Night Shift')), 'Night Shift 2');
  assert.equal(duplicateName('Night Shift 2', names('Night Shift', 'Night Shift 2')), 'Night Shift 3');
  // A number that is part of the name stays.
  assert.equal(duplicateName('Drone 440', names('Drone 440')), 'Drone 440 2');
});
