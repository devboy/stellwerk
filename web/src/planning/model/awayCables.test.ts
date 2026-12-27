import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskCable, DeskOp, DeskTag, Project, Thing } from '../../generated/contracts.ts';
import type { Around } from '../../model/desk/around.ts';
import { cable, patched } from '../../model/testProject.ts';
import { capturePatch, clearPatch, hasUnsavedCables, isOpenPatch, openPatchOf, placePatch } from './savedPatch.ts';

const rack = patched(cable('r', 'a.out1', 'b.in1'));
const place = { x: 0, z: 0 };
const me: Thing = { id: 'me', rack: 'rack', place };
const box: Thing = { id: 'box', gear: 'maker/box', place };
const low: Thing = { id: 'low', rack: 'low', place };
const port = (id: string, direction: 'in' | 'out') => ({ id, label: id.toUpperCase(), xMm: 0, yMm: 0, direction });
const gear = { model: 'Box', top: { ports: [] }, back: { ports: [port('in-a', 'in'), port('out-a', 'out')] } };
const names: Record<string, string> = {
  me: 'My rack',
  box: 'Box',
  box2: 'Box',
  box3: 'Box',
  low: 'Low End',
  speakers: 'Speakers',
};

function around(
  things: Thing[],
  cables: DeskCable[] = [],
  projects: Record<string, Project> = {},
  tags: DeskTag[] = [],
): Around {
  return {
    thing: 'me',
    things,
    cables,
    tags,
    parts: {
      things,
      project: id => (id === 'rack' ? rack : projects[id]),
      gear: () => gear as never,
    },
    nameOf: id => (id === 'speakers' || things.some(thing => thing.id === id) ? names[id] : undefined),
  };
}
const desk = (id: string, from: string, to: string): DeskCable => {
  const end = (at: string) => {
    const [thing, one, two] = at.split('.');
    return two ? { thing: thing!, instance: one!, port: two } : { thing: thing!, port: one! };
  };
  return { id, from: end(from), to: end(to) };
};
const out = desk('out', 'me.c.out1', 'box.in-a'),
  back = desk('back', 'box.out-a', 'me.d.in1'),
  across = desk('across', 'me.c.out2', 'low.a.in2'),
  elsewhere = desk('not-mine', 'low.a.out2', 'speakers.left');

/** The desk's cables after these operations, as ends. */
const after = (cables: readonly DeskCable[], ops: readonly DeskOp[]) => {
  const next = new Map(cables.map(item => [item.id, item]));
  for (const { connect, disconnect } of ops) {
    if (disconnect) assert.ok(next.delete(disconnect.cable));
    if (connect) {
      assert.ok(!next.has(connect.cable.id), 'no id twice');
      next.set(connect.cable.id, connect.cable);
    }
  }
  const at = ({ thing, instance, port }: DeskCable['from']) => [thing, instance, port].filter(Boolean).join('.');
  return [...next.values()].map(({ from, to }) => `${at(from)} ${at(to)}`).sort();
};
const all = [me, box, low],
  here = around(all, [out, back, across, elsewhere], { low: patched() }),
  saved = JSON.parse(JSON.stringify(capturePatch(rack, here)));

test('a patch keeps the cables that leave its rack, by what is at their far end', () => {
  assert.deepEqual(
    saved.away.map((item: { id: string; far: { name: string } }) => [item.id, item.far.name]),
    [
      ['out', 'Box'],
      ['back', 'Box'],
      ['across', 'Low End'],
    ],
  );
  assert.equal(saved.modules.find((module: { instanceId: string }) => module.instanceId === 'c').jacks.out1, 'OUT1');
  assert.ok(isOpenPatch(rack, saved, here));
  assert.deepEqual(capturePatch(rack, around(all)).away, [], 'saved with none there');
});

test('plugging it in puts them back, and leaves the other cables of the desk alone', () => {
  const other = desk('other', 'me.c.out1', 'speakers.right'),
    now = around(all, [elsewhere, other], { low: patched() });
  assert.ok(!isOpenPatch(rack, saved, now));
  const placed = placePatch(clearPatch(rack), saved, now);
  assert.deepEqual(placed.missing, []);
  assert.deepEqual(
    after(now.cables, placed.ops),
    after(
      [],
      [out, back, across, elsewhere].map(cable => ({ connect: { cable } })),
    ),
  );
});

