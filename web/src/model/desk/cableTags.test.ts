import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskOp, DeskTag, Project } from '../../generated/contracts.ts';
import { assignTag, cablesWithAll, changeTag, findTag, joinTags, namesOnCable, removeTag, tagCables } from '../tags.ts';
import { cable, patched } from '../testProject.ts';
import { bringTagsToDesk, taggedTogether, tagsOfDesk, tagStep, withoutCables, type TaggedDesk } from './cableTags.ts';

// The rack has one tag, "Audio" on cable 1, and the desk two cables.
const rack = patched(cable('1', 'a.out1', 'b.in1'), cable('2', 'a.out2', 'c.in1'));
const bare: TaggedDesk = { cables: [{ id: 'x' }, { id: 'y' }] };
const ids = () => {
  let made = 0;
  return () => `new-${++made}`;
};

/** The desk after these operations, as the core makes them. */
function after(desk: TaggedDesk, ops: readonly DeskOp[]): TaggedDesk {
  let cables = desk.cables.map(({ id, tags = [] }) => ({ id, tags: [...tags] })),
    tags: DeskTag[] = [...(desk.tags ?? [])];
  for (const { tag: put, dropTag, disconnect } of ops) {
    if (disconnect) cables = cables.filter(({ id }) => id !== disconnect.cable);
    const id = put?.tag.id ?? dropTag?.tag;
    if (id === undefined) continue;
    for (const item of cables) {
      item.tags = item.tags.filter(tag => tag !== id);
      if (put?.tag.connectionIds.includes(item.id)) item.tags.push(id);
    }
    const { connectionIds: _, ...said } = put?.tag ?? { connectionIds: [], id, label: '', annotation: '', color: '' };
    const at = tags.findIndex(tag => tag.id === id);
    if (dropTag) tags = tags.filter(tag => tag.id !== id);
    else tags = at < 0 ? [...tags, said] : tags.with(at, said);
  }
  return { cables, tags };
}
type Both = { rack: Project; desk: TaggedDesk };
/** One change of tags on both, as the app makes it. */
function change({ rack, desk }: Both, edit: (tagged: Project) => Project): Both & { ops: DeskOp[]; title: string } {
  const step = tagStep(rack, desk, edit, ids());
  return { rack: step.rack?.(rack) ?? rack, desk: after(desk, step.ops), ops: step.ops, title: step.title };
}
const read = ({ rack, desk }: Both) => taggedTogether(rack, desk);
const labels = (desk: TaggedDesk) => tagsOfDesk(desk).map(({ label, connectionIds }) => [label, connectionIds]);

// What can be done to the tags of a cable is the same for one of the rack and one of the desk.
for (const [kind, one, other] of [
  ['of the rack', '1', '2'],
  ['of the desk', 'x', 'y'],
  ['of the rack and one of the desk', '1', 'x'],
] as const) {
  const start: Both = { rack: removeTag(rack, 'audio'), desk: bare };
  const tagged = change(start, now => tagCables(now, [one, other], ['Gate', 'bass']));

  test(`two cables, ${kind}: tagged, filtered by it, and untagged`, () => {
    const now = read(tagged),
      gate = findTag(now, 'gate')!;
    assert.deepEqual(namesOnCable(now, one), ['Gate', 'bass']);
    assert.deepEqual([...cablesWithAll(now, [gate.id])!].sort(), [one, other].sort());
    const fewer = change(tagged, current => assignTag(current, gate.id, [other], false));
    assert.deepEqual([...cablesWithAll(read(fewer), [gate.id])!], [one]);
    assert.deepEqual(namesOnCable(read(fewer), other), ['bass']);
    assert.equal(tagged.title, 'Tagged 2 cables Gate, bass');
  });

  test(`two cables, ${kind}: their tags are renamed, joined and deleted`, () => {
    const id = (both: Both, name: string) => findTag(read(both), name)!.id;
    const named = change(tagged, now =>
      changeTag(now, id(tagged, 'gate'), { label: 'Trigger', color: '#ffffff', annotation: 'short' }),
    );
    const trigger = findTag(read(named), 'trigger')!;
    assert.deepEqual([trigger.color, trigger.annotation, trigger.connectionIds.length], ['#ffffff', 'short', 2]);
    assert.equal(findTag(read(named), 'gate'), undefined);
    const joined = change(named, now => joinTags(now, id(named, 'bass'), id(named, 'trigger')));
    assert.deepEqual(namesOnCable(read(joined), one), ['Trigger']);
    const none = change(joined, now => removeTag(now, id(joined, 'trigger')));
    assert.deepEqual(read(none).patch.paths, []);
    assert.ok(!none.desk.tags?.length);
  });
}

