import assert from 'node:assert/strict';
import test from 'node:test';
import { SPEAKERS } from '../../generated/contracts.ts';
import { HOLDER } from '../desk/studio.ts';
import { cable, patched } from '../testProject.ts';
import { whyNotNow } from './allowed.ts';
import { readDesk } from './reading.ts';
import { box, done, planned, refused, secondRack, snapshot, things } from './testSnapshot.ts';

const plugged = snapshot({
  project: patched(cable('c1', 'a.out1', 'b.in1')),
  desk: {
    cables: [
      {
        id: 'd1',
        from: { thing: 'main', instance: 'a', port: 'out1' },
        to: { thing: 'box-1', port: 'line' },
        color: '#111111',
      },
    ],
  },
});

test('a device is put on a free place under the title of the app, and the studio gives way in the step', () => {
  const result = done(planned('add_device', { gear: box.id })),
    put = result.ops[0]!.put!;
  assert.equal(result.title, 'Added the Box');
  assert.equal(put.thing.id, result.value);
  assert.notDeepEqual(put.thing.place, things[1]!.place);
  assert.ok(result.ops.slice(1).every(op => op.studio));
});

test('a device that is unknown, or one too many, is refused', () => {
  assert.equal(refused(planned('add_device', { gear: 'no/such' })), 'There is no gear "no/such".');
  const full = Array.from({ length: 23 }, (_, i) => ({ id: `t${i}`, gear: box.id, place: { x: 0, z: 0 } }));
  assert.equal(
    refused(planned('add_device', { gear: box.id }, snapshot({ desk: { things: [things[0]!, ...full] } }))),
    'A desk holds up to 24 things',
  );
});

test('a device goes with its cables; a rack is not taken off', () => {
  const result = done(planned('remove_device', { thing: 'box-1' }, plugged));
  assert.equal(result.title, 'Took the Box and its cable off the desk');
  assert.deepEqual(result.ops[0], { takeAway: { thing: 'box-1' } });
  assert.equal(refused(planned('remove_device', { thing: 'main' })), 'Only a device is taken off this way, not a rack');
  assert.equal(refused(planned('remove_device', { thing: 'x' })), 'There is no thing "x" on this desk');
});

test('a module knob is noted or forgotten, within what the control can show', () => {
  const set = done(planned('set_knob', { instance: 'a', control: 'level', value: 7 }));
  assert.equal(set.racks.get('main')!.instances[0]!.values.level, 7);
  assert.equal(done(planned('forget_knob', { instance: 'a', control: 'level' })).racks.size, 0);
  const no = (value: string | number | boolean) =>
    refused(planned('set_knob', { instance: 'a', control: 'level', value }));
  assert.equal(no(11), 'Value is outside its range');
  assert.equal(no('high'), 'Value is outside its range');
  assert.equal(no(true), 'Value must not be on or off');
  assert.equal(
    refused(planned('set_knob', { instance: 'a', control: 'x', value: 1 })),
    'There is no control "x" on the A',
  );
});

test('a device control changes the desk under the title of turning it', () => {
  const set = done(planned('set_knob', { thing: 'box-1', control: 'volume', value: 3 }));
  assert.deepEqual(set.ops, [{ set: { thing: 'box-1', values: { volume: 3 } } }]);
  assert.equal(set.title, 'Set Box Volume');
  assert.deepEqual(done(planned('forget_knob', { thing: 'box-1', control: 'volume' })).ops, []);
  const no = (control: string, value: number | string) =>
    refused(planned('set_knob', { thing: 'box-1', control, value }));
  assert.equal(no('mode', 'c'), 'Value is not one of the options');
  assert.equal(no('mode', 1), 'Value is not one of the options');
  assert.equal(no('endless', 1), 'The Data has no position to note');
  assert.equal(
    refused(planned('set_knob', { thing: 'main', control: 'volume', value: 1 })),
    'A rack has no controls of its own; name the module',
  );
});

test('reading the desk gives ids with names that can be said', () => {
  const read = done(planned('read_desk', {}, plugged)).value as {
    racks: { rows: { free: number[] }[]; power: string }[];
    modules: { instance: string; name: string; row?: string; jacks: unknown[] }[];
    devices: { thing: string }[];
    cables: { id: string; home: string; tags: string[]; to: { name: string } }[];
    tags: { name: string; cables: string[] }[];
  };
  assert.deepEqual(read.racks[0]!.rows[0]!.free, [52]);
  assert.equal(read.racks[0]!.power, 'power');
  assert.deepEqual([read.modules[0]!.instance, read.modules[0]!.name, read.modules[0]!.row], ['a', 'A', 'r']);
  assert.deepEqual(
    read.devices.map(({ thing }) => thing),
    ['box-1', 'speakers'],
  );
  assert.deepEqual(
    read.cables.map(({ id, home, tags, to }) => [id, home, tags, to.name]),
    [
      ['c1', 'main', ['Audio'], 'B · IN1'],
      ['d1', 'desk', [], 'Box, line'],
    ],
  );
  assert.deepEqual(read.tags[0]!.cables, ['c1']);
});

