import assert from 'node:assert/strict';
import test from 'node:test';
import { SPEAKERS } from '../../generated/contracts.ts';
import { bringTagsToDesk } from '../desk/cableTags.ts';
import { patched } from '../testProject.ts';
import { EDITS, type Edit, type EditName, type ParamsOf } from './list.ts';
import { needsOf } from './plan.ts';
import { done, planned, rackless, refused } from './testSnapshot.ts';

const NO_RACK = 'There is no rack on this desk';
const usb = { from: { thing: 'box-1', jack: 'usb' }, to: { thing: 'box-2', jack: 'usb' } };

/** What each edit of the list is tried with, and whether it can be done where there is no rack. */
const TRIED: { [N in EditName]: { params: ParamsOf<N>; works: boolean } } = {
  read_desk: { params: {}, works: true },
  find_modules: { params: { text: '' }, works: true },
  find_gear: { params: { text: 'noise' }, works: true },
  add_module: { params: { module: 'maker/zed' }, works: false },
  remove_module: { params: { instances: ['a'] }, works: false },
  move_module: { params: { instances: ['a'], row: 'top', hp: 0 }, works: false },
  add_device: { params: { gear: 'maker/box' }, works: true },
  remove_device: { params: { thing: 'box-2' }, works: true },
  rename_desk: { params: { name: 'Live set' }, works: true },
  plug_cable: { params: usb, works: true },
  replug_cable: { params: { cable: 'd1', ...usb }, works: true },
  unplug_cable: { params: { cables: ['d1'] }, works: true },
  color_cable: { params: { cables: ['d1'], color: '#222222' }, works: true },
  tag_cable: { params: { cables: ['d1'], tags: ['Gate'] }, works: true },
  untag_cable: { params: { cables: ['d1'], tag: 'Audio' }, works: true },
  set_knob: { params: { thing: 'box-1', control: 'volume', value: 3 }, works: true },
  forget_knob: { params: { thing: 'box-1', control: 'volume' }, works: true },
};

test('every edit of the list, on a desk without a rack, does its work or says that there is none', () => {
  for (const { name, reads } of EDITS) {
    assert.ok(TRIED[name], `say here what ${name} does without a rack`);
    const { params, works } = TRIED[name],
      on = rackless();
    needsOf({ name, params } as Edit, on);
    const result = planned(name, params, on);
    if (!works) {
      assert.equal(refused(result), NO_RACK, name);
      continue;
    }
    const { ops, racks, value } = done(result);
    assert.equal(racks.size, 0, name);
    assert.ok(reads ? value : ops.length, `${name} does its work`);
  }
});

test('whatever means a module of a rack says that there is none', () => {
  const ofModule = { instance: 'a', jack: 'out1' };
  for (const result of [
    planned('plug_cable', { from: ofModule, to: usb.to }, rackless()),
    planned('replug_cable', { cable: 'd1', from: usb.from, to: ofModule }, rackless()),
    planned('set_knob', { instance: 'a', control: 'level', value: 1 }, rackless()),
    planned('forget_knob', { instance: 'a', control: 'level' }, rackless()),
    planned('add_module', { module: 'maker/zed', rack: 'main' }, rackless()),
  ])
    assert.equal(refused(result), NO_RACK);
});

test('nothing is fetched for a module that no rack can take', () => {
  const edit = { name: 'add_module', params: { module: 'maker/zed' } } as const;
  assert.deepEqual(needsOf(edit, rackless()).modules, []);
});

test('the desk is read without racks and modules, each tag once', () => {
  const read = done(planned('read_desk', {}, rackless())).value as {
    racks: unknown[];
    modules: unknown[];
    devices: { thing: string }[];
    cables: { id: string; home: string; tags: string[] }[];
    tags: unknown[];
  };
  assert.deepEqual([read.racks, read.modules], [[], []]);
  assert.deepEqual(
    read.devices.map(({ thing }) => thing),
    ['box-1', 'box-2', SPEAKERS],
  );
  assert.deepEqual(
    read.cables.map(({ id, home, tags }) => [id, home, tags]),
    [['d1', 'desk', ['Audio']]],
  );
  assert.deepEqual(read.tags, [{ id: 't1', name: 'Audio', color: '#444444', cables: ['d1'] }]);
});

test('the library is searched without saying what fits, and "fits" leaves nothing out', () => {
  const library = [{ ...patched().definitions[0]!, id: 'maker/zed', model: 'Zed' }];
  const found = done(planned('find_modules', { text: 'zed fits' }, rackless({ library }))).value as object[];
  assert.equal(found.length, 1);
  assert.ok(!('fitsIn' in found[0]!));
});

test('a cable between devices is coloured and tagged on the desk', () => {
  assert.deepEqual(done(planned('color_cable', { cables: ['d1'], color: '#222222' }, rackless())).ops, [
    { style: { cable: 'd1', color: '#222222', annotation: undefined } },
  ]);
  const { ops, racks } = done(planned('tag_cable', { cables: ['d1'], tags: ['Gate'] }, rackless()));
  assert.equal(racks.size, 0);
  assert.deepEqual(
    ops.map(op => [op.tag!.tag.label, op.tag!.tag.connectionIds]),
    [['Gate', ['d1']]],
  );
  const [taken] = done(planned('untag_cable', { cables: ['d1'], tag: 'audio' }, rackless())).ops;
  assert.deepEqual([taken!.tag!.tag.id, taken!.tag!.tag.connectionIds], ['t1', []]);
});

test('a new cable between devices takes the tags it is given', () => {
  const brings = [{ id: 'r', label: 'Gate', annotation: '', color: '#ffffff', connectionIds: [] }];
  const { ops, value } = done(planned('plug_cable', usb, rackless({ brings })));
  assert.deepEqual(
    ops.flatMap(op => (op.tag ? [[op.tag.tag.label, op.tag.tag.connectionIds]] : [])),
    [['Gate', [value]]],
  );
});

test('a new tag on no cable stays on the desk', () => {
  const tag = { id: 'r', label: 'Gate', annotation: '', color: '#ffffff', connectionIds: [] };
  assert.deepEqual(
    bringTagsToDesk(null, rackless().desk, [tag], () => 'new'),
    [{ tag: { tag: { ...tag, id: 'new' } } }],
  );
});
