import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Definition, Instance } from '../generated/contracts.ts';
import { describePanelHardware } from './hardwareParts.ts';
import { createPicker, type PickPanel } from './picker.ts';
import { extrusionBlocker, slabBlocker, turnedBoxBlocker } from './rayBlockers.ts';

const definition = {
  id: 'd',
  manufacturer: 'M',
  model: 'D',
  variant: '',
  hp: 12,
  panelHeightMm: 128.5,
  sources: [],
  ports: [{ id: 'in', label: 'In', xMm: 10, yMm: 100, direction: 'in' }],
  controls: [
    { id: 'outer', label: 'Outer', kind: 'knob', xMm: 30, yMm: 40, diameterMm: 20 },
    { id: 'inner', label: 'Inner', kind: 'knob', xMm: 30, yMm: 40, diameterMm: 10 },
    { id: 'pad', label: 'Pad', kind: 'button', physicalType: 'touchpad', xMm: 45, yMm: 100, diameterMm: 10 },
    { id: 'fader', label: 'Fader', kind: 'fader', xMm: 52, yMm: 60 },
  ],
} as unknown as Definition;
const instance = { id: 'x', definitionId: 'd', status: 'owned', values: {} } as Instance;
const { sites, outlines } = describePanelHardware(definition, instance);
const REACH = 0.004;

function panel(instanceId: string, place: (object: THREE.Object3D) => void = () => {}): PickPanel {
  const object = new THREE.Object3D();
  place(object);
  object.updateMatrixWorld(true);
  return { instanceId, object, width: 12 * 5.08, height: 128.5, sites, outlines, movable: true };
}
const down = (x: number, y: number, z = 500) => new THREE.Ray(new THREE.Vector3(x, y, z), new THREE.Vector3(0, 0, -1));
function pickerFor(...panels: PickPanel[]) {
  const picker = createPicker();
  picker.setPanels(panels);
  return picker;
}

test('resolves jacks, touchpads, faders and both tiers of a concentric knob', () => {
  const picker = pickerFor(panel('a'));
  const at = (x: number, y: number) => picker.pick(down(x, y), REACH).site?.site.id;
  assert.equal(at(10, -100), 'in');
  assert.equal(at(47, -101), 'pad');
  assert.equal(at(52, -66), 'fader');
  assert.equal(at(30, -40), 'inner');
  assert.equal(at(34, -40), 'inner');
  assert.equal(at(38, -40), 'outer');
  const blank = picker.pick(down(25, -80), REACH);
  assert.equal(blank.site, null);
  assert.equal(blank.surface?.panel.instanceId, 'a');
});

test('a knob on an oval pad takes the pointer where it is, the pad the rest of its round face only', () => {
  const at = { xMm: 30, yMm: 60 };
  const stacked = {
    ...definition,
    ports: [],
    controls: [
      { ...at, id: 'knob', label: '', kind: 'knob', diameterMm: 14 },
      {
        ...at,
        id: 'reel',
        label: '',
        kind: 'button',
        physicalType: 'touchpad',
        keycap: { widthMm: 40, heightMm: 40, oval: true, flat: true },
      },
    ],
  } as unknown as Definition;
  const built = describePanelHardware(stacked, instance);
  const picker = pickerFor({ ...panel('a'), sites: built.sites, outlines: built.outlines });
  const hit = (x: number, y: number) => picker.pick(down(x, y), 0).site?.site.id;
  assert.equal(hit(30, -60), 'knob');
  assert.equal(hit(36, -60), 'knob');
  assert.equal(hit(38, -60), 'reel');
  assert.equal(hit(43, -73), 'reel');
  assert.equal(hit(46, -76), undefined);
});

test('a slanted ray meets the raised side of a knob before the panel behind it', () => {
  const picker = pickerFor(panel('a'));
  const target = new THREE.Vector3(20.2, -40, 6),
    origin = new THREE.Vector3(-300, -40, 160);
  assert.equal(
    picker.pick(new THREE.Ray(origin, target.clone().sub(origin).normalize()), REACH).site?.site.id,
    'outer',
  );
});

test('a tilted slot is hit along its slant and not in the corners of the box around it, in 3D and by its outline', () => {
  const slant = {
    ...definition,
    controls: [{ id: 'slant', label: '', kind: 'fader', xMm: 30, yMm: 60, angleDeg: 45, travelMm: 30, diameterMm: 4 }],
  } as unknown as Definition;
  const built = describePanelHardware(slant, instance);
  const picker = pickerFor({ ...panel('a'), sites: built.sites, outlines: built.outlines });
  const hit = (x: number, y: number) => picker.pick(down(x, y), 0).site?.site.id;
  assert.equal(hit(38, -52), 'slant');
  assert.equal(hit(22, -68), 'slant');
  assert.equal(hit(38, -68), undefined);
  assert.equal(hit(22, -52), undefined);
});

