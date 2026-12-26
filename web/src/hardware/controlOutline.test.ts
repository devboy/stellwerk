import assert from 'node:assert/strict';
import test from 'node:test';
import type { Control, Definition, Instance, Port } from '../generated/contracts.ts';
import { describePanelHardware } from '../rack3d/hardwareParts.ts';
import { turnedBy } from './controlFootprint.ts';
import { libraryModules } from '../model/testLibrary.ts';
import { anchorOutlines, halfExtents, smallerOnTop, type AnchorOutline, type Outline } from './controlOutline.ts';

const instance = { id: 'x', definitionId: 'd', status: 'owned', values: {} } as Instance;

const module = (controls: Partial<Control>[], ports: Partial<Port>[] = []) =>
  ({
    id: 'd',
    manufacturer: '',
    model: '',
    variant: '',
    hp: 20,
    panelHeightMm: 128.5,
    sources: [],
    ports: ports.map((port, index) => ({ id: `p${index}`, label: '', direction: 'in', ...port })),
    controls: controls.map((control, index) => ({ id: `c${index}`, label: '', kind: 'knob', ...control })),
  }) as unknown as Definition;
const contains = (outline: Outline, dx: number, dy: number) => {
  if (outline.shape === 'circle')
    return Math.hypot(dx, dy) < outline.radiusMm - 1e-6 && Math.hypot(dx, dy) >= outline.innerRadiusMm;
  const [across, along] = turnedBy(outline.angleDeg, dx, dy);
  const { halfWidthMm: x, halfHeightMm: y, cornerMm } = outline;
  return (
    Math.abs(across) < x - 1e-6 &&
    Math.abs(along) < y - 1e-6 &&
    Math.hypot(Math.max(0, Math.abs(across) - x + cornerMm), Math.max(0, Math.abs(along) - y + cornerMm)) <= cornerMm
  );
};
const halfSize = (outline: Outline) => halfExtents(outline).map(half => Math.round(half * 1e9) / 1e9);

test('every outline in the library encloses its 3D part and leaves the centres of its neighbours free', () => {
  let checked = 0;
  for (const definition of libraryModules()) {
    const { sites, outlines } = describePanelHardware(definition, instance);
    const everything = [...outlines.ports, ...outlines.controls];
    for (const site of sites) {
      const { highlight, xMm, yMm } = (site.kind === 'port' ? outlines.ports : outlines.controls).get(site.id)!,
        [halfWidth, halfHeight] = halfSize(highlight);
      const name = `${definition.model} ${site.kind} ${site.id}`;
      assert.ok(site.volume, `${name}: no part`);
      const { volume } = site;
      const [partHalfWidth, partHalfHeight] = halfSize({
        shape: 'rect',
        halfWidthMm: volume.width / 2,
        halfHeightMm: volume.height / 2,
        cornerMm: 0,
        angleDeg: volume.shape === 'box' ? volume.angleDeg : 0,
      });
      assert.ok(
        partHalfWidth! <= halfWidth! + 1e-6 && partHalfHeight! <= halfHeight! + 1e-6,
        `${name}: the outline is smaller than the part`,
      );
      assert.equal(
        highlight.shape === 'circle',
        volume.shape === 'round',
        `${name}: the outline has another shape than the part`,
      );
      for (const [id, other] of everything) {
        if (other.xMm === xMm && other.yMm === yMm) continue;
        assert.ok(!contains(highlight, other.xMm - xMm, other.yMm - yMm), `${name} covers the centre of ${id}`);
      }
      checked += 1;
    }
  }
  assert.ok(checked > 1000, `only ${checked} outlines were checked`);
});

test('a fader is marked around its whole slot, upright and lying, with the cap apart', () => {
  const { controls } = anchorOutlines(
    module([
      { kind: 'fader', xMm: 20, yMm: 60, diameterMm: 3, travelMm: 30 },
      { kind: 'fader', xMm: 60, yMm: 60, diameterMm: 3, travelMm: 30, axis: 'horizontal' },
    ]),
  );
  const upright = controls.get('c0')!,
    lying = controls.get('c1')!;
  assert.deepEqual(halfSize(upright.body), [1.7, 15]);
  assert.deepEqual(halfSize(lying.body), [15, 1.7]);
  assert.ok(halfSize(upright.highlight)[1]! > 16 && contains(upright.highlight, 0, 15.5));
  assert.deepEqual([upright.cap!.halfWidthMm, upright.cap!.halfHeightMm], [1.7, 3]);
  // The cap is measured in the slot's own axes, which lie with it.
  assert.deepEqual(
    [lying.cap!.halfWidthMm, lying.cap!.halfHeightMm, lying.body.shape === 'rect' && lying.body.angleDeg],
    [1.7, 3, 90],
  );
});

test('close neighbours share the space between them', () => {
  const { ports } = anchorOutlines(
    module(
      [],
      [
        { xMm: 30, yMm: 60, diameterMm: 8 },
        { xMm: 39, yMm: 60, diameterMm: 8 },
        { xMm: 70, yMm: 60, diameterMm: 8 },
      ],
    ),
  );
  const radius = (id: string) => halfSize(ports.get(id)!.highlight)[0]!;
  assert.equal(radius('p0'), 4.5);
  assert.equal(radius('p0') + radius('p1'), 9);
  assert.equal(radius('p2'), 5.2);
});

test('concentric knobs are an inner circle and an outer ring', () => {
  const at = { xMm: 40, yMm: 60 },
    { controls } = anchorOutlines(
      module([
        { ...at, diameterMm: 8 },
        { ...at, diameterMm: 14 },
      ]),
    );
  const inner = controls.get('c0')!.highlight as Extract<AnchorOutline['highlight'], { shape: 'circle' }>,
    outer = controls.get('c1')!.highlight as typeof inner;
  assert.equal(inner.innerRadiusMm, 0);
  assert.ok(inner.radiusMm <= outer.innerRadiusMm);
  assert.ok(outer.radiusMm > 7);
});

test('a knob on an oval pad stays on top of it, whichever is listed first', () => {
  const at = { xMm: 40, yMm: 60 },
    pad = { ...at, kind: 'button' as const, keycap: { widthMm: 40, heightMm: 40, oval: true } },
    knob = { ...at, diameterMm: 14 };
  for (const [listed, expected] of [
    [
      [knob, pad],
      ['c1', 'c0'],
    ],
    [
      [pad, knob],
      ['c0', 'c1'],
    ],
  ]) {
    const definition = module(listed as Partial<Control>[]);
    const order = smallerOnTop(definition.controls, anchorOutlines(definition).controls);
    assert.deepEqual(
      order.map(({ id }) => id),
      expected,
    );
  }
});
