import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { pluggedCables } from './plugs.ts';

const jack = (id: string, xMm: number) => ({ id, label: id, direction: 'in', xMm, yMm: 20 });
const cable = (id: string, from: string, to: string) => ({
  id,
  from: { instanceId: 'm', portId: from },
  to: { instanceId: 'm', portId: to },
});
const project = (...connections: object[]) =>
  ({
    definitions: [
      {
        id: 'd',
        manufacturer: 'M',
        model: 'D',
        hp: 20,
        panelHeightMm: 128.5,
        ports: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id, i) => jack(id, 8 + i * 14)),
        controls: [],
        sources: [],
      },
    ],
    instances: [{ id: 'm', definitionId: 'd', status: 'owned', values: {} }],
    case: { banks: [], rows: [], placements: [] },
    patch: { connections, paths: [] },
  }) as unknown as Project;
const modules = new Map([['m', { x: 100, y: 200, width: 101.6, height: 128.5 }]]);
const atA = (...connections: object[]) => pluggedCables(project(...connections), modules).map(({ from }) => from);

test('a single plug sits exactly in its jack', () => {
  const [plug] = atA(cable('1', 'a', 'b'));
  assert.deepEqual([plug.at, plug.level, plug.count, plug.fan], [{ x: 108, y: 220 }, 0, 1, 0]);
});

test('stacked plugs follow the project order, stay visible and send their cables different ways', () => {
  const plugs = atA(cable('1', 'a', 'b'), cable('2', 'a', 'c'), cable('3', 'a', 'd'), cable('4', 'a', 'e'));
  assert.deepEqual(
    plugs.map(plug => [plug.cable.id, plug.level, plug.count]),
    [
      ['1', 0, 4],
      ['2', 1, 4],
      ['3', 2, 4],
      ['4', 3, 4],
    ],
  );
  for (let i = 1; i < plugs.length; i++)
    assert.ok(Math.hypot(plugs[i].at.x - plugs[i - 1].at.x, plugs[i].at.y - plugs[i - 1].at.y) > 2);
  assert.equal(new Set(plugs.map(plug => plug.fan)).size, 4);
});

test('beyond four plugs a stack stops growing', () => {
  const plugs = atA(...['b', 'c', 'd', 'e', 'f', 'g'].map((to, i) => cable(String(i), 'a', to)));
  assert.deepEqual(plugs[5].at, plugs[3].at);
  assert.equal(plugs[5].count, 6);
});
