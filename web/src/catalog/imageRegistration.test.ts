import assert from 'node:assert/strict';
import test from 'node:test';
import { makePanelImageMapping } from '../hardware/panelImageMapping.ts';
import { panelImageAffineTransform } from './panelImageNormalization.ts';
import { applyRebase, rebasePanelAnchors, registrationChoiceIsValid } from './panelAssetRebase.ts';

test('numeric source anchor coordinates map through crop and clockwise orientation to face millimetres', () => {
  const mapping = makePanelImageMapping({
    sourceSizePx: { width: 200, height: 100 },
    cropPx: { x: 20, y: 10, width: 100, height: 50 },
    sourceOrientationDeg: 90,
    envelopeMm: { width: 100, height: 120 },
    faceRectMm: { x: 5, y: 10, width: 50, height: 80 },
  });
  assert.ok(mapping);
  const anchor = mapping.sourcePixelToEnvelopeMm({ x: 70, y: 35 });
  assert.ok(anchor);
  assert.deepEqual(anchor, { x: 30, y: 50 });
  assert.deepEqual(mapping.envelopeMmToSourcePixel(anchor), { x: 70, y: 35 });
  const transform = panelImageAffineTransform(mapping);
  assert.ok(transform);
  assert.deepEqual(
    { x: transform.a * 70 + transform.c * 35 + transform.e, y: transform.b * 70 + transform.d * 35 + transform.f },
    anchor,
  );
});

test('half-open crop right and bottom pixel edges map exactly to oriented face edges', () => {
  const mapping = makePanelImageMapping({
    sourceSizePx: { width: 200, height: 100 },
    cropPx: { x: 20, y: 10, width: 100, height: 50 },
    sourceOrientationDeg: 90,
    envelopeMm: { width: 100, height: 120 },
    faceRectMm: { x: 5, y: 10, width: 50, height: 80 },
  });
  assert.ok(mapping);
  assert.deepEqual(mapping.sourcePixelToEnvelopeMm({ x: 20, y: 10 }), { x: 55, y: 10 });
  assert.deepEqual(mapping.sourcePixelToEnvelopeMm({ x: 120, y: 60 }), { x: 5, y: 90 });
  assert.deepEqual(mapping.envelopeMmToSourcePixel({ x: 5, y: 90 }), { x: 120, y: 60 });
  assert.equal(mapping.envelopeMmToSourcePixel({ x: 4.99, y: 90 }), null);
});

test('invalid crop or face bounds cannot create a mapping', () => {
  assert.equal(
    makePanelImageMapping({
      sourceSizePx: { width: 20, height: 10 },
      cropPx: { x: 0, y: 0, width: 21, height: 10 },
      sourceOrientationDeg: 0,
      envelopeMm: { width: 10, height: 20 },
      faceRectMm: { x: 0, y: 0, width: 10, height: 20 },
    }),
    null,
  );
});

const oldFrame = {
  sourceSha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  sourceSizePx: { width: 100, height: 100 },
  cropPx: { x: 0, y: 0, width: 100, height: 100 },
  sourceOrientationDeg: 0 as const,
  envelopeMm: { width: 100, height: 100 },
  faceRectMm: { x: 0, y: 0, width: 100, height: 100 },
};
const base = {
  sourceSha256: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  frame: oldFrame,
  currentEnvelopeMm: { width: 100, height: 100 },
  canonicalSizePx: { width: 100, height: 100 },
  ports: [{ id: 'p', label: 'P', xMm: 30, yMm: 40, direction: 'in' as const }],
  controls: [],
};

test('same-frame rebase preserves site coordinates and stable kind/id', () => {
  const result = rebasePanelAnchors({ ...base, nextRegistration: oldFrame });
  assert.equal(result.eligible, true);
  if (result.eligible)
    assert.deepEqual(result.sites, [
      { kind: 'port', id: 'p', label: 'P', before: { x: 30, y: 40 }, proposed: { x: 30, y: 40 } },
    ]);
});

test('Rebase choice uses proposed coordinates instead of blocking on old points', () => {
  const port = { id: 'jack-a', label: 'Jack A', xMm: 10, yMm: 50, direction: 'in' as const };
  const nextRegistration = { ...oldFrame, faceRectMm: { x: 20, y: 0, width: 80, height: 100 } };
  const preview = rebasePanelAnchors({ ...base, ports: [port], nextRegistration });
  assert.equal(preview.eligible, true);
  if (!preview.eligible) return;
  const nextMapping = makePanelImageMapping(nextRegistration);
  assert.ok(nextMapping);
  assert.equal(nextMapping.envelopeMmToSourcePixel({ x: port.xMm, y: port.yMm }), null);
  assert.deepEqual(preview.sites[0].proposed, { x: 28, y: 50 });
  assert.equal(registrationChoiceIsValid('keep', false, preview), false);
  assert.equal(registrationChoiceIsValid('rebase', false, preview), true);
  assert.equal(registrationChoiceIsValid('keep', true, preview), true);

  const excluded = rebasePanelAnchors({
    ...base,
    ports: [port],
    nextRegistration: { ...nextRegistration, cropPx: { x: 20, y: 0, width: 80, height: 100 } },
  });
  assert.deepEqual(excluded, { eligible: false, excluded: ['port:jack-a Jack A (jack-a)'] });
  assert.equal(registrationChoiceIsValid('rebase', false, excluded), false);
});
test('hash mismatch and out-of-face sites make the entire rebase ineligible', () => {
  assert.equal(
    rebasePanelAnchors({
      ...base,
      sourceSha256: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      nextRegistration: oldFrame,
    }).eligible,
    false,
  );
  const result = rebasePanelAnchors({
    ...base,
    ports: [...base.ports, { id: 'outside', label: 'Out', xMm: 120, yMm: 20, direction: 'in' as const }],
    nextRegistration: oldFrame,
  });
  assert.deepEqual(result, { eligible: false, excluded: ['port:outside Out (outside)'] });
});

