import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatPatchRecall } from './recall.ts';
import { cable, patched } from './testProject.ts';

test('the patch as text lists the cables of the desk in a part of their own', () => {
  const project = patched(cable('1', 'a.out1', 'b.in1'));
  const text = formatPatchRecall(project, 'Rack', [
    { from: 'Octatrack MKII MIDI Out', to: 'MIDI THRU-5 MIDI In', color: '#fff', note: 'clock' },
  ]);
  assert.match(text, /\nCables \(1\):\n/);
  assert.match(text, /\nOn the desk \(1\):\n  - Octatrack MKII MIDI Out → MIDI THRU-5 MIDI In \[#fff\] — clock\.\n/);
  assert.doesNotMatch(formatPatchRecall(project, 'Rack'), /On the desk/);
});
