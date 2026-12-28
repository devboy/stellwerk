import { puttingDown } from './modules.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { cable, patched } from '../testProject.ts';
import { done, planned, refused, secondRack, snapshot } from './testSnapshot.ts';

// Four modules of 8 HP at 0, 8, 16 and 24 in a row of 84 HP.
const places = (project: Project) =>
  Object.fromEntries(project.case.placements.map(({ instanceId, xHp }) => [instanceId, xHp]));
const locked = (...ids: string[]) => {
  const project = patched();
  for (const instance of project.instances) if (ids.includes(instance.id)) instance.locked = true;
  return project;
};

test('adding takes the first place that fits, and a given place pushes as the hand does', () => {
  const result = done(planned('add_module', { module: 'def-a' })),
    project = result.racks.get('main')!;
  assert.equal(places(project)[result.value as string], 32);
  assert.equal(project.instances.at(-1)!.status, 'owned');
  assert.equal(result.title, undefined);

  const pushed = done(planned('add_module', { module: 'def-a', row: 'r', hp: 0 }));
  assert.equal(places(pushed.racks.get('main')!)[pushed.value as string], 0);
});

test('adding brings the library module into the rack and into another rack of the desk', () => {
  const library = [{ ...patched().definitions[0]!, id: 'maker/new', model: 'New' }],
    result = done(
      planned(
        'add_module',
        { module: 'maker/new', rack: 'other', turned: true },
        { ...snapshot({ other: secondRack() }), library },
      ),
    ),
    project = result.racks.get('other')!;
  assert.deepEqual([...result.racks.keys()], ['other']);
  assert.ok(project.definitions.some(({ id }) => id === 'maker/new'));
  assert.equal(project.instances.at(-1)!.rotationDeg, 180);
});

test('adding is refused for what is not there, what does not fit and where there is no room', () => {
  assert.equal(refused(planned('add_module', { module: 'nope' })), 'There is no module "nope".');
  assert.equal(refused(planned('add_module', { module: 'def-a', rack: 'nope' })), 'There is no rack "nope".');
  assert.equal(refused(planned('add_module', { module: 'def-a', row: 'nope' })), 'Choose a rack row.');
  assert.equal(refused(planned('add_module', { module: 'def-a', variant: 'gold' })), 'A has no faceplate "gold"');
  assert.equal(refused(planned('add_module', { module: 'def-a', hp: 2 })), 'No free place for A #2');
  const tight = patched();
  tight.case.rows[0]!.capacityHp = 36;
  assert.equal(
    refused(planned('add_module', { module: 'def-a' }, snapshot({ project: tight }))),
    'No free place for A #2',
  );
  assert.equal(
    refused(planned('add_module', { module: 'def-a', row: 'r', hp: 0 }, snapshot({ project: tight }))),
    'Top needs 4 HP more',
  );
});

test('moving keeps a block together, and back in place changes nothing', () => {
  const moved = done(planned('move_module', { instances: ['b', 'c'], row: 'r', hp: 40 }));
  assert.deepEqual(places(moved.racks.get('main')!), { a: 0, b: 40, c: 48, d: 24 });
  assert.equal(done(planned('move_module', { instances: ['b'], row: 'r', hp: 8 })).racks.size, 0);
});

test('moving a locked module is refused as picking it up is', () => {
  const result = planned(
    'move_module',
    { instances: ['a', 'b'], row: 'r', hp: 40 },
    snapshot({ project: locked('b') }),
  );
  assert.deepEqual(result, { refused: 'B is locked', why: 'module-locked' });
});

test('moving is refused into a full row, into no row, and over two racks', () => {
  const narrow = patched();
  narrow.case.rows.push({ ...narrow.case.rows[0]!, id: 's', label: 'Low', capacityHp: 4 });
  assert.equal(
    refused(planned('move_module', { instances: ['a'], row: 's', hp: 0 }, snapshot({ project: narrow }))),
    'Low needs 4 HP more',
  );
  assert.equal(refused(planned('move_module', { instances: ['a'], row: 'x', hp: 0 })), 'Choose a rack row.');
  const two = snapshot({ other: secondRack() });
  assert.equal(
    refused(planned('move_module', { instances: ['a', 'aa'], row: 'r', hp: 40 }, two)),
    'Modules move within one rack',
  );
  assert.equal(
    refused(planned('move_module', { instances: ['zz'], row: 'r', hp: 0 })),
    'There is no module "zz" on this desk',
  );
});

test('removing takes the cables along, over racks in one step', () => {
  const project = patched(cable('c1', 'a.out1', 'b.in1')),
    result = done(planned('remove_module', { instances: ['a', 'bb'] }, snapshot({ project, other: secondRack() })));
  assert.deepEqual([...result.racks.keys()], ['main', 'other']);
  assert.equal(result.racks.get('main')!.patch.connections.length, 0);
  assert.ok(!result.racks.get('other')!.instances.some(({ id }) => id === 'bb'));
});

test('a locked module is not removed, however many there are', () => {
  const remove = (ids: string[], project: Project) =>
    planned('remove_module', { instances: ids }, snapshot({ project }));
  assert.deepEqual(remove(['a', 'b'], locked('b')), {
    refused: 'B is locked. Unlock to change.',
    why: 'module-locked',
  });
  assert.equal(refused(remove(['a', 'b'], locked('a', 'b'))), '2 modules are locked. Unlock to change.');
});

test('a copy whose faceplate is no longer on offer is not said as an edit, which would leave it without', () => {
  const project = patched(),
    { id: definitionId } = project.definitions[0]!;
  const copy = (variant?: string) =>
    puttingDown(
      project,
      {
        ids: ['new'],
        leader: 'new',
        grip: null,
        added: [{ id: 'new', definitionId, status: 'off-rack', values: {}, ...(variant && { variant }) }],
        formation: null,
        turned: false,
      },
      { on: 'row', rowId: project.case.rows[0]!.id, xHp: 40 },
    );
  assert.equal(copy()?.name, 'add_module');
  assert.equal(copy('gone'), null);
});
