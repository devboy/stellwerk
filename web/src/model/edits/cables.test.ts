import assert from 'node:assert/strict';
import test from 'node:test';
import type { DeskCable, Project } from '../../generated/contracts.ts';
import { cable, patched } from '../testProject.ts';
import { done, planned, refused, secondRack, snapshot } from './testSnapshot.ts';

const jack = (name: string) => {
  const [instance, port] = name.split('.');
  return { instance: instance!, jack: port! };
};
const line = { thing: 'box-1', jack: 'line' },
  usb = { thing: 'box-1', jack: 'usb' };
const between: DeskCable = {
  id: 'd1',
  from: { thing: 'main', instance: 'a', port: 'out1', was: 'A · OUT1' },
  to: { thing: 'box-1', port: 'line', was: 'Box, line' },
  color: '#111111',
  annotation: 'main out',
};
const onDesk = (project: Project = patched(cable('c1', 'a.out1', 'b.in1'))) =>
  snapshot({ project, desk: { cables: [between] } });
const onlyRack = (result: ReturnType<typeof planned>, id = 'main') => done(result).racks.get(id)!;

test('a new cable within a rack is kept in the rack, from the output, and words itself', () => {
  const result = done(planned('plug_cable', { from: jack('b.in1'), to: jack('a.out1'), color: '#123456' })),
    added = result.racks.get('main')!.patch.connections[0]!;
  assert.deepEqual([added.from.instanceId, added.to.instanceId, added.color], ['a', 'b', '#123456']);
  assert.equal(result.value, added.id);
  assert.equal(result.title, undefined);
  assert.equal(result.ops.length, 0);
});