test('follows modules turned by 180 degrees', () => {
  const picker = pickerFor(
    panel('a', object => {
      object.rotation.z = Math.PI;
      object.position.set(12 * 5.08, -128.5, 0);
    }),
  );
  assert.equal(picker.pick(down(12 * 5.08 - 10, -28.5), REACH).site?.site.id, 'in');
  assert.equal(picker.pick(down(10, -100), REACH).site, null);
});

test('near misses snap to the closest site within the pointer slop only', () => {
  const picker = pickerFor(panel('a'));
  assert.equal(picker.pick(down(10, -105.2), 0.012).site?.site.id, 'in');
  assert.equal(picker.pick(down(10, -105.2), 0.001).site, null);
});

test('hardware behind another module, a solid or the back of its own panel is not reachable', () => {
  const front = panel('front', object => object.position.set(0, 0, 60));
  assert.equal(pickerFor(panel('a'), { ...front, sites: [] }).pick(down(10, -100), REACH).site, null);
  const blocked = pickerFor(panel('a'));
  blocked.setBlockers([slabBlocker({ minX: -50, maxX: 100, minZ: 20, maxZ: 30 }, -200, 10)]);
  assert.deepEqual(blocked.pick(down(10, -100), REACH), { surface: null, site: null });
  const behind = new THREE.Ray(new THREE.Vector3(10, -100, -500), new THREE.Vector3(0, 0, 1));
  assert.deepEqual(pickerFor(panel('a')).pick(behind, REACH), { surface: null, site: null });
});

test('solids report the distance to their first face', () => {
  const profile = [
    { y: 0, z: 0 },
    { y: 100, z: 0 },
    { y: 100, z: -50 },
    { y: 0, z: -50 },
  ];
  const box = extrusionBlocker(profile, -10, 10);
  assert.equal(box(down(0, 50)), 500);
  assert.equal(box(down(11, 50)), Infinity);
  assert.equal(box(new THREE.Ray(new THREE.Vector3(60, 50, -20), new THREE.Vector3(-1, 0, 0))), 50);
  const turned = turnedBoxBlocker({ x: 0, y: 0, z: 0 }, { x: 100, y: 10, z: 20 }, Math.PI / 2);
  assert.ok(Math.abs(turned(down(0, 0)) - 450) < 1e-6);
  assert.equal(turned(down(30, 0)), Infinity);
});

test('the ring under the pointer names the jack, whatever stands in front of it, and the nearest where rings overlap', () => {
  const jack = sites.find(({ id }) => id === 'in')!,
    close = { ...jack, id: 'close', x: jack.x + 8 } as typeof jack,
    knob = { ...sites.find(({ id }) => id === 'outer')!, x: jack.x, y: jack.y } as typeof jack;
  const picker = pickerFor({ ...panel('a'), sites: [knob, jack, close] }),
    at = (x: number) => picker.ring(down(x, -100))?.site.id ?? null;
  assert.deepEqual(
    [at(10), at(13.9), at(14.1), at(18), at(23), at(23.5)],
    ['in', 'in', 'close', 'close', 'close', null],
  );
  const covered = pickerFor(panel('a'), {
    ...panel('b', object => {
      object.position.z = 50;
    }),
    sites: [],
  });
  assert.equal(covered.ring(down(10, -100)), null);
});

test('what stands deep in a panel is found at its own height, through a gap in the panel before it', () => {
  const deep = describePanelHardware(definition, instance, () => 28),
    top = { ...panel('top'), sites: deep.sites, outlines: deep.outlines },
    [knob] = deep.sites.filter(({ kind }) => kind === 'control').sort((a, b) => b.volume!.depth - a.volume!.depth) as [
      (typeof deep.sites)[number],
    ];
  const from = new THREE.Vector3(knob.x, knob.y - 100, 20),
    onto = new THREE.Vector3(knob.x, knob.y, knob.base + knob.volume!.depth);
  const ray = new THREE.Ray(from, onto.sub(from).normalize());
  assert.equal(pickerFor(top).pick(ray, 0).site?.site.id, knob.id);
  // A front that faces the pointer, halfway to the knob.
  const front = (covers: () => boolean) => ({
    ...panel('front', object => {
      object.position.set(knob.x - 25, knob.y - 50, 30);
      object.rotation.x = Math.PI / 2;
    }),
    sites: [],
    covers,
  });
  assert.equal(
    pickerFor(
      top,
      front(() => true),
    ).pick(ray, 0).site,
    null,
  );
  assert.equal(
    pickerFor(
      top,
      front(() => false),
    ).pick(ray, 0).site?.site.id,
    knob.id,
  );
});
