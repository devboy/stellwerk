import assert from 'node:assert/strict';
import test from 'node:test';
import { SHALLOW_FORMATS, type Project } from '../generated/contracts.ts';
import { newInstance, type ModulesInHand } from '../model/moduleInHand.ts';
import { patched } from '../model/testProject.ts';
import { roomFor } from './noRoom.ts';

/** Four modules of 8 HP in one row of 84 HP, and a module type of this width in the hand. */
function holding(hp: number, capacityHp = 84): [Project, ModulesInHand] {
  const base = patched(),
    added = newInstance('def-wide');
  const project: Project = {
    ...base,
    definitions: [...base.definitions, { ...base.definitions[0]!, id: 'def-wide', hp }],
    instances: [...base.instances, added],
    case: { ...base.case, rows: [{ ...base.case.rows[0]!, capacityHp }] },
  };
  return [project, { ids: [added.id], leader: added.id, grip: null, added: [added], formation: null, turned: false }];
}

test('there is room while the free HP of a row take it, even in pieces', () => {
  assert.deepEqual(roomFor(...holding(52)), { room: true });
});

test('without room, the next common width that would take it is named', () => {
  assert.deepEqual(roomFor(...holding(60)), { room: false, widerHp: 104 });
  assert.deepEqual(roomFor(...holding(100)), { room: false, widerHp: 168 });
  assert.deepEqual(roomFor(...holding(150)), { room: false, widerHp: 182 });
  assert.deepEqual(roomFor(...holding(190)), { room: false, widerHp: null });
});

test('modules in the hand that were in the rack leave their places free', () => {
  const [project] = holding(8, 32);
  const carried: ModulesInHand = { ids: ['a'], leader: 'a', grip: null, added: [], formation: null, turned: false };
  assert.deepEqual(roomFor(project, carried), { room: true });
});

test('a case with no row of the module’s format offers no wider one', () => {
  const [project, hand] = holding(8),
    shallow = SHALLOW_FORMATS['1u-intellijel'].panelHeightMm;
  const definitions = project.definitions.map(item =>
    item.id === 'def-wide' ? { ...item, panelHeightMm: shallow } : item,
  );
  assert.deepEqual(roomFor({ ...project, definitions }, hand), { room: false, widerHp: null });
});