test('a change that only the rack or only the desk has to make leaves the other alone', () => {
  const ofRack = tagStep(rack, bare, now => tagCables(now, ['2'], ['Audio']));
  assert.deepEqual([ofRack.rack === null, ofRack.ops], [false, []]);
  const ofDesk = tagStep(rack, bare, now => tagCables(now, ['x'], ['Gate']), ids());
  assert.equal(ofDesk.rack, null);
  assert.equal(ofDesk.ops.length, 1);
  assert.deepEqual(
    tagStep(rack, bare, now => now),
    { rack: null, ops: [], title: 'Changed the tags' },
  );
});

test('a tag of the rack on a desk cable is one tag, with the colour the rack gives it', () => {
  const audio = rack.patch.paths[0]!,
    { rack: now, desk, ops } = change({ rack, desk: bare }, current => tagCables(current, ['x'], ['audio']));
  assert.equal(now, rack);
  assert.deepEqual(ops[0]!.tag!.tag, { ...audio, id: 'new-1', connectionIds: ['x'] });
  const [one, ...more] = read({ rack: now, desk }).patch.paths;
  assert.deepEqual([one!.id, one!.connectionIds, more], ['audio', ['1', 'x'], []]);
});

test('beside another rack, what is different about a tag of one name stays, and only what is changed changes', () => {
  const here: Both = {
    rack,
    desk: { cables: [{ id: 'x', tags: ['t'] }], tags: [{ id: 't', label: 'AUDIO', annotation: '', color: '#000000' }] },
  };
  const unrelated = change(here, now => tagCables(now, ['2'], ['Gate']));
  assert.deepEqual(unrelated.ops, []);
  const noted = change(here, now => changeTag(now, 'audio', { annotation: 'loud' }));
  assert.deepEqual(noted.desk.tags, [{ id: 't', label: 'AUDIO', annotation: 'loud', color: '#000000' }]);
  assert.equal(noted.rack.patch.paths[0]!.annotation, 'loud');
});

test('a tag of the desk that has the id of another one of the rack is still told apart', () => {
  const here: Both = {
    rack,
    desk: {
      cables: [{ id: 'x', tags: ['audio'] }],
      tags: [{ id: 'audio', label: 'Clock', annotation: '', color: '#000000' }],
    },
  };
  const clock = findTag(read(here), 'clock')!;
  assert.notEqual(clock.id, 'audio');
  const next = change(here, now => changeTag(now, clock.id, { label: 'Tempo' }));
  assert.equal(next.rack, rack);
  assert.deepEqual(labels(next.desk), [['Tempo', ['x']]]);
});

test('a tag stays when its last cable loses it, once', () => {
  const one = change({ rack, desk: bare }, now => tagCables(now, ['x'], ['Gate', 'Audio'])),
    gate = findTag(read(one), 'gate')!,
    none = change(one, now => assignTag(assignTag(now, gate.id, ['x'], false), 'audio', ['x'], false));
  assert.deepEqual(
    read(none).patch.paths.map(({ label, connectionIds }) => [label, connectionIds]),
    [
      ['Audio', ['1']],
      ['Gate', []],
    ],
  );
  assert.deepEqual(labels(none.desk), [['Gate', []]], 'the rack has Audio already');
});

test('tags that come with a cable join those of the desk by name', () => {
  const desk: TaggedDesk = {
      cables: [{ id: 'x', tags: ['t'] }],
      tags: [{ id: 't', label: 'Audio', annotation: '', color: '#000000' }],
    },
    tag = (label: string, on: string) => ({ id: 'r', label, annotation: '', color: '#ffffff', connectionIds: [on] });
  const ops = bringTagsToDesk(desk, [tag('audio', 'y'), tag('Gate', 'y'), tag('gate', 'z')], ids());
  assert.deepEqual(
    ops.map(op => op.tag!.tag),
    [
      { id: 't', label: 'Audio', annotation: '', color: '#000000', connectionIds: ['x', 'y'] },
      { id: 'new-1', label: 'Gate', annotation: '', color: '#ffffff', connectionIds: ['y', 'z'] },
    ],
  );
});

test('cables that are taken out take the tags along that no other has', () => {
  const said = (id: string) => ({ id, label: id, annotation: '', color: '' }),
    desk: TaggedDesk = {
      cables: [
        { id: 'x', tags: ['both', 'mine'] },
        { id: 'y', tags: ['both'] },
      ],
      tags: ['both', 'mine', 'empty'].map(said),
    },
    out = withoutCables(desk, new Set(['x']));
  assert.deepEqual(labels(after(desk, out.ops)), [
    ['both', ['y']],
    ['empty', []],
  ]);
  assert.deepEqual(labels(out.desk), labels(after(desk, out.ops)));
});