test('invalid next registration excludes every named site', () => {
  const controls = [{ id: 'c', label: 'Control', xMm: 40, yMm: 40, kind: 'knob' as const }];
  const result = rebasePanelAnchors({
    ...base,
    controls,
    nextRegistration: { ...oldFrame, cropPx: { x: 90, y: 0, width: 20, height: 100 } },
  });
  assert.deepEqual(result, { eligible: false, excluded: ['port:P (p)', 'control:Control (c)'] });
});

test('bound logical controls share a single rebased actuator site', () => {
  const controls = [
    { id: 'act', label: 'Actuator', xMm: 20, yMm: 20, kind: 'knob' as const },
    {
      id: 'mod',
      label: 'Modifier',
      xMm: 20,
      yMm: 20,
      kind: 'button' as const,
      physicalBinding: { actuatorControlId: 'act', modifierControlId: 'shift' },
    },
    { id: 'shift', label: 'Shift', xMm: 70, yMm: 70, kind: 'button' as const },
  ];
  const result = rebasePanelAnchors({
    ...base,
    ports: [],
    controls,
    nextRegistration: { ...oldFrame, faceRectMm: { x: 10, y: 0, width: 90, height: 100 } },
  });
  assert.equal(result.eligible, true);
  if (result.eligible) {
    assert.deepEqual(
      result.sites.map(({ kind, id }) => `${kind}:${id}`),
      ['control:act', 'control:shift', 'control:mod'],
    );
    const moved = applyRebase(controls, result.sites, 'control');
    assert.deepEqual({ xMm: moved[0].xMm, yMm: moved[0].yMm }, { xMm: moved[1].xMm, yMm: moved[1].yMm });
  }
});

test('port and control IDs remain distinct rebase sites', () => {
  const controls = [{ id: 'p', label: 'Control P', xMm: 50, yMm: 50, kind: 'knob' as const }];
  const result = rebasePanelAnchors({ ...base, controls, nextRegistration: oldFrame });
  assert.equal(result.eligible, true);
  if (result.eligible)
    assert.deepEqual(
      result.sites.map(({ kind, id }) => `${kind}:${id}`),
      ['port:p', 'control:p'],
    );
});

test('historical canonical contain fit keeps its letterbox offset in the mapping chain', () => {
  const frame = { ...oldFrame, envelopeMm: { width: 100, height: 200 } };
  const nextRegistration = { ...oldFrame, envelopeMm: { width: 100, height: 100 } };
  const result = rebasePanelAnchors({ ...base, frame, nextRegistration });
  assert.equal(result.eligible, true);
  if (result.eligible) assert.deepEqual(result.sites[0].proposed, { x: 30, y: 90 });
});

test('reopened saved frame rebases through every source orientation', () => {
  const reopenedAsset = JSON.parse(JSON.stringify({ originalFrame: oldFrame })) as { originalFrame: typeof oldFrame };
  const cases = [
    { orientation: 0, proposed: { x: 37, y: 40 } },
    { orientation: 90, proposed: { x: 64, y: 30 } },
    { orientation: 180, proposed: { x: 73, y: 60 } },
    { orientation: 270, proposed: { x: 46, y: 70 } },
  ] as const;
  for (const { orientation, proposed } of cases) {
    const nextRegistration = {
      ...oldFrame,
      sourceOrientationDeg: orientation,
      faceRectMm: { x: 10, y: 0, width: 90, height: 100 },
    };
    const result = rebasePanelAnchors({ ...base, frame: reopenedAsset.originalFrame, nextRegistration });
    assert.equal(result.eligible, true, `orientation ${orientation}`);
    if (result.eligible) assert.deepEqual(result.sites[0].proposed, proposed, `orientation ${orientation}`);
  }
});

test('changed registration maps through original pixels and reports all excluded sites without partial result', () => {
  const nextRegistration = {
    ...oldFrame,
    cropPx: { x: 25, y: 0, width: 75, height: 100 },
    faceRectMm: { x: 10, y: 0, width: 90, height: 100 },
  };
  const result = rebasePanelAnchors({ ...base, nextRegistration });
  assert.equal(result.eligible, true);
  if (result.eligible)
    assert.deepEqual(result.sites[0], {
      kind: 'port',
      id: 'p',
      label: 'P',
      before: { x: 30, y: 40 },
      proposed: { x: 16, y: 40 },
    });
  const outside = rebasePanelAnchors({ ...base, ports: [{ ...base.ports[0], xMm: 20 }], nextRegistration });
  assert.deepEqual(outside, { eligible: false, excluded: ['port:p P (p)'] });
});
