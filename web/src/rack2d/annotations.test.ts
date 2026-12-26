import assert from 'node:assert/strict';
import test from 'node:test';
import type { Project } from '../generated/contracts.ts';
import { annotate, moduleNames, RULER_PX, type NamedModule } from './annotations.ts';
import type { Camera } from './camera.ts';
import { layoutRack } from './rackLayout.ts';

const definition = (id: string, hp: number) => ({
  id,
  manufacturer: 'M',
  model: id,
  hp,
  panelHeightMm: 128.5,
  ports: [],
  controls: [],
  sources: [],
});
const project = {
  definitions: [definition('Wide module', 40), definition('Narrow module', 4), definition('Parked', 4)],
  instances: ['Wide module', 'Narrow module', 'Parked'].map(id => ({
    id,
    definitionId: id,
    status: id === 'Parked' ? 'off-rack' : 'owned',
    values: {},
  })),
  case: {
    banks: [],
    rows: [1, 2].map(n => ({ id: `r${n}`, bankId: 'b', label: 'Row', capacityHp: 60, pitchMm: 133.35, offsetMm: 0 })),
    placements: [
      { instanceId: 'Wide module', rowId: 'r1', xHp: 0 },
      { instanceId: 'Narrow module', rowId: 'r1', xHp: 44 },
    ],
  },
  patch: { connections: [], paths: [] },
} as unknown as Project;
const layout = layoutRack(project),
  view = { width: 1200, height: 800 };
const modules: NamedModule[] = [...layout.modules].map(([id, bounds]) => ({
  id,
  names: [id],
  bounds,
  onDesk: id === 'Parked',
}));
const measure = (text: string, px: number) => text.length * px * 0.6;
const at = (camera: Camera, hoveredId: string | null = null) =>
  annotate({ layout, modules, camera, view, measure, hoveredId, rulers: true });

test('a name is shown whole or not at all, and the narrow one appears on hover and further in', () => {
  const far = { x: 200, y: 60, scale: 1.1 };
  assert.deepEqual(
    at(far).titles.map(title => title.text),
    ['Wide module', 'Parked'],
  );
  assert.equal(at(far, 'Narrow module').hovered?.text, 'Narrow module');
  assert.equal(at(far, 'Wide module').hovered, null);
  assert.ok(at({ x: -1000, y: 60, scale: 6 }).titles.some(title => title.text === 'Narrow module'));
});

test('names, rows and ruler stay at the edge while their own place is out of view', () => {
  const { titles, rows, ruler } = at({ x: -300, y: -300, scale: 6 });
  const wide = titles.find(title => title.id === 'Wide module')!;
  assert.ok(wide.pinned && wide.y > RULER_PX && wide.y < 60);
  assert.deepEqual([ruler?.x, ruler?.y, ruler?.width], [0, 0, 1200]);
  assert.ok(rows[0].upright && rows[0].x === 0 && rows[0].y > 0 && rows[0].y < view.height);
});

test('nothing written stays at the edge under what lies over the top', () => {
  const top = 84,
    { titles, rows, ruler } = annotate({
      layout,
      modules,
      camera: { x: -300, y: -300, scale: 6 },
      view,
      measure,
      hoveredId: null,
      rulers: true,
      top,
    });
  assert.equal(ruler?.y, top - RULER_PX);
  assert.ok(titles.length > 0 && titles.every(title => title.y > top));
  assert.ok(rows.every(row => row.y > top));
});

test('ruler numbers keep a readable distance at every zoom and end with the capacity', () => {
  for (const scale of [0.4, 0.8, 1.5, 3, 9, 40]) {
    const labels = at({ x: 0, y: 40, scale }).ruler!.ticks.filter(tick => tick.label);
    for (let i = 1; i < labels.length; i++) assert.ok(labels[i].x - labels[i - 1].x >= 33.9, `scale ${scale}`);
  }
  assert.equal(at({ x: 100, y: 40, scale: 1 }).ruler!.ticks.at(-1)!.label, '60 HP');
});

test('a variant in brackets may go before the name does', () => {
  assert.deepEqual(moduleNames('SM-1 (Battleship Grey)'), ['SM-1 (Battleship Grey)', 'SM-1']);
  assert.deepEqual(moduleNames('Metropolix - Black Panel'), ['Metropolix - Black Panel', 'Metropolix']);
  assert.deepEqual(moduleNames('A-140'), ['A-140']);
});

test('rows with the same name are numbered, free space is found, and the desk lies beside the case', () => {
  assert.deepEqual(
    layout.rows.map(row => row.name),
    ['Row 1', 'Row 2'],
  );
  assert.deepEqual(layout.rows[0].gaps, [
    { xHp: 40, hp: 4 },
    { xHp: 48, hp: 12 },
  ]);
  const parked = layout.modules.get('Parked')!;
  assert.ok(parked.x > layout.caseBounds.x + layout.caseBounds.width);
  assert.equal(parked.y, layout.rows[0].bounds.y);
});
