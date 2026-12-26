import assert from 'node:assert/strict';
import test from 'node:test';
import type { Control, Definition, Instance } from '../generated/contracts';
import { concentricControlRings } from './concentricControls.ts';
import { panelPoint } from './panelPoint.ts';

const xfadeControls: Control[] = [
  { id: 'manual1', label: 'Section 1 manual A/B', xMm: 10.2, yMm: 18.7, kind: 'knob', diameterMm: 12.8 },
  { id: 'cv1Amount', label: 'Section 1 CV amount', xMm: 10.2, yMm: 18.7, kind: 'knob', diameterMm: 16.9 },
  { id: 'manual2', label: 'Section 2 manual A/B', xMm: 10.2, yMm: 42.2, kind: 'knob', diameterMm: 12.8 },
  { id: 'cv2Amount', label: 'Section 2 CV amount', xMm: 10.2, yMm: 42.2, kind: 'knob', diameterMm: 16.9 },
];

test('lays out measured dual-xFade rings outer-first with disjoint physical hit bounds', () => {
  const rings = concentricControlRings(xfadeControls);
  assert.deepEqual([...rings.keys()], ['cv1Amount', 'manual1', 'cv2Amount', 'manual2']);
  assert.deepEqual(rings.get('manual1'), {
    controlId: 'manual1',
    centerXmm: 10.2,
    centerYmm: 18.7,
    innerRadiusMm: 0,
    outerRadiusMm: 6.4,
    hitInnerRadiusMm: 0,
    hitOuterRadiusMm: 6.4,
  });
  assert.deepEqual(rings.get('cv1Amount'), {
    controlId: 'cv1Amount',
    centerXmm: 10.2,
    centerYmm: 18.7,
    innerRadiusMm: 6.4,
    outerRadiusMm: 8.45,
    hitInnerRadiusMm: 6.4,
    hitOuterRadiusMm: 8.45,
  });
  assert.deepEqual(rings.get('manual2'), {
    controlId: 'manual2',
    centerXmm: 10.2,
    centerYmm: 42.2,
    innerRadiusMm: 0,
    outerRadiusMm: 6.4,
    hitInnerRadiusMm: 0,
    hitOuterRadiusMm: 6.4,
  });
  assert.deepEqual(rings.get('cv2Amount'), {
    controlId: 'cv2Amount',
    centerXmm: 10.2,
    centerYmm: 42.2,
    innerRadiusMm: 6.4,
    outerRadiusMm: 8.45,
    hitInnerRadiusMm: 6.4,
    hitOuterRadiusMm: 8.45,
  });
});

test('lays out all three measured 3xMIA inner-A and outer-B control pairs', () => {
  const levels: Control[] = [1, 2, 3].flatMap((level, index) => {
    const yMm = [19.2, 43.6, 67.1][index];
    return [
      { id: `level${level}`, label: `Level ${level} A`, xMm: 15.2, yMm, kind: 'knob', diameterMm: 12.82 },
      { id: `level${level}B`, label: `Level ${level} B`, xMm: 15.2, yMm, kind: 'knob', diameterMm: 15.96 },
    ];
  });
  const rings = concentricControlRings(levels);
  assert.equal(rings.size, 6);
  for (const [level, yMm] of [
    [1, 19.2],
    [2, 43.6],
    [3, 67.1],
  ] as const) {
    assert.deepEqual(rings.get(`level${level}`), {
      controlId: `level${level}`,
      centerXmm: 15.2,
      centerYmm: yMm,
      innerRadiusMm: 0,
      outerRadiusMm: 6.41,
      hitInnerRadiusMm: 0,
      hitOuterRadiusMm: 6.41,
    });
    assert.deepEqual(rings.get(`level${level}B`), {
      controlId: `level${level}B`,
      centerXmm: 15.2,
      centerYmm: yMm,
      innerRadiusMm: 6.41,
      outerRadiusMm: 7.98,
      hitInnerRadiusMm: 6.41,
      hitOuterRadiusMm: 7.98,
    });
  }
});

test('ignores logical controls bound to an existing physical actuator', () => {
  const logical: Control = {
    id: 'logical-level',
    label: 'Logical level',
    xMm: 10.2,
    yMm: 18.7,
    kind: 'knob',
    diameterMm: 16.9,
    physicalBinding: { actuatorControlId: 'manual1', modifierControlId: 'cv1Amount' },
  };
  assert.equal(concentricControlRings([xfadeControls[0], logical]).size, 0);
});

test('does not group controls with missing or duplicate diameters or different centers', () => {
  assert.equal(concentricControlRings([xfadeControls[0], { ...xfadeControls[1], diameterMm: undefined }]).size, 0);
  assert.equal(concentricControlRings([xfadeControls[0], { ...xfadeControls[1], diameterMm: 12.8 }]).size, 0);
  assert.equal(concentricControlRings([xfadeControls[0], { ...xfadeControls[1], xMm: 10.201 }]).size, 0);
});

test('preserves independent control IDs after canonical 180-degree anchor rotation', () => {
  const definition = { hp: 14, panelHeightMm: 100 } as Definition;
  const instance = { rotationDeg: 180 } as Instance;
  const sourceRings = concentricControlRings(xfadeControls);
  const rotatedRings = new Map(
    [...sourceRings].map(([id, ring]) => {
      const center = panelPoint(instance, definition, { xMm: ring.centerXmm, yMm: ring.centerYmm });
      return [id, { ...ring, centerXmm: center.xMm, centerYmm: center.yMm }] as const;
    }),
  );
  const rotatedPoint = panelPoint(instance, definition, { xMm: 18.2, yMm: 18.7 });
  assert.ok(Math.abs(rotatedPoint.xMm - 52.92) < 1e-10);
  assert.ok(Math.abs(rotatedPoint.yMm - 81.3) < 1e-10);
  assert.ok(Math.abs(rotatedRings.get('cv1Amount')!.centerXmm - 60.92) < 1e-10);
  assert.ok(Math.abs(rotatedRings.get('cv1Amount')!.centerYmm - 81.3) < 1e-10);
  assert.equal(rotatedRings.get('cv1Amount')?.controlId, 'cv1Amount');
});
