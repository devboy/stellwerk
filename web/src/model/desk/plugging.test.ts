import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskCable, DeskEnd, DeskTag, Project, Thing } from '../../generated/contracts.ts';
import { plugIn, takeNewCable, type CableInHand } from '../cableInHand.ts';
import { findTag, namesOnCable, tagCables, tagsOfCable } from '../tags.ts';
import { cable, jack, patched } from '../testProject.ts';
import { taggedTogether } from './cableTags.ts';
import { plugStep } from './plugging.ts';
import { deskAfter } from './testDesk.ts';

const place = { x: 0, z: 0 };
const things: Thing[] = [
  { id: 'rack', rack: 'rack', place },
  { id: 'box', gear: 'maker/box', place },
];
const inRack = (at: string): DeskEnd => {
  const { instanceId, portId } = jack(at);
  return { thing: 'rack', instance: instanceId, port: portId };
};
const onBox = (port: string): DeskEnd => ({ thing: 'box', port });

// Each cable has a tag that only its own side knows, and one that both know.
const rack: Project = tagCables(patched(cable('r', 'a.out1', 'b.in1')), ['r'], ['Shared', 'Rack only']);
const said = (id: string, label: string): DeskTag => ({ id, label, annotation: `about ${label}`, color: '#123456' });
const desk = {
  things,
  cables: [{ id: 'd', from: inRack('a.out2'), to: onBox('in-a'), tags: ['shared', 'mine'] }] as DeskCable[],
  tags: [said('shared', 'shared'), said('mine', 'Desk only')],
};
const all = taggedTogether(rack, desk),
  RACK = ['Audio', 'Shared', 'Rack only'],
  DESK = ['Shared', 'Desk only'];
const TO = {
  'into the rack': { from: inRack('c.out1'), to: inRack('d.in1') },
  'onto the desk': { from: inRack('c.out1'), to: onBox('in-b') },
  'between two jacks of a device': { from: onBox('out-a'), to: onBox('in-b') },
};
for (const [source, id, names] of [
  ['rack', 'r', RACK],
  ['desk', 'd', DESK],
] as const)
  for (const [where, ends] of Object.entries(TO))
    for (const way of ['copied', 'moved'] as const)
      test(`a cable of the ${source} that is ${way} ${where} has all its tags there`, () => {
        const was = way === 'moved' ? { id, home: source } : null,
          like = { color: '#fff', annotation: 'loud', tags: tagsOfCable(all, id) },
          step = plugStep({ rack, desk, ...ends, like, was }, () => 'new'),
          next = step.rack?.(rack) ?? rack,
          landed = step.onDesk ?? next.patch.connections.at(-1)!.id,
          read = taggedTogether(next, deskAfter(desk, step.ops)),
          namesOn = (cableId: string) => namesOnCable(read, cableId).sort();
        const kept = step.ops.find(op => op.connect)?.connect!.cable ?? next.patch.connections.at(-1)!;
        assert.deepEqual([kept.color, kept.annotation], ['#fff', 'loud']);
        assert.deepEqual(namesOn(landed), [...names].sort());
        // The original is as it was if it is still there, and no name is there twice.
        assert.deepEqual(namesOn(id), way === 'copied' || landed === id ? [...names].sort() : []);
        const labels = read.patch.paths.map(({ label }) => label.toLowerCase());
        assert.equal(new Set(labels).size, labels.length);
      });

test('a copy of a desk cable plugged in by the rack’s own hand makes the tag the rack does not know', () => {
  const hand = takeNewCable(jack('c.out1'), { color: '#fff', tags: tagsOfCable(all, 'd') }) as Exclude<
      CableInHand,
      { kind: 'loose' }
    >,
    next = plugIn(rack, hand, jack('d.in1')),
    made = next.patch.connections.at(-1)!.id;
  assert.deepEqual(namesOnCable(next, made), DESK);
  const { color, annotation, connectionIds } = findTag(next, 'desk only')!;
  assert.deepEqual([color, annotation, connectionIds], ['#123456', 'about Desk only', [made]]);
});

test('a tag that comes onto the desk never takes an id that is another tag’s there or that a desk cannot have', () => {
  const odd = { ...said('mine', 'Other'), connectionIds: [] },
    { ops } = plugStep(
      { rack, desk, ...TO['onto the desk'], like: { color: '#fff', tags: [odd] }, was: null },
      () => 'new',
    );
  const put = ops.flatMap(op => op.tag?.tag ?? [])[0]!;
  assert.match(put.id, /^path-[0-9a-f-]+$/);
  assert.equal(deskAfter(desk, ops).tags.length, 3);
});
