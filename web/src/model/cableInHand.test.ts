import assert from 'node:assert/strict';
import test from 'node:test';
import {
  continues,
  heldCable,
  makesSense,
  plugIn,
  putsBack,
  recolorHand,
  takeLooseCable,
  takeNewCable,
  type CableInHand,
} from './cableInHand.ts';
import { removeCables } from './commands.ts';
import { jackStack } from './stacks.ts';
import { cable, jack, patched } from './testProject.ts';

const ids = (project: ReturnType<typeof patched>, at: string) =>
  jackStack(project, jack(at))
    .map(({ id }) => id)
    .join(' ');
const like = { color: '#75e1ba' };
const project = patched(
  cable('1', 'a.out1', 'b.in1'),
  cable('2', 'c.out1', 'b.in2'),
  cable('3', 'c.out1', 'd.in1'),
  cable('4', 'd.out1', 'a.in1'),
);

test('a new cable keeps the colour it had in hand and goes on top of a used jack', () => {
  const hand = takeNewCable(jack('b.mult1'), like),
    next = plugIn(project, hand as Parameters<typeof plugIn>[1], jack('c.out1'));
  const added = next.patch.connections.at(-1)!;
  assert.equal(added.color, heldCable(project, hand)!.color);
  assert.equal(ids(next, 'c.out1'), `2 3 ${added.id}`);
});

test('a replugged end goes on top, and the cable keeps everything else', () => {
  const pulled: CableInHand = { kind: 'replug', cableId: '1', side: 'from' },
    next = plugIn(project, pulled as Parameters<typeof plugIn>[1], jack('c.out1'));
  assert.equal(ids(next, 'c.out1'), '2 3 1');
  const { from, ...rest } = next.patch.connections.find(({ id }) => id === '1')!,
    { from: _, ...before } = project.patch.connections[0]!;
  assert.deepEqual(from, jack('c.out1'));
  assert.deepEqual(rest, before);
  assert.deepEqual(next.patch.paths, project.patch.paths);
  assert.deepEqual(
    next.patch.connections.filter(({ id }) => id !== '1'),
    project.patch.connections.slice(1),
    'all other cables stay in order',
  );
});

test('a cable moves in the project only as far as its place in the stack needs', () => {
  const next = plugIn(project, { kind: 'replug', cableId: '4', side: 'from' }, jack('c.out1'));
  assert.deepEqual(
    next.patch.connections.map(({ id }) => id),
    ['1', '2', '3', '4'],
  );
});

test('the same two jacks cannot be connected twice, nor a jack to itself', () => {
  assert.throws(
    () => plugIn(project, takeNewCable(jack('a.out1'), like) as Parameters<typeof plugIn>[1], jack('b.in1')),
    /already have a cable/,
  );
  assert.throws(
    () => plugIn(project, { kind: 'replug', cableId: '2', side: 'to' }, jack('d.in1')),
    /already have a cable/,
  );
  assert.throws(
    () => plugIn(project, takeNewCable(jack('a.out1'), like) as Parameters<typeof plugIn>[1], jack('a.out1')),
    /two different jacks/,
  );
});

test('plugging into its own jacks puts a cable back', () => {
  const pulled: CableInHand = { kind: 'replug', cableId: '1', side: 'to' };
  assert.equal(putsBack(project, pulled, jack('b.in1')), true);
  assert.equal(putsBack(project, pulled, jack('a.out1')), true);
  assert.equal(putsBack(project, pulled, jack('b.in2')), false);
  assert.equal(putsBack(project, takeNewCable(jack('a.out1'), like), jack('a.out1')), true);
  assert.equal(heldCable(removeCables(project, ['1']), pulled), null);
  assert.equal(heldCable({ ...project, instances: [] }, takeNewCable(jack('a.out1'), like)), null);
});

test('a copied cable gets the tags of the original with the same change', () => {
  const next = plugIn(
      project,
      takeNewCable(jack('a.out2'), { color: '#fff', tags: project.patch.paths }) as Parameters<typeof plugIn>[1],
      jack('d.in2'),
    ),
    added = next.patch.connections.at(-1)!;
  assert.deepEqual(next.patch.paths[0]!.connectionIds, ['1', added.id]);
});

test('a pulled plug can get another colour on its way, and then going back is a change', () => {
  const pulled: CableInHand = { kind: 'replug', cableId: '1', side: 'to' },
    painted = recolorHand(pulled, '#000000');
  assert.equal(putsBack(project, pulled, jack('b.in1')), true);
  assert.equal(putsBack(project, painted, jack('b.in1')), false);
  assert.equal(
    plugIn(project, painted as Parameters<typeof plugIn>[1], jack('b.in1')).patch.connections.find(
      ({ id }) => id === '1',
    )!.color,
    '#000000',
  );
});

test('a hand that only changed colour holds the same cable, one that got its first jack does not', () => {
  const loose = takeLooseCable(like),
    first = takeNewCable(jack('a.out1'), like);
  assert.equal(continues(loose, recolorHand(loose, '#fff')), true);
  assert.equal(continues(loose, first), false);
  assert.equal(continues(first, takeNewCable(jack('a.out2'), like)), false);
});

test('an output invites inputs and mults, not other outputs', () => {
  const hand = takeNewCable(jack('a.out1'), like);
  assert.deepEqual(
    ['b.in1', 'b.mult1', 'b.out1', 'a.out1'].map(name => makesSense(project, hand, jack(name))),
    [true, true, false, false],
  );
});
