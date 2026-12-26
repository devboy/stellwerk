import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project, Rails } from '../../generated/contracts.ts';
import { drawWords, sumWords, withRail } from '../../model/power.ts';
import { patched } from '../../model/testProject.ts';
import { rackDepth } from './rackDepth.ts';
import { rackPower } from './rackPower.ts';

/** Rack modules a to d, each with its own definition. */
function rack(draws: Record<string, Rails | 'passive' | undefined>, supplyMa?: Rails): Project {
  const project = patched();
  for (const definition of project.definitions) {
    const draw = draws[definition.id.slice(4)];
    if (draw === 'passive') definition.passive = true;
    else if (draw) definition.power = draw;
  }
  if (supplyMa) project.case.limits = { supplyMa };
  return project;
}
const full = (plus12Ma: number, minus12Ma = 0, plus5Ma = 0): Rails => ({ plus12Ma, minus12Ma, plus5Ma });
const words = (project: Project) => rackPower(project).rails.map(({ sum }) => sumWords(sum));
const take = (project: Project, id: string, change: { status?: 'planned'; offRack?: boolean }) => {
  if (change.status) project.instances.find(item => item.id === id)!.status = change.status;
  if (change.offRack) {
    project.instances.find(item => item.id === id)!.status = 'off-rack';
    project.case.placements = project.case.placements.filter(({ instanceId }) => instanceId !== id);
  }
};

test('an unknown value makes its rail a least sum and names the module', () => {
  const project = rack({ a: full(10, 5), b: { plus12Ma: 20 }, c: full(1.1) });
  assert.deepEqual(words(project), ['at least 32 mA', 'at least 5 mA', 'at least 0 mA']);
  assert.deepEqual(rackPower(project).inRack.missing.length, 2);
});

test('a rail nobody knows has no sum', () => {
  assert.deepEqual(words(rack({})), ['not known', 'not known', 'not known']);
});

test('passive modules draw nothing and miss nothing', () => {
  const project = rack({ a: 'passive', b: full(30), c: 'passive', d: 'passive' });
  assert.deepEqual(words(project), ['30 mA', '0 mA', '0 mA']);
  assert.deepEqual(rackPower(project).inRack.missing, []);
});

test('several of one module count each time', () => {
  const project = rack({ a: full(10), b: full(1), c: full(1), d: full(1) });
  for (const instance of project.instances) instance.definitionId = 'def-a';
  assert.equal(rackPower(project).rails[0]!.sum.ma, 40);
});

test('modules on the desk and planned ones do not count, but are summed apart', () => {
  const project = rack({ a: full(10), b: full(20), c: full(40) });
  take(project, 'b', { offRack: true });
  take(project, 'c', { status: 'planned' });
  const { inRack, onDesk, planned, waiting } = rackPower(project);
  assert.deepEqual([waiting.count, waiting.rails.plus12Ma.ma], [2, 60]);
  assert.deepEqual(
    [inRack.count, inRack.rails.plus12Ma.ma, onDesk.rails.plus12Ma.ma, planned.rails.plus12Ma.ma],
    [2, 10, 20, 40],
  );
  assert.equal(inRack.missing.length, 1);
});

test('a rail is near its supply from 80 percent and over it only beyond all of it', () => {
  const load = (ma: number) => rackPower(rack({ a: full(ma) }, { plus12Ma: 100 })).rails[0]!.load;
  assert.deepEqual([79, 80, 100, 101].map(load), ['fine', 'near', 'near', 'over']);
  assert.equal(rackPower(rack({ a: full(1) }, { plus12Ma: 100 })).rails[1]!.load, undefined);
});

test('depth warns only where both numbers are known', () => {
  const project = rack({});
  const [a, b, c] = project.definitions;
  a!.depthMm = 90;
  b!.depthMm = 50;
  c!.depthMm = 40;
  const before = rackDepth(project);
  assert.deepEqual([before.tooDeep, before.notAboveSupply], [[], []]);
  project.case.limits = { moduleDepthMm: 80, depthAboveSupplyMm: 40 };
  const { tooDeep, notAboveSupply, unknown } = rackDepth(project);
  assert.deepEqual([tooDeep.map(({ depthMm }) => depthMm), notAboveSupply.length, unknown.length], [[90], 1, 1]);
  // A shallow part of the case takes less than the case does as a whole.
  project.case.banks = [...new Set(project.case.rows.map(row => row.bankId))].map(id => ({
    id,
    label: 'Upright',
    tiltDeg: 0,
    xMm: 0,
    yMm: 0,
    zMm: 0,
    wallDepthMm: 45,
  }));
  const shallow = rackDepth(project);
  assert.deepEqual(
    shallow.tooDeep.map(({ depthMm, limitMm }) => [depthMm, limitMm]),
    [
      [90, 45],
      [50, 45],
    ],
  );
});

test('current is said in whole mA, rounded up', () => {
  assert.deepEqual(words(rack({ a: full(0.1, 799.5), b: full(0.2), c: full(0), d: full(0) })), [
    '1 mA',
    '800 mA',
    '0 mA',
  ]);
  assert.equal(drawWords({ plus12Ma: 12.4, minus12Ma: 0, plus5Ma: 0 }), '13 mA at +12 V, 0 mA at −12 V, 0 mA at +5 V');
});

test('an emptied rail is unknown again, and unknown rails are said', () => {
  assert.equal(withRail({ plus12Ma: 1 }, 'plus12Ma', undefined), undefined);
  assert.equal(drawWords({ plus12Ma: 60, minus12Ma: 0 }), '60 mA at +12 V, 0 mA at −12 V, +5 V unknown');
});