test('the catalogues are searched by words and cut at the limit', () => {
  const gear = done(planned('find_gear', { text: 'noise' })).value as { gear: string }[];
  assert.deepEqual(
    gear.map(item => item.gear),
    [box.id],
  );
  const library = [{ ...patched().definitions[0]!, id: 'maker/zed', model: 'Zed' }],
    found = done(planned('find_modules', { text: 'zed' }, { ...snapshot(), library })).value as {
      module: string;
      fitsIn: string;
    }[];
  assert.deepEqual(
    found.map(({ module, fitsIn }) => [module, fitsIn]),
    [['maker/zed', 'Top']],
  );
  assert.equal((done(planned('find_modules', { text: 'maker', limit: 2 })).value as unknown[]).length, 2);
});

test('tags of one name are read as one, whichever rack or desk keeps them, and come off under its id', () => {
  const tag = (id: string, label: string, connectionIds: string[]) => ({
    id,
    label,
    annotation: '',
    color: '#333333',
    connectionIds,
  });
  const withTag = (cableId: string, id: string, label: string) => {
    const project = patched(cable(cableId, 'a.out1', 'b.in1'));
    return { ...project, patch: { ...project.patch, paths: [tag(id, label, [cableId])] } };
  };
  const on = snapshot({
    project: withTag('c1', 'p1', 'Audio'),
    other: withTag('c2', 'p2', 'audio'),
    desk: {
      cables: [
        {
          id: 'd1',
          from: { thing: 'main', instance: 'a', port: 'out1' },
          to: { thing: 'box-1', port: 'line' },
          color: '#111111',
          tags: ['t1'],
        },
      ],
      tags: [{ id: 't1', label: 'AUDIO', annotation: '', color: '#444444' }],
    },
  });
  const { tags } = readDesk({}, on).value as { tags: unknown[] };
  assert.deepEqual(tags, [{ id: 'p1', name: 'Audio', color: '#333333', cables: ['c1', 'd1', 'c2'] }]);
});

test('the cable holder is no device: it is not read as one and cannot be taken off', () => {
  const on = snapshot({ desk: { holder: { stand: { x: -40, z: 0 } } } });
  const { devices } = readDesk({}, on).value as { devices: { thing: string }[] };
  assert.deepEqual(
    devices.map(({ thing }) => thing),
    ['box-1', SPEAKERS],
  );
  assert.equal(
    refused(planned('remove_device', { thing: HOLDER }, on)),
    refused(planned('remove_device', { thing: 'x' }, on))!.replace('x', HOLDER),
  );
});

test('why nothing may be changed, first what is being opened', () => {
  const free = { opening: null, visit: false, shown: false, needsReload: false, recovering: false };
  assert.equal(whyNotNow(free), null);
  assert.equal(whyNotNow({ ...free, opening: 'Night', visit: true }), 'Opening Night');
  assert.equal(whyNotNow({ ...free, visit: true, shown: true }), 'Make it yours first');
  assert.equal(whyNotNow({ ...free, shown: true }), 'This is only a look at another state');
  assert.equal(whyNotNow({ ...free, needsReload: true, recovering: true }), 'The project has to be loaded again first');
  assert.equal(whyNotNow({ ...free, recovering: true }), 'An unsaved change is waiting');
});

test('a cable end whose rack is deleted is read without jack or module names', () => {
  const desk = {
    cables: [
      {
        id: 'd9',
        from: { thing: 'other-thing', instance: 'aa', port: 'out1' },
        to: { thing: 'box-1', port: 'line' },
        color: '#111111',
      },
    ],
  };
  const read = (deleted: string[]) => {
    const on = { ...snapshot({ other: secondRack(), desk }), deleted: new Set(deleted) };
    const { cables } = readDesk({}, on).value as { cables: { id: string; from: { name: string } }[] };
    return cables.find(({ id }) => id === 'd9')!.from.name;
  };
  assert.match(read([]), / · /);
  assert.equal(read(['other']), 'a jack that is gone');
});
