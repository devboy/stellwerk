import assert from 'node:assert/strict';
import test from 'node:test';
import { setControlValue } from './commands.ts';
import { sameArrangement } from './sameArrangement.ts';
import { patched } from './testProject.ts';

test('turning a knob leaves everything standing where it did, moving a module does not', () => {
  const project = patched(),
    turned = setControlValue(project, 'a', 'level', 7);
  assert.ok(sameArrangement(project, turned));
  const rotated = { ...project, instances: project.instances.map(item => ({ ...item, rotationDeg: 180 as const })) };
  assert.ok(!sameArrangement(project, rotated));
});
