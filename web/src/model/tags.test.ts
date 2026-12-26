import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { describeChange } from './changeSummary.ts';
import { removeCables } from './commands.ts';
import { PALETTE } from './cableColor.ts';
import {
  assignTag,
  cablesWithAll,
  findTag,
  joinTags,
  namesIn,
  namesOnCable,
  newTagColor,
  offeredTags,
  removeTag,
  tagCables,
  tagsOnCables,
  toggleTag,
} from './tags.ts';
import { cable, patched } from './testProject.ts';

const project = patched(cable('1', 'a.out1', 'b.in1'), cable('2', 'a.out2', 'c.in1'), cable('3', 'b.out1', 'd.in1'));
const untagged = removeTag(project, 'audio');
let made = 0;
const tag = (to: Project, ids: string[], ...names: string[]) => tagCables(to, ids, names, () => `t${(made += 1)}`);
const id = (of: Project, name: string) => findTag(of, name)!.id;

test('tags several cables at once and takes a tag off them without touching the cables', () => {
  const voiced = tag(project, ['1', '2', '3'], 'voice 1');
  assert.deepEqual(findTag(voiced, 'voice 1')!.connectionIds, ['1', '2', '3']);
  const fewer = assignTag(voiced, id(voiced, 'voice 1'), ['1', '2'], false);
  assert.deepEqual(findTag(fewer, 'voice 1')!.connectionIds, ['3']);
  assert.equal(fewer.patch.connections, project.patch.connections);
  assert.equal(removeTag(fewer, id(fewer, 'voice 1')).patch.connections, project.patch.connections);
});

test('the same word in other case is the same tag, and doing nothing changes nothing', () => {
  const voiced = tag(project, ['1'], 'Voice 1'),
    again = tag(voiced, ['2'], ' voice 1 ');
  assert.deepEqual(namesOnCable(again, '2'), ['Voice 1']);
  assert.equal(again.patch.paths.length, voiced.patch.paths.length);
  assert.equal(tag(again, ['1', '2'], 'VOICE 1'), again);
  assert.equal(assignTag(again, id(again, 'voice 1'), ['3'], false), again);
});

test('a new tag gets the palette colour the fewest tags have, in palette order', () => {
  const rack = tag(untagged, ['1'], 'voice 1', 'gate', 'audio');
  assert.deepEqual(
    rack.patch.paths.map(({ color }) => color),
    PALETTE.slice(0, 3),
  );
  assert.equal(rack.patch.connections, untagged.patch.connections);
  const all = tag(rack, ['1'], 'd', 'e', 'f', 'g', 'h', 'i', 'j');
  assert.equal(newTagColor(all), PALETTE[0]);
  assert.equal(newTagColor(removeTag(all, id(all, 'gate'))), PALETTE[1]);
});

test('commas divide names', () => {
  assert.deepEqual(namesIn(' pitch, voice 2,, '), ['pitch', 'voice 2']);
});

test('says which tags only some of the cables carry', () => {
  const mixed = tag(tag(untagged, ['1', '2'], 'voice 1'), ['2'], 'pitch');
  assert.deepEqual(
    tagsOnCables(mixed, ['1', '2']).map(({ tag: { label }, all }) => [label, all]),
    [
      ['voice 1', true],
      ['pitch', false],
    ],
  );
});

test('joining moves the cables once each and keeps the note that is there', () => {
  const two = tag(tag(project, ['1'], 'Audio'), ['1', '3'], 'sound');
  const joined = joinTags(two, id(two, 'audio'), id(two, 'sound'));
  assert.deepEqual(findTag(joined, 'sound')!.connectionIds, ['1', '3']);
  assert.equal(findTag(joined, 'sound')!.annotation, 'Main voice');
  assert.equal(findTag(joined, 'audio'), undefined);
});

test('the combined filter narrows and leaves out what would leave nothing', () => {
  const rack = tag(tag(tag(project, ['1', '2'], 'voice 1'), ['2'], 'gate'), ['3'], 'clock');
  const voice = id(rack, 'voice 1'),
    gate = id(rack, 'gate'),
    clock = id(rack, 'clock');
  assert.equal(cablesWithAll(rack, []), null);
  assert.deepEqual([...cablesWithAll(rack, [voice])!], ['1', '2']);
  assert.deepEqual(toggleTag(rack, [voice], gate), [voice, gate]);
  assert.deepEqual([...cablesWithAll(rack, [voice, gate])!], ['2']);
  assert.deepEqual(toggleTag(rack, [voice], clock), [voice]);
  assert.deepEqual(toggleTag(rack, [voice, gate], voice), [gate]);
  assert.deepEqual([...cablesWithAll(removeCables(rack, ['2']), [voice])!], ['1']);
});

test('offers the tags of the cable tagged last that is not the one at hand', () => {
  const rack = tag(tag(untagged, ['1'], 'voice 1', 'pitch'), ['2'], 'pitch');
  assert.deepEqual(
    offeredTags(rack, ['1'], ['3']).map(({ label }) => label),
    ['voice 1', 'pitch'],
  );
  assert.deepEqual(
    offeredTags(rack, ['2', '1'], ['2']).map(({ label }) => label),
    ['voice 1'],
  );
  assert.deepEqual(offeredTags(removeCables(rack, ['1']), ['1'], ['3']), []);
});

test('tagging several cables is one change that says what it did, and the project before is the undo', () => {
  const voiced = tag(untagged, ['1', '2', '3'], 'voice 1', 'pitch');
  assert.equal(describeChange(untagged, voiced), 'Tagged 3 cables voice 1, pitch');
  assert.equal(describeChange(voiced, untagged), 'Removed tag voice 1');
  assert.deepEqual(untagged.patch.paths, []);
});
