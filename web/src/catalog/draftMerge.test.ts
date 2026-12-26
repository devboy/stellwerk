import assert from 'node:assert/strict';
import test from 'node:test';
import type { Definition } from '../generated/contracts';
import { mergeCatalogDraft, retainCatalogConflicts, toCatalogDraft } from './draftMerge.ts';

const definition = (patch: Partial<Definition> = {}): Definition => ({
  id: 'module',
  manufacturer: 'Maker',
  model: 'Model',
  variant: 'A',
  hp: 4,
  panelHeightMm: 128,
  depthMm: 30,
  annotationStatus: 'unreviewed',
  sources: [],
  ports: [{ id: 'out', label: 'Output', xMm: 2, yMm: 3, direction: 'out' }],
  controls: [],
  ...patch,
});

test('port and control IDs with the same spelling merge independently', () => {
  const base = toCatalogDraft(definition({ controls: [{ id: 'out', label: 'Gain', xMm: 1, yMm: 2, kind: 'knob' }] }));
  const incoming = { ...base, ports: [{ ...base.ports[0], xMm: 3 }], controls: [{ ...base.controls[0], yMm: 4 }] };
  const result = mergeCatalogDraft(base, base, incoming);
  assert.equal(result.draft.ports[0].xMm, 3);
  assert.equal(result.draft.controls[0].yMm, 4);
  assert.deepEqual(result.conflicts, []);
});

test('clean fields and nested anchor fields adopt incoming values while authored values remain', () => {
  const base = toCatalogDraft(definition());
  const draft = { ...base, manufacturer: 'My Maker', ports: [{ ...base.ports[0], label: 'My Output' }] };
  const incoming = toCatalogDraft(definition({ variant: 'B', hp: 5, ports: [{ ...base.ports[0], xMm: 9 }] }));
  const result = mergeCatalogDraft(base, draft, incoming);
  assert.equal(result.draft.manufacturer, 'My Maker');
  assert.equal(result.draft.variant, 'B');
  assert.equal(result.draft.hp, 5);
  assert.deepEqual(result.draft.ports[0], { ...base.ports[0], label: 'My Output', xMm: 9 });
  assert.deepEqual(result.conflicts, []);
});

test('panel asset source URL, label, and license are retained independently of anchor edits', () => {
  const base = toCatalogDraft(
    definition({
      panelAsset: {
        path: 'panels/canonical.png',
        registration: 'mapped',
        source: { url: 'https://maker.example/panel', label: 'Official panel reference', license: 'CC BY 4.0' },
      },
    }),
  );
  const draft = { ...base, ports: [{ ...base.ports[0], xMm: 4 }] };
  const merged = mergeCatalogDraft(base, draft, base);
  assert.deepEqual(merged.draft.panelSource, {
    url: 'https://maker.example/panel',
    label: 'Official panel reference',
    license: 'CC BY 4.0',
  });
  assert.equal(merged.draft.panelAsset, base.panelAsset);
});

test('same-field and ancestor concurrent values remain draft conflicts; restoring base is clean', () => {
  const base = toCatalogDraft(definition());
  const draft = { ...base, hp: 6, ports: [{ ...base.ports[0], xMm: 7 }] };
  const incoming = toCatalogDraft(definition({ hp: 8, ports: [{ ...base.ports[0], xMm: 10 }] }));
  const conflict = mergeCatalogDraft(base, draft, incoming);
  assert.equal(conflict.draft.hp, 6);
  assert.equal(conflict.draft.ports[0].xMm, 7);
  assert.deepEqual(
    conflict.conflicts.map(item => item.path),
    ['hp', 'port:out.xMm'],
  );
  const restored = mergeCatalogDraft(base, { ...draft, hp: base.hp, ports: [base.ports[0]] }, incoming);
  assert.equal(restored.draft.hp, 8);
  assert.equal(restored.draft.ports[0].xMm, 10);
  assert.deepEqual(restored.conflicts, []);
});

test('concurrent anchor deletion never drops either the authored deletion or retained anchor draft', () => {
  const base = toCatalogDraft(definition());
  const editedIncoming = toCatalogDraft(definition({ ports: [{ ...base.ports[0], xMm: 9 }] }));
  const deletedLocally = { ...base, ports: [] };
  const deletionConflict = mergeCatalogDraft(base, deletedLocally, editedIncoming);
  assert.deepEqual(deletionConflict.draft.ports, []);
  assert.deepEqual(
    deletionConflict.conflicts.map(item => item.path),
    ['port:out'],
  );

  const deletedIncoming = { ...base, ports: [] };
  const editedLocally = { ...base, ports: [{ ...base.ports[0], label: 'Authored label' }] };
  const retentionConflict = mergeCatalogDraft(base, editedLocally, deletedIncoming);
  assert.equal(retentionConflict.draft.ports[0]?.label, 'Authored label');
  assert.deepEqual(
    retentionConflict.conflicts.map(item => item.path),
    ['port:out'],
  );
});

test('unresolved catalog conflicts survive unrelated source updates', () => {
  const base = toCatalogDraft(definition());
  const draft = { ...base, hp: 6 };
  const incoming = toCatalogDraft(definition({ hp: 8 }));
  const first = mergeCatalogDraft(base, draft, incoming);
  const later = toCatalogDraft(definition({ hp: 8, variant: 'B' }));
  const next = mergeCatalogDraft(incoming, first.draft, later);
  assert.deepEqual(next.conflicts, []);
  const retained = retainCatalogConflicts(first.conflicts, next.conflicts);
  assert.deepEqual(
    retained.conflicts.map(item => item.path),
    ['hp'],
  );
  assert.equal(retained.changed, false);
});
