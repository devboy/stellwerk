import assert from 'node:assert/strict';
import test from 'node:test';
import { choosePatchTarget, type PatchCandidates } from './patchTarget.ts';

const all = (exact: boolean) =>
  ({
    jack: { target: 'jack', exact },
    control: { target: 'control', exact },
    plug: { target: { on: 'plug', cableId: 'c', side: 'to', endpoint: { instanceId: 'm', portId: 'p' } }, exact },
    cable: { target: { on: 'cable', cableId: 'c' }, exact },
    panel: 'panel',
  }) satisfies PatchCandidates<string, string>;
const chosen = (candidates: PatchCandidates<string, string>) => {
  const target = choosePatchTarget(candidates);
  return typeof target === 'string' ? target : target.on;
};

test('a jack comes before a plug, a plug before a cable, a cable before the module', () => {
  const { jack, plug, cable, panel } = { ...all(true), plug: all(false).plug };
  assert.equal(chosen({ jack, plug, cable, panel }), 'jack');
  assert.equal(chosen({ plug, cable, panel }), 'plug');
  assert.equal(chosen({ cable, panel }), 'cable');
  assert.equal(chosen({ panel }), 'panel');
});

test('the forgiving area of a cable never takes a jack or a knob from under the pointer', () => {
  const near = all(false),
    on = all(true);
  assert.equal(chosen({ jack: on.jack, cable: near.cable, panel: 'panel' }), 'jack');
  assert.equal(chosen({ jack: on.jack, cable: on.cable, panel: 'panel' }), 'jack');
  assert.equal(chosen({ control: on.control, cable: near.cable, panel: 'panel' }), 'control');
  assert.equal(chosen({ control: near.control, cable: near.cable, panel: 'panel' }), 'cable');
  assert.equal(chosen({ cable: near.cable, panel: 'panel' }), 'cable');
});

test('a plug the pointer is on covers the jack behind it', () => {
  assert.equal(chosen(all(true)), 'plug');
});

test('while cables are being collected, a cable close by wins over everything behind it', () => {
  const near = all(false),
    on = all(true);
  for (const site of [{ jack: on.jack }, { control: on.control }, {}])
    assert.equal(choosePatchTarget({ ...site, cable: near.cable, panel: 'panel' }, true), near.cable.target);
  assert.equal(choosePatchTarget({ jack: on.jack, panel: 'panel' }, true), 'jack');
});