test('a device that was removed is named, and the rest is plugged in', () => {
  const placed = placePatch(rack, saved, around([me, low], [], { low: patched() }));
  assert.deepEqual(
    placed.missing.map(item => item.reason),
    ['not plugged: Box is not on the desk', 'not plugged: Box is not on the desk'],
  );
  assert.equal(placed.ops.length, 1);
});

test('the only other device of its kind stands for it, one of two does not', () => {
  const again = { ...box, id: 'box2' };
  assert.equal(placePatch(rack, saved, around([me, again, low], [], { low: patched() })).ops.length, 3);
  const two = around([me, again, { ...box, id: 'box3' }, low], [], { low: patched() });
  assert.equal(placePatch(rack, saved, two).missing.length, 2);
});

test('with the rack on another desk, or alone, nothing of the other desk is plugged', () => {
  const placed = placePatch(rack, saved, around([me]));
  assert.deepEqual(placed.ops, []);
  assert.deepEqual(
    [...new Set(placed.missing.map(item => item.reason))],
    ['not plugged: Box is not on the desk', 'not plugged: Low End is not on the desk'],
  );
  assert.equal(placePatch(rack, saved, null).missing.length, 3);
});

test('where both have changed, a jack that has another cable by now keeps it', () => {
  const theirs = desk('theirs', 'low.a.out1', 'box.in-a'),
    busy = patched(cable('z', 'a.in2', 'b.out1')),
    placed = placePatch(rack, saved, around(all, [theirs], { low: busy }));
  assert.deepEqual(
    placed.missing.map(item => item.reason),
    ['not plugged: Box, IN-A has another cable', 'not plugged: A · IN2 has another cable'],
  );
  assert.equal(after([theirs], placed.ops).length, 2);
});

test('a cable id that another cable of the desk has by now is not used twice', () => {
  const copy = desk('out', 'low.a.out1', 'speakers.left');
  const placed = placePatch(rack, saved, around(all, [copy], { low: patched() }));
  assert.equal(after([copy], placed.ops).length, 4);
});

test('a patch from before says nothing about the desk, so its cables stay, and are not taken for saved', () => {
  const old = { patch: saved.patch, modules: saved.modules };
  assert.deepEqual(placePatch(rack, old, here).ops, []);
  assert.equal(openPatchOf(rack, [saved, old], here), saved);
  assert.equal(openPatchOf(rack, [old], here), old);
  assert.ok(hasUnsavedCables(rack, old, here), 'another patch would take them out unasked');
  assert.ok(!hasUnsavedCables(rack, saved, here));
});

test('a patch saved with none on the desk takes the desk cables of the rack out', () => {
  const bare = capturePatch(rack, around(all));
  assert.ok(!isOpenPatch(rack, bare, here), 'so that it is asked about before they go');
  assert.deepEqual(after(here.cables, placePatch(rack, bare, here).ops), ['low.a.out2 speakers.left']);
});

test('a patch keeps the tags of the cables that leave its rack, and brings them back', () => {
  const said = (id: string, label: string) => ({ id, label, annotation: '', color: '#83bbff' }),
    mix = said('mix', 'Mix'),
    tagged = around([me, box], [{ ...out, tags: ['mix'] }, back], {}, [mix]),
    kept = JSON.parse(JSON.stringify(capturePatch(rack, tagged)));
  assert.deepEqual(kept.away[0].tags, [mix]);
  assert.ok(!('tags' in kept.away[1]));
  assert.ok(isOpenPatch(rack, kept, tagged));

  // Without the tag it is another patch, and opening the saved one puts it on again.
  const bare = around([me, box], [out, back]);
  assert.ok(!isOpenPatch(rack, kept, bare));
  const [put] = placePatch(rack, kept, bare).ops.flatMap(op => op.tag?.tag ?? []);
  assert.deepEqual([put!.label, put!.connectionIds], ['Mix', ['out']]);

  // What only the cables that go had goes with them; a tag of that name is not made twice.
  const other = around(
      [me, box],
      [
        { ...out, tags: ['old'] },
        { ...back, tags: ['here'] },
      ],
      {},
      [said('old', 'Old'), said('here', 'mix')],
    ),
    { ops } = placePatch(rack, { ...kept, away: [kept.away[0]] }, other);
  assert.deepEqual(ops.flatMap(op => op.dropTag?.tag ?? []).sort(), ['here', 'old']);
});
