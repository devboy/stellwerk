import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Project } from '../../generated/contracts.ts';
import { publicPatch } from './publicPatch.ts';

const jack = (id: string, xMm: number, direction: 'in' | 'out') => ({
  id,
  label: `${id.toUpperCase()} (from the manual)`,
  xMm,
  yMm: 100,
  direction,
});
const definition = (id: string, model: string) => ({
  id,
  manufacturer: 'Maker',
  model,
  variant: 'secret variant',
  hp: 10,
  panelHeightMm: 128.5,
  description: 'secret description',
  ports: [jack('in', 10, 'in'), jack('out', 30, 'out')],
  controls: [{ id: 'level', label: 'secret control', xMm: 20, yMm: 40, kind: 'knob' as const }],
  sources: [{ url: 'https://secret.example/source', label: 'secret source' }],
  panelAsset: {
    path: `panels/local-${'5ec'.repeat(21)}a.png`,
    source: { url: 'https://secret.example/photo', label: 'secret photo' },
  },
});
const instance = (id: string, definitionId: string, status: 'owned' | 'off-rack' = 'owned') => ({
  id,
  definitionId,
  status,
  values: { level: 0.123 },
  settings: { mode: 'secret mode' },
  notes: 'secret note',
});
const project = {
  version: 1,
  name: 'secret project name',
  definitions: [
    definition('secret-def-a', 'Alpha'),
    definition('secret-def-b', 'Beta'),
    definition('secret-def-c', 'Unused'),
    definition('secret-def-d', 'Hidden on the desk'),
  ],
  instances: [
    instance('secret-1', 'secret-def-a'),
    instance('secret-2', 'secret-def-b'),
    instance('secret-3', 'secret-def-c'),
    instance('secret-4', 'secret-def-d', 'off-rack'),
  ],
  case: {
    name: 'secret case',
    banks: [{ id: 'secret-bank', label: 'secret bank', tiltDeg: 0, xMm: 0, yMm: 0, zMm: 0, wallDepthMm: 50 }],
    rows: [
      { id: 'secret-row', bankId: 'secret-bank', label: 'secret row', capacityHp: 60, pitchMm: 133.35, offsetMm: 0 },
    ],
    placements: [1, 2, 3].map(number => ({ instanceId: `secret-${number}`, rowId: 'secret-row', xHp: number * 10 })),
    sourceNotes: ['secret case note'],
    geometryConfidence: 'secret confidence',
  },
  patch: {
    connections: [
      {
        id: 'secret-cable',
        from: { instanceId: 'secret-1', portId: 'out' },
        to: { instanceId: 'secret-2', portId: 'in' },
        color: '#ff0000',
        annotation: 'my cable note',
      },
    ],
    paths: [
      {
        id: 'secret-path',
        label: 'Audio',
        annotation: 'my group note',
        color: '#00ff00',
        connectionIds: ['secret-cable'],
      },
    ],
  },
} as unknown as Project;
const choice = { title: 'Title', text: '', addedPictures: false, notes: false };

test('a page knows nothing that was not chosen', () => {
  const { patch, faceplates } = publicPatch(project, choice),
    text = JSON.stringify(patch);
  assert.doesNotMatch(text, /secret|(cable|group) note|Unused|Hidden|0\.123/);
  assert.equal(faceplates.length, 0);
  assert.deepEqual(
    patch.cables.map(({ from, to, color }) => [from.module, from.jack, to.module, to.jack, color]),
    [['Alpha', 'OUT', 'Beta', 'IN', '#ff0000']],
  );
  assert.deepEqual(
    patch.modules.map(({ model }) => model),
    ['Alpha', 'Beta'],
  );
  // The unused module still fills its place in the rack; the one on the desk does not appear.
  assert.equal(patch.rack.panels.length, 3);
  assert.equal(patch.moduleCount, 3, 'said as the picture shows them');
});

test('notes and faceplates only go out when asked for', () => {
  const { patch, faceplates } = publicPatch(project, { ...choice, notes: true, addedPictures: true });
  assert.equal(patch.cables[0]!.note, 'my cable note');
  assert.equal(patch.groups[0]!.note, 'my group note');
  assert.equal(faceplates.length, 3);
  assert.doesNotMatch(JSON.stringify(patch), /secret/);
});

test('the script and style of a page ask nobody else for anything', () => {
  for (const name of ['page.js', 'page.css'])
    assert.doesNotMatch(
      readFileSync(new URL(`files/${name}`, import.meta.url), 'utf8'),
      /https?:|\/\/[a-z]|fetch\(|localStorage|\/api\//,
    );
});