test('a new cable to gear is kept on the desk with what its jacks are called', () => {
  const result = done(planned('plug_cable', { from: jack('a.out1'), to: line })),
    added = result.ops[0]!.connect!.cable;
  assert.equal(result.title, 'Patched A · OUT1 to Box, line');
  assert.equal(result.value, added.id);
  assert.deepEqual(added.to, { thing: 'box-1', port: 'line', was: 'Box, line' });
  assert.match(added.color!, /^#[0-9a-f]{6}$/);
  assert.equal(result.racks.size, 0);
});

test('a cable between two jacks of another rack changes that rack', () => {
  const two = snapshot({ other: secondRack() }),
    result = done(
      planned(
        'plug_cable',
        { from: { thing: 'other-thing', ...jack('aa.out1') }, to: { thing: 'other-thing', ...jack('bb.in1') } },
        two,
      ),
    );
  assert.deepEqual([...result.racks.keys()], ['other']);
});

test('jacks that cannot take the cable are refused as the hand refuses them', () => {
  assert.equal(refused(planned('plug_cable', { from: usb, to: jack('a.out1') })), 'USB only goes into USB');
  assert.equal(refused(planned('plug_cable', { from: line, to: line })), 'A cable needs two jacks');
  assert.equal(
    refused(planned('plug_cable', { from: jack('a.out1'), to: line }, onDesk())),
    'These two are joined already',
  );
  assert.throws(
    () => planned('plug_cable', { from: jack('b.in1'), to: jack('a.out1') }, onDesk()),
    /These jacks already have a cable\./,
  );
  assert.equal(refused(planned('plug_cable', { from: jack('a.nope'), to: line })), 'There is no jack "nope" there');
  assert.equal(
    refused(planned('plug_cable', { from: { thing: 'box-1', ...jack('a.out1') }, to: line })),
    'There is no jack "out1" there',
  );
  assert.equal(
    refused(
      planned('plug_cable', { from: { thing: 'speakers', jack: 'left' }, to: { thing: 'speakers', jack: 'right' } }),
    ),
    'A cable cannot join the two speakers',
  );
  assert.equal(
    refused(planned('plug_cable', { from: jack('a.out1'), to: line, color: 'red' })),
    'A colour is written as #rrggbb',
  );
});

test('replugging within the rack keeps note and tags, also with the ends named the other way round', () => {
  const project = patched(cable('c1', 'a.out1', 'b.in1'));
  project.patch.connections[0]!.annotation = 'bass';
  const moved = onlyRack(
    planned('replug_cable', { cable: 'c1', from: jack('c.in1'), to: jack('a.out1') }, snapshot({ project })),
  );
  assert.deepEqual(moved.patch.connections[0], {
    ...project.patch.connections[0],
    to: { instanceId: 'c', portId: 'in1' },
  });
  assert.deepEqual(moved.patch.paths, project.patch.paths);
  assert.equal(
    done(planned('replug_cable', { cable: 'c1', from: jack('b.in1'), to: jack('a.out1') }, snapshot({ project }))).racks
      .size,
    0,
  );
});

test('a cable that moves to the desk keeps id, colour, note and tags', () => {
  const project = patched(cable('c1', 'a.out1', 'b.in1'));
  project.patch.connections[0]!.annotation = 'bass';
  const result = done(planned('replug_cable', { cable: 'c1', from: jack('a.out1'), to: line }, snapshot({ project })));
  assert.deepEqual(result.racks.get('main')!.patch.paths[0]!.connectionIds, []);
  assert.equal(result.racks.get('main')!.patch.connections.length, 0);
  const moved = result.ops[0]!.connect!.cable;
  assert.deepEqual([moved.id, moved.color, moved.annotation], ['c1', '#83bbff', 'bass']);
  const tag = result.ops.find(op => op.tag)!.tag!.tag;
  assert.deepEqual([tag.label, tag.connectionIds], ['Audio', ['c1']]);
  assert.equal(result.title, 'Patched A · OUT1 to Box, line');
});

test('a cable of the desk moves into the rack in one step', () => {
  const result = done(
    planned('replug_cable', { cable: 'd1', from: jack('a.out1'), to: jack('c.in1') }, onDesk(patched())),
  );
  assert.deepEqual(result.ops, [{ disconnect: { cable: 'd1' } }]);
  assert.equal(result.racks.get('main')!.patch.connections[0]!.color, '#111111');
  assert.equal(result.title, 'Patched A · OUT1 to C · IN1');
});

test('a cable between racks goes where both of its new ends are', () => {
  const project = patched(cable('c1', 'a.out1', 'b.in1')),
    two = snapshot({ project, other: secondRack() }),
    result = done(
      planned(
        'replug_cable',
        {
          cable: 'c1',
          from: { thing: 'other-thing', ...jack('aa.out1') },
          to: { thing: 'other-thing', ...jack('bb.in1') },
        },
        two,
      ),
    );
  assert.equal(result.racks.get('main')!.patch.connections.length, 0);
  assert.equal(result.racks.get('other')!.patch.connections.length, 1);
});

test('removing takes rack and desk cables in one step', () => {
  const one = done(planned('unplug_cable', { cables: ['d1'] }, onDesk()));
  assert.equal(one.title, 'Removed the cable');
  const both = done(planned('unplug_cable', { cables: ['c1', 'd1'] }, onDesk()));
  assert.equal(both.title, 'Removed 2 cables');
  assert.deepEqual(both.ops, [{ disconnect: { cable: 'd1' } }]);
  assert.equal(both.racks.get('main')!.patch.connections.length, 0);
  assert.equal(done(planned('unplug_cable', { cables: ['c1'] }, onDesk())).title, undefined);
  assert.equal(refused(planned('unplug_cable', { cables: ['zz'] })), 'There is no cable "zz" on this desk');
});

test('colouring says the note of a desk cable again and does nothing where nothing changes', () => {
  const result = done(planned('color_cable', { cables: ['d1'], color: '#222222' }, onDesk()));
  assert.deepEqual(result.ops, [{ style: { cable: 'd1', color: '#222222', annotation: 'main out' } }]);
  assert.equal(result.title, 'Coloured the cable');
  const same = done(planned('color_cable', { cables: ['d1'], color: '#111111' }, onDesk()));
  assert.deepEqual([same.ops, same.title, same.racks.size], [[], undefined, 0]);
  assert.equal(
    refused(planned('color_cable', { cables: ['d1'], color: '#222' }, onDesk())),
    'A colour is written as #rrggbb',
  );
});

test('tags go on rack and desk cables in one step, have a longest name, and come off by name or id', () => {
  const tagged = onlyRack(planned('tag_cable', { cables: ['c1'], tags: ['Bass', 'audio'] }, onDesk()));
  assert.deepEqual(
    tagged.patch.paths.map(({ label }) => label),
    ['Audio', 'Bass'],
  );
  for (const tag of ['audio', 'AUDIO'])
    assert.deepEqual(
      onlyRack(planned('untag_cable', { cables: ['c1'], tag }, onDesk())).patch.paths[0]!.connectionIds,
      [],
    );
  const both = done(planned('tag_cable', { cables: ['c1', 'd1'], tags: ['Audio'] }, onDesk())),
    onTheDesk = both.ops.find(op => op.tag)!.tag!.tag;
  assert.deepEqual([onTheDesk.label, onTheDesk.connectionIds], ['Audio', ['d1']]);
  assert.equal(both.racks.size, 0);
  assert.ok(both.title);
  const worn = snapshot({
    project: patched(cable('c1', 'a.out1', 'b.in1')),
    desk: {
      cables: [{ ...between, tags: ['t1'] }],
      tags: [{ id: 't1', label: 'Main', color: '#333333', annotation: '' }],
    },
  });
  assert.deepEqual(
    done(planned('untag_cable', { cables: ['d1'], tag: 't1' }, worn)).ops[0]!.tag!.tag.connectionIds,
    [],
  );
  assert.equal(
    refused(planned('tag_cable', { cables: ['c1'], tags: ['x'.repeat(101)] }, onDesk())),
    "A tag's name has at most 100 characters",
  );
  assert.equal(refused(planned('untag_cable', { cables: ['c1'], tag: 'nope' }, onDesk())), 'There is no tag "nope"');
});
